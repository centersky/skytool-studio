import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LIVERY_TEXTURE_TRANSFORM } from '../src/utils/liveryUvMapper.ts';
import { zipSync, strToU8 } from 'fflate';

let server: ChildProcess;
let baseUrl: string;
let output = '';

before(async () => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>((resolve, reject) => probe.close((err) => err ? reject(err) : resolve()));
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), HOST: '127.0.0.1', GEMINI_API_KEY: 'MY_GEMINI_API_KEY', STUDIO_CREDITS_ENABLED: 'false' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout!.on('data', (chunk) => { output += chunk.toString(); });
  server.stderr!.on('data', (chunk) => { output += chunk.toString(); });
  server.on('error', (err) => { output += err.message; });

  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(`Test server exited: ${output}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch { /* Wait for the child server to bind its port. */ }
    await delay(100);
  }
  throw new Error(`Test server did not start: ${output}`);
}, { timeout: 20000 });

after(async () => {
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
});

async function post(endpoint: string, body: unknown) {
  return fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('native export capabilities distinguish bounded UV editing from unavailable general YFT rewriting', async () => {
  const response = await fetch(`${baseUrl}/api/vehicle-export/capabilities`);
  assert.equal(response.status, 200);
  const capability = await response.json();
  assert.equal(typeof capability.modeA, 'boolean');
  assert.equal(capability.modeB, false);
  assert.equal(typeof capability.advancedUv, 'boolean');
  assert.match(capability.modeBReason, /Advanced UV Editing/);
  assert.match(capability.modeBReason, /topology/);
});

test('offline photo API exposes renderer availability and never substitutes malformed vehicle snapshots', async () => {
  const capability = await fetch(`${baseUrl}/api/photo-render/capabilities`);
  assert.equal(capability.status, 200); const value = await capability.json();
  assert.equal(typeof value.available, 'boolean'); assert.equal(typeof value.reason, 'string');
  for (const files of [{ 'manifest.json': strToU8('{}') }, { '../escape.py': strToU8('unsafe') }] as Record<string, Uint8Array>[]) {
    const response = await fetch(`${baseUrl}/api/photo-render/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: zipSync(files) as Uint8Array<ArrayBuffer> });
    assert.equal(response.status, 422); const result = await response.json(); assert.equal(result.geometrySubstituted, false); assert.ok(result.error);
  }
  for (const suffix of ['', '/image', '/report']) assert.equal((await fetch(`${baseUrl}/api/photo-render/jobs/not-a-job${suffix}`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/photo-render/jobs/not-a-job`, { method: 'DELETE' })).status, 404);
});

test('Emergency Lights exposes availability and rejects unsafe native operations without a ZIP', async () => {
  const capability = await fetch(`${baseUrl}/api/emergency-lights/capabilities`);
  assert.equal(capability.status, 200); assert.equal(typeof (await capability.json()).available, 'boolean');
  for (const manifest of [{ version: 1, action: 'create-light', files: [] }, { version: 1, action: 'export', files: ['../bad.yft'], activeModel: '../bad.yft' }]) {
    const response = await fetch(`${baseUrl}/api/emergency-lights`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
      body: zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)) }) as Uint8Array<ArrayBuffer> });
    assert.equal(response.status, 422); const result = await response.json();
    assert.equal(result.modelChanged, false); assert.ok(result.unsupportedModifications.length);
    assert.match(response.headers.get('content-type')!, /json/);
  }
  const invalidPatch = await fetch(`${baseUrl}/api/emergency-lights`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({ 'a.yft': new Uint8Array(20), 'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'export', activeModel: 'a.yft', files: ['a.yft'], changedFilesOnly: 'true' })) }) as Uint8Array<ArrayBuffer> });
  assert.equal(invalidPatch.status, 422); assert.match((await invalidPatch.json()).error, /delivery mode/i);
});

test('advanced UV endpoint rejects unsupported manifests without changing a model', async () => {
  const response = await fetch(`${baseUrl}/api/advanced-uv`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({ 'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'create-fake-geometry', models: [] })) }) as Uint8Array<ArrayBuffer> });
  assert.equal(response.status, 422);
  const result = await response.json();
  assert.equal(result.modelChanged, false);
  assert.ok(result.unsupportedModifications.length);
});

test('emergency controls reject malformed and unbounded drafts before native parsing', async () => {
  for (const controls of [{ edits: [], bpm: 0 }, { edits: [{ id: 'siren', phase: 32 }] }, { edits: [{ id: 'siren', enabled: 'false' }] }, { edits: [], inject: true }]) {
    const response = await fetch(`${baseUrl}/api/emergency-lights`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
      body: zipSync({ 'a.yft': new Uint8Array(20), 'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'export', activeModel: 'a.yft', files: ['a.yft'], edits: [], controls })) }) as Uint8Array<ArrayBuffer> });
    assert.equal(response.status, 422);
    const result = await response.json(); assert.equal(result.modelChanged, false); assert.match(result.error, /control|tempo/i);
  }
});

test('native export never serves a vehicle ZIP for Mode B or malformed requests', async () => {
  const response = await fetch(`${baseUrl}/api/vehicle-export`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({ 'manifest.json': strToU8(JSON.stringify({ version: 1, mode: 'modify' })) }) as Uint8Array<ArrayBuffer> });
  assert.equal(response.status, 422);
  assert.match(response.headers.get('Content-Type') || '', /application\/json/);
  assert.ok((await response.json()).error);
});

test('native export requires the original YTD unless new dictionary creation is explicit', async () => {
  const response = await fetch(`${baseUrl}/api/vehicle-export`, { method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({ 'manifest.json': strToU8(JSON.stringify({ version: 1, mode: 'preserve', activeModel: 'custom_car.yft', models: ['custom_car.yft'], dictionaries: [] })) }) as Uint8Array<ArrayBuffer> });
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /Import the original YTD/);
});

test('production server serves the studio page and its compiled JavaScript', async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('Skytool'));
  const script = html.match(/src="([^\"]+\.js)"/);
  assert.ok(script, 'Expected a built JavaScript entry');
  const bundle = await fetch(new URL(script[1], baseUrl));
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get('content-type') || '', /javascript/);
});

test('public landing, login, pricing and editor deep links serve the production entry', async () => {
  for (const route of ['/app', '/pricing', '/login', '/?studioCheckout=returned']) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200, route);
    assert.match(response.headers.get('content-type') || '', /text\/html/);
    assert.match(await response.text(), /id="root"/);
  }
  const screenshot = await fetch(`${baseUrl}/assets/landing/editor.jpg`);
  assert.equal(screenshot.status, 200);
  assert.match(screenshot.headers.get('content-type') || '', /image\/jpeg/);
});

test('health endpoint reports the working local livery engine without an API key', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.deepEqual(await response.json(), { status: 'ok', aiMode: 'uv_knowledge_engine' });
});

test('library search returns relevant Slovak police references', async () => {
  const response = await post('/api/ai/library-search', { query: 'Slovak police 158' });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.equal(results[0].entry.id, 'sk_police_modern_2023');
});

test('livery endpoint generates three editable designs without Gemini', async () => {
  const response = await post('/api/ai/livery', { prompt: 'Slovak police blue yellow white', vehicleName: 'kodiaqpz_hi' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.source, 'uv_knowledge_engine');
  assert.equal(result.variations.length, 3);
  assert.ok(result.spec.layers.length >= 4);
  assert.ok(result.retrievedReferences.length > 0);
});

test('reference endpoint reconstructs faithful and creative livery designs', async () => {
  const response = await post('/api/ai/reference-analyze', {
    referenceTitle: 'Police reference', photoNames: ['side.jpg'],
    extractedHintText: 'POLÍCIA 158', dominantHexes: ['#FFFFFF', '#0D2B6B', '#D8FF00'],
  });
  assert.equal(response.status, 200);
  const { analysis } = await response.json();
  assert.ok(analysis.faithfulSpec.layers.length >= 4);
  assert.ok(analysis.creativeSpec.layers.length >= 4);
});

test('edit endpoint updates the generated design and rejects missing layers', async () => {
  const generated = await (await post('/api/ai/livery', {})).json();
  const spec = generated.spec;
  const response = await post('/api/ai/edit-command', {
    command: 'Move the stripe higher',
    currentState: {
      layers: spec.layers, baseCoatHex: spec.baseCoatHex, secondaryCoatHex: spec.secondaryCoatHex,
      pearlescentHex: spec.pearlescentHex, metalness: spec.metalness, roughness: spec.roughness,
      textureTransform: DEFAULT_LIVERY_TEXTURE_TRANSFORM,
    },
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.nextState.layers.find((layer: { type: string }) => layer.type === 'stripe').v >
    spec.layers.find((layer: { type: string }) => layer.type === 'stripe').v);
  const invalid = await post('/api/ai/edit-command', { command: 'Move the stripe higher' });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'Missing currentState.layers');
});

test('API errors return JSON for unknown endpoints and malformed requests', async () => {
  const missing = await fetch(`${baseUrl}/api/missing`);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'API endpoint not found');
  const malformed = await fetch(`${baseUrl}/api/ai/livery`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, 'Invalid JSON request body');
});
