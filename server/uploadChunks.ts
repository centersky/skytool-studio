import { randomUUID } from 'node:crypto';
import express, { type RequestHandler } from 'express';

const MAX_SESSION_BYTES = 96 * 1024 * 1024;
const MAX_CHUNK_BYTES = 16 * 1024 * 1024;
const MAX_ACTIVE_SESSIONS = 12;
const SESSION_TTL_MS = 3 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UploadSession {
  chunks: Buffer[];
  totalBytes: number;
  createdAt: number;
}

const sessions = new Map<string, UploadSession>();

function sweepExpiredSessions(now = Date.now()): void {
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
}

export function uploadChunksRouter(): express.Router {
  const router = express.Router();

  router.post('/init', (_req, res) => {
    sweepExpiredSessions();
    if (sessions.size >= MAX_ACTIVE_SESSIONS) {
      res.status(429).json({ error: 'Too many concurrent uploads in progress. Please try again shortly.' });
      return;
    }
    const sessionId = randomUUID();
    sessions.set(sessionId, { chunks: [], totalBytes: 0, createdAt: Date.now() });
    res.json({ sessionId, maxChunkBytes: MAX_CHUNK_BYTES, maxTotalBytes: MAX_SESSION_BYTES });
  });

  router.post('/:sessionId', express.raw({ type: 'application/octet-stream', limit: '16mb' }), (req, res) => {
    sweepExpiredSessions();
    const sessionId = String(req.params.sessionId || '');
    if (!UUID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid upload session identifier.' });
      return;
    }
    const session = sessions.get(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired or not found. Please retry.' });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Empty upload chunk.' });
      return;
    }
    if (req.body.length > MAX_CHUNK_BYTES) {
      res.status(413).json({ error: 'Upload chunk exceeds the 16 MiB chunk limit.' });
      return;
    }
    const expectedIndex = session.chunks.length;
    const rawIndex = req.get('x-chunk-index');
    if (rawIndex !== undefined && Number(rawIndex) !== expectedIndex) {
      res.status(409).json({ error: `Out-of-order upload chunk (expected ${expectedIndex}).` });
      return;
    }
    if (session.totalBytes + req.body.length > MAX_SESSION_BYTES) {
      sessions.delete(sessionId);
      res.status(413).json({ error: 'Combined upload exceeds the 96 MiB archive limit.' });
      return;
    }
    session.chunks.push(Buffer.from(req.body));
    session.totalBytes += req.body.length;
    session.createdAt = Date.now();
    res.json({ receivedChunks: session.chunks.length, totalBytes: session.totalBytes });
  });

  router.delete('/:sessionId', (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (UUID_RE.test(sessionId)) sessions.delete(sessionId);
    res.status(204).end();
  });

  return router;
}

const rawZipParser = express.raw({ type: 'application/zip', limit: '96mb' });

/**
 * Accepts either a direct application/zip body OR an X-Upload-Session header
 * referencing chunks uploaded via /api/upload-chunks (bypassing Cloud Run's 32 MiB HTTP/1.1 limit).
 */
export const zipBodyMiddleware: RequestHandler = (req, res, next) => {
  const sessionId = req.get('x-upload-session');
  if (!sessionId) {
    rawZipParser(req, res, next);
    return;
  }
  sweepExpiredSessions();
  if (!UUID_RE.test(sessionId)) {
    res.status(400).json({ error: 'Invalid upload session identifier.' });
    return;
  }
  const session = sessions.get(sessionId);
  if (!session) {
    res.status(404).json({ error: 'Upload session expired or not found. Please retry.' });
    return;
  }
  sessions.delete(sessionId);
  if (!session.chunks.length || session.totalBytes <= 0) {
    res.status(400).json({ error: 'Upload session contains no archive data.' });
    return;
  }
  const combined = Buffer.concat(session.chunks, session.totalBytes);
  req.body = combined;
  req.studioRawBody = combined;
  next();
};
