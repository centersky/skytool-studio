import express from 'express';
import { createHash } from 'node:crypto';
import type pg from 'pg';
import { asyncRoute, requireStudioUser } from './auth.ts';
import { audit, ensureCredit, transaction, uuidPattern } from './database.ts';
import { inspectProjectArchive } from '../../src/utils/studioProjectArchive.ts';

export function projectRouter(pool: pg.Pool) {
  const router = express.Router();
  router.use((req, _res, next) => { try { requireStudioUser(req); next(); } catch (error) { next(error); } });
  router.get('/', asyncRoute(async (req, res) => res.json((await pool.query('SELECT id,name,version,octet_length(archive) AS bytes,updated_at FROM studio_projects WHERE user_id=$1 ORDER BY updated_at DESC', [requireStudioUser(req).id])).rows)));
  router.use('/:id', (req, _res, next) => { try { ensureCredit(uuidPattern.test(String(req.params.id)), 400, 'Invalid project ID.'); next(); } catch (e) { next(e); } });
  router.get('/:id', asyncRoute(async (req, res) => {
    const row = (await pool.query('SELECT archive,version FROM studio_projects WHERE id=$1 AND user_id=$2', [req.params.id, requireStudioUser(req).id])).rows[0];
    ensureCredit(row, 404, 'Project not found.'); res.set('X-Project-Version', String(row.version)).type('application/zip').send(row.archive);
  }));
  router.put('/:id', express.raw({ type: 'application/zip', limit: '128mb' }), asyncRoute(async (req, res) => {
    const user = requireStudioUser(req), name = req.query.name, version = Number(req.get('If-Match'));
    ensureCredit(typeof name === 'string' && name.trim().length > 0 && name.length <= 120 && !/[\x00-\x1f]/.test(name), 400, 'Project name must be 1–120 characters.');
    ensureCredit(req.get('If-Match') !== undefined && Number.isSafeInteger(version) && version >= 0 && Buffer.isBuffer(req.body), 400, 'Project version and ZIP required.');
    try { inspectProjectArchive(req.body); } catch { ensureCredit(false, 422, 'Invalid or oversized Skytool project archive.'); }
    const hash = createHash('sha256').update(req.body).digest('hex');
    const result = await transaction(pool, async db => {
      await db.query('SELECT id FROM studio_users WHERE id=$1 FOR UPDATE', [user.id]);
      const previous = (await db.query('SELECT version,hash,name FROM studio_projects WHERE id=$1 AND user_id=$2 FOR UPDATE', [req.params.id, user.id])).rows[0];
      if (previous && previous.hash === hash && previous.name === name.trim() && previous.version === version + 1) return { id: req.params.id, version: previous.version };
      ensureCredit(previous ? previous.version === version : version === 0, 409, 'Project changed elsewhere. Reload or save a new copy.');
      const usage = (await db.query('SELECT count(*)::int AS count, coalesce(sum(octet_length(archive)),0)::bigint AS bytes FROM studio_projects WHERE user_id=$1 AND id<>$2', [user.id, req.params.id])).rows[0];
      ensureCredit(usage.count < 50 && Number(usage.bytes) + req.body.length <= 1024 * 1024 * 1024, 413, 'Account limit: 50 projects and 1 GiB.');
      const saved = previous ? await db.query('UPDATE studio_projects SET name=$3,archive=$4,hash=$5,version=version+1,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING id,version', [req.params.id, user.id, name.trim(), req.body, hash]) : await db.query('INSERT INTO studio_projects(id,user_id,name,archive,hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id,version', [req.params.id, user.id, name.trim(), req.body, hash]);
      ensureCredit(saved.rowCount, 409, 'Project ID is unavailable. Save a new copy.');
      await audit(db, user.id, 'project.save', String(req.params.id), { bytes: req.body.length, version: saved.rows[0].version }); return saved.rows[0];
    }); res.json(result);
  }));
  router.delete('/:id', asyncRoute(async (req, res) => {
    const version = Number(req.get('If-Match')); ensureCredit(Number.isSafeInteger(version) && version > 0, 400, 'Project version required.');
    await transaction(pool, async db => { const result = await db.query('DELETE FROM studio_projects WHERE id=$1 AND user_id=$2 AND version=$3 RETURNING id', [req.params.id, requireStudioUser(req).id, version]); ensureCredit(result.rowCount, 409, 'Project changed or is no longer available.'); await audit(db, requireStudioUser(req).id, 'project.delete', String(req.params.id)); }); res.json({ deleted: true });
  }));
  return router;
}
