import { studioFetch } from './studioCredits';
import type { StudioFeature } from './studioCreditFeatures';

// Stay comfortably under Cloud Run's 32 MiB HTTP/1.1 request body limit.
export const CHUNK_UPLOAD_THRESHOLD_BYTES = 14 * 1024 * 1024;
export const CHUNK_UPLOAD_PART_BYTES = 10 * 1024 * 1024;

export async function readHttpErrorMessage(response: Response, fallback: string): Promise<string> {
  const raw = await response.text().catch(() => '');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim().length > 0) {
        return parsed.error.trim();
      }
    } catch {
      // Non-JSON proxy/gateway response (e.g. Cloud Run 413/502/504 HTML).
    }
  }
  if (response.status === 413) {
    return `${fallback} (HTTP 413: request payload too large for gateway).`;
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return `${fallback} (HTTP ${response.status}: server timed out or temporarily unavailable).`;
  }
  const trimmed = raw.trim();
  if (trimmed && !trimmed.startsWith('<') && trimmed.length <= 240) {
    return trimmed;
  }
  return response.status ? `${fallback} (HTTP ${response.status}).` : fallback;
}

async function uploadInChunks(packed: Uint8Array, signal: AbortSignal): Promise<string> {
  const initRes = await fetch('/api/upload-chunks/init', { method: 'POST', signal });
  if (!initRes.ok) {
    throw new Error(await readHttpErrorMessage(initRes, 'Failed to initialize chunked upload'));
  }
  const { sessionId } = await initRes.json() as { sessionId: string };
  try {
    let chunkIndex = 0;
    for (let offset = 0; offset < packed.byteLength; offset += CHUNK_UPLOAD_PART_BYTES) {
      signal.throwIfAborted();
      const slice = packed.subarray(offset, Math.min(offset + CHUNK_UPLOAD_PART_BYTES, packed.byteLength));
      const chunkRes = await fetch(`/api/upload-chunks/${encodeURIComponent(sessionId)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Chunk-Index': String(chunkIndex),
        },
        body: slice as Uint8Array<ArrayBuffer>,
        signal,
      });
      if (!chunkRes.ok) {
        throw new Error(await readHttpErrorMessage(chunkRes, `Failed to upload archive chunk ${chunkIndex + 1}`));
      }
      chunkIndex++;
    }
    return sessionId;
  } catch (error) {
    void fetch(`/api/upload-chunks/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
}

export async function postZipWithChunking(
  url: string,
  packed: Uint8Array,
  signal: AbortSignal,
  feature: StudioFeature,
  options: { retryOnConflict?: boolean; cancelLabel?: string } = {}
): Promise<Response> {
  const maxAttempts = options.retryOnConflict ? 30 : 0;
  const cancelLabel = options.cancelLabel || 'Operation cancelled';

  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    let response: Response;
    if (packed.byteLength > CHUNK_UPLOAD_THRESHOLD_BYTES) {
      const sessionId = await uploadInChunks(packed, signal);
      response = await studioFetch(
        url,
        {
          method: 'POST',
          headers: { 'X-Upload-Session': sessionId },
          signal,
        },
        feature
      );
    } else {
      response = await studioFetch(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/zip' },
          body: packed as Uint8Array<ArrayBuffer>,
          signal,
        },
        feature
      );
    }

    if (response.status !== 409 || attempt >= maxAttempts) {
      return response;
    }
    await response.text().catch(() => {});
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(new DOMException(cancelLabel, 'AbortError'));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, 500);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
  }
}
