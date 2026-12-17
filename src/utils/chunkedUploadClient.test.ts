import test from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK_UPLOAD_THRESHOLD_BYTES, postZipWithChunking } from './chunkedUploadClient';

test('postZipWithChunking falls back to direct ZIP POST when /api/upload-chunks/init returns 404', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; contentType: string | null; session: string | null; bodyBytes: number }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    if (url === '/api/credits/status') {
      return new Response(JSON.stringify({ enabled: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const bodyBytes = init?.body instanceof Uint8Array ? init.body.byteLength : 0;
    calls.push({
      url,
      contentType: headers.get('content-type'),
      session: headers.get('x-upload-session'),
      bodyBytes,
    });
    if (url === '/api/upload-chunks/init') {
      return new Response(JSON.stringify({ error: 'API endpoint not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/emergency-lights/convert-els') {
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      });
    }
    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const largeZip = new Uint8Array(CHUNK_UPLOAD_THRESHOLD_BYTES + 1024);
    largeZip.set([0x50, 0x4b, 0x03, 0x04], 0);
    const response = await postZipWithChunking(
      '/api/emergency-lights/convert-els',
      largeZip,
      new AbortController().signal,
      'emergency.export'
    );
    assert.equal(response.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, '/api/upload-chunks/init');
    assert.equal(calls[1].url, '/api/emergency-lights/convert-els');
    assert.equal(calls[1].contentType, 'application/zip');
    assert.equal(calls[1].session, null);
    assert.equal(calls[1].bodyBytes, largeZip.byteLength);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('postZipWithChunking uploads in chunks and submits X-Upload-Session when chunk API is available', async () => {
  const originalFetch = globalThis.fetch;
  const sessionId = '11111111-2222-3333-4444-555555555555';
  const uploadedChunkBytes: number[] = [];
  let submittedSession: string | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    if (url === '/api/credits/status') {
      return new Response(JSON.stringify({ enabled: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/upload-chunks/init') {
      return new Response(JSON.stringify({ sessionId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === `/api/upload-chunks/${sessionId}`) {
      assert.ok(init?.body instanceof Uint8Array);
      uploadedChunkBytes.push(init.body.byteLength);
      return new Response(JSON.stringify({ receivedChunks: uploadedChunkBytes.length }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/emergency-lights/convert-els') {
      submittedSession = headers.get('x-upload-session');
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      });
    }
    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const largeZip = new Uint8Array(CHUNK_UPLOAD_THRESHOLD_BYTES + 2048);
    const response = await postZipWithChunking(
      '/api/emergency-lights/convert-els',
      largeZip,
      new AbortController().signal,
      'emergency.export'
    );
    assert.equal(response.status, 200);
    assert.equal(submittedSession, sessionId);
    assert.equal(uploadedChunkBytes.reduce((sum, n) => sum + n, 0), largeZip.byteLength);
    assert.ok(uploadedChunkBytes.length >= 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('postZipWithChunking falls back to direct ZIP POST if X-Upload-Session returns 404 session expired', async () => {
  const originalFetch = globalThis.fetch;
  const sessionId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  let directFallbackUsed = false;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    if (url === '/api/credits/status') {
      return new Response(JSON.stringify({ enabled: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === '/api/upload-chunks/init') {
      return new Response(JSON.stringify({ sessionId }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === `/api/upload-chunks/${sessionId}`) {
      return new Response(JSON.stringify({ receivedChunks: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === '/api/emergency-lights/convert-els' && headers.get('x-upload-session')) {
      return new Response(JSON.stringify({ error: 'Upload session expired or not found. Please retry.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/emergency-lights/convert-els' && headers.get('content-type') === 'application/zip') {
      directFallbackUsed = true;
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200, headers: { 'Content-Type': 'application/zip' } });
    }
    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  try {
    const largeZip = new Uint8Array(CHUNK_UPLOAD_THRESHOLD_BYTES + 1024);
    const response = await postZipWithChunking(
      '/api/emergency-lights/convert-els',
      largeZip,
      new AbortController().signal,
      'emergency.export'
    );
    assert.equal(response.status, 200);
    assert.equal(directFallbackUsed, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
