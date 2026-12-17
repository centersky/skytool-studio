import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LIVERY_TEXTURE_TRANSFORM } from '../src/utils/liveryUvMapper.ts';
import { zipSync, strToU8 } from 'fflate';
import { createCanvas } from '@napi-rs/canvas';
import type { GenerateContentParameters, GoogleGenAI } from '@google/genai';
import { generateLiveryStudioConcepts, identifyVehicleFromCaptures, requestLiveryPhotoAnalysis } from '../server/liveryStudioV1.ts';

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
    env: {
      ...process.env, NODE_ENV: 'production', PORT: String(port), HOST: '127.0.0.1',
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY', STUDIO_CREDITS_ENABLED: 'false',
      // These small hand-built RSC7 fixtures exercise the built-in reader and lack a complete CodeWalker drawable.
      ASSET_EXPORT_CLI: fileURLToPath(new URL('./fixtures/builtin-reader-only/AssetExportCli.dll', import.meta.url)),
    },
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

test('model mark endpoint rejects unexpected archive entries and non-native vehicles before writing', async () => {
  const endpoint = '/api/vehicle-export/model-mark';
  assert.equal((await post(endpoint, { model: 'car.yft' })).status, 400);
  const send = (entries: Record<string, Uint8Array>) => fetch(baseUrl + endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: Uint8Array.from(zipSync(entries)),
  });
  const nonModel = await send({ 'car.ytd': strToU8('fake') });
  assert.equal(nonModel.status, 422);
  assert.match((await nonModel.json()).error, /Invalid or oversized SKYTOOL model archive/);
  const fakeYft = await send({ 'car.yft': strToU8('fake model') });
  assert.equal(fakeYft.status, 422);
  assert.match((await fakeYft.json()).error, /PC RSC7 YFT/);
});

test('license plate API rejects unsafe archives and requires original PC RSC7 assets', async () => {
  const endpoint = `${baseUrl}/api/license-plates`;
  const noZip = await post('/api/license-plates', { model: 'car.yft' });
  assert.equal(noZip.status, 400);
  const send = (files: Record<string, Uint8Array>) => fetch(endpoint, { method: 'POST',
    headers: { 'Content-Type': 'application/zip' }, body: Uint8Array.from(zipSync(files)) });
  const manifest = strToU8(JSON.stringify({ action: 'inspect', model: 'car.yft' }));
  const unsafe = await send({ 'manifest.json': manifest, '../car.yft': strToU8('RSC7') });
  assert.equal(unsafe.status, 422);
  assert.match((await unsafe.json()).error, /Invalid or oversized plate archive/);
  const badModel = await send({ 'manifest.json': manifest, 'car.yft': strToU8('arbitrary data') });
  assert.equal(badModel.status, 422);
  assert.match((await badModel.json()).error, /PC RSC7 YFT/);
});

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
  assert.equal(capability.status, 200);
  const capJson = await capability.json();
  assert.equal(capJson.available, true);
  assert.equal(capJson.configurationAvailable, true);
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

test('Emergency Lights built-in inspector scans YFT + YTD + META and exports validated color and flash changes', async () => {
  const { deflateRawSync } = await import('node:zlib');
  const { unzipSync, strFromU8 } = await import('fflate');
  const { rageJoaat } = await import('../src/utils/rsc7BinaryParser.ts');

  // Build a valid PC RSC7 v162 YFT with skeleton (chassis, siren1, siren2), emissive siren mesh, and native LightAttributes.
  const yftBytes = new Uint8Array(8192);
  const yv = new DataView(yftBytes.buffer);
  const ptr = (at: number, target: number) => yv.setUint32(at, 0x50000000 + target, true);
  const enc = new TextEncoder();

  // FragType root: +0x30 DrawablePointer, +0xF0 LightAttributes list (1 entry at 0xE00).
  ptr(0x30, 0x100);
  ptr(0xf0, 0xe00); yv.setUint16(0xf8, 1, true); yv.setUint16(0xfa, 1, true);
  // LightAttributes entry (168 bytes at 0xE00) bound to siren1 bone tag 101, red RGB (#FF0000).
  yv.setFloat32(0xe00 + 0x08, 0.25, true); yv.setFloat32(0xe00 + 0x0c, 0.0, true); yv.setFloat32(0xe00 + 0x10, 1.5, true);
  yftBytes.set([255, 0, 0], 0xe00 + 0x18);
  yftBytes[0xe00 + 0x1b] = 1;
  yv.setFloat32(0xe00 + 0x1c, 2.0, true);
  yv.setUint16(0xe00 + 0x24, 101, true);
  yftBytes[0xe00 + 0x26] = 1;
  yftBytes.set([255, 0, 0], 0xe00 + 0x54);

  // DrawableBase at 0x100: +0x10 ShaderGroup (0x200), +0x18 Skeleton (0xC00), bounds, +0x50 LOD high (0x1B0).
  ptr(0x110, 0x200); ptr(0x118, 0xc00);
  yv.setFloat32(0x12c, 2.5, true);
  yv.setFloat32(0x130, -1, true); yv.setFloat32(0x134, -2, true); yv.setFloat32(0x138, 0, true);
  yv.setFloat32(0x140, 1, true); yv.setFloat32(0x144, 2, true); yv.setFloat32(0x148, 2, true);
  ptr(0x150, 0x1b0);
  ptr(0x1b0, 0x1c0); yv.setUint16(0x1b8, 1, true); yv.setUint16(0x1ba, 1, true);
  ptr(0x1c0, 0x900);

  // Skeleton at 0xC00: 3 bones at 0xC80 (chassis, siren1 tag=101, siren2 tag=102).
  ptr(0xc20, 0xc80); yv.setUint16(0xc5e, 3, true);
  const boneMeta = [
    { name: 'chassis', tag: 0, parent: -1, nameAt: 0xd80 },
    { name: 'siren1', tag: 101, parent: 0, nameAt: 0xd90 },
    { name: 'siren2', tag: 102, parent: 0, nameAt: 0xda0 },
  ];
  boneMeta.forEach((b, idx) => {
    const off = 0xc80 + idx * 0x50;
    yv.setFloat32(off + 0x0c, 1, true);
    yv.setInt16(off + 0x30, -1, true); yv.setInt16(off + 0x32, b.parent, true);
    ptr(off + 0x38, b.nameAt);
    yv.setUint16(off + 0x42, idx, true); yv.setUint16(off + 0x44, b.tag, true);
    yftBytes.set(enc.encode(b.name + '\0'), b.nameAt);
  });

  // ShaderGroup at 0x200 with 1 vehicle_lightsemissive.sps shader referencing external texture "lightbar_leds".
  ptr(0x210, 0x240); yv.setUint16(0x218, 1, true); yv.setUint16(0x21a, 1, true);
  ptr(0x240, 0x300);
  ptr(0x300, 0x340); yv.setUint32(0x308, rageJoaat('vehicle_lightsemissive'), true);
  yftBytes[0x310] = 1; yv.setUint32(0x318, rageJoaat('vehicle_lightsemissive.sps'), true);
  ptr(0x348, 0x400); yv.setUint32(0x350, rageJoaat('DiffuseSampler'), true);
  ptr(0x428, 0x480); yftBytes.set(enc.encode('lightbar_leds\0'), 0x480);

  // DrawableModel at 0x900 with 1 geometry at 0x600 bound to siren1 (bone index 1).
  ptr(0x908, 0x980); yv.setUint16(0x910, 1, true); yv.setUint16(0x912, 1, true);
  ptr(0x920, 0x990); yv.setUint8(0x92b, 1);
  ptr(0x980, 0x600); yv.setUint16(0x990, 0, true);
  ptr(0x618, 0x700); ptr(0x638, 0x780);
  yv.setUint32(0x658, 3, true); yv.setUint32(0x65c, 1, true); yv.setUint16(0x660, 3, true); yv.setUint16(0x670, 24, true);
  yv.setUint16(0x708, 24, true); yv.setUint32(0x710, 0x60000000, true); yv.setUint32(0x718, 3, true); yv.setUint32(0x720, 0x60000000, true); ptr(0x730, 0x800);
  yv.setUint32(0x788, 3, true); yv.setUint32(0x790, 0x60000100, true);
  yv.setUint32(0x800, (1 << 0) | (1 << 3) | (1 << 6), true); yv.setUint16(0x804, 24, true); yftBytes[0x807] = 3;
  yv.setBigUint64(0x808, 6n | (10n << 12n) | (5n << 24n), true);
  for (let v = 0; v < 3; v++) {
    const base = 4096 + v * 24;
    yv.setFloat32(base, v === 1 ? 0.3 : 0.0, true); yv.setFloat32(base + 4, v === 2 ? 0.2 : 0.0, true); yv.setFloat32(base + 8, 1.5, true);
    yftBytes[base + 14] = 127;
    yv.setFloat32(base + 16, v === 1 ? 1 : 0, true); yv.setFloat32(base + 20, v === 2 ? 1 : 0, true);
    yv.setUint16(4096 + 0x100 + v * 2, v, true);
  }
  const yftComp = deflateRawSync(yftBytes);
  const yftArchive = new Uint8Array(16 + yftComp.length);
  const yh = new DataView(yftArchive.buffer);
  yh.setUint32(0, 0x37435352, true); yh.setUint32(4, 162, true); yh.setUint32(8, 0x08000003, true); yh.setUint32(12, 0x08000003, true);
  yftArchive.set(yftComp, 16);

  // Build matching PC RSC7 YTD containing "lightbar_leds" (4x4 DXT5 red block).
  const ytdBytes = new Uint8Array(8192);
  const dv = new DataView(ytdBytes.buffer);
  const dptr = (at: number, target: number) => dv.setUint32(at, 0x50000000 + target, true);
  dptr(0x30, 0x80); dv.setUint16(0x38, 1, true); dv.setUint16(0x3a, 1, true);
  dptr(0x80, 0x100); dptr(0x128, 0x200);
  ytdBytes.set(enc.encode('lightbar_leds\0'), 0x200);
  dv.setUint16(0x150, 4, true); dv.setUint16(0x152, 4, true); dv.setUint16(0x154, 1, true); dv.setUint16(0x156, 4, true);
  dv.setUint32(0x158, 0x35545844, true); ytdBytes[0x15d] = 1; dv.setUint32(0x170, 0x60000000, true);
  ytdBytes[4096] = 255; ytdBytes[4097] = 255;
  dv.setUint16(4096 + 8, 0xf800, true); dv.setUint16(4096 + 10, 0xf800, true);
  const ytdComp = deflateRawSync(ytdBytes);
  const ytdArchive = new Uint8Array(16 + ytdComp.length);
  const dh = new DataView(ytdArchive.buffer);
  dh.setUint32(0, 0x37435352, true); dh.setUint32(4, 13, true); dh.setUint32(8, 0x08000003, true); dh.setUint32(12, 0x08000003, true);
  ytdArchive.set(ytdComp, 16);

  const carvariations = strToU8('<CVehicleModelInfoVariation><variationData><Item><modelName>patrol</modelName><sirenSettings value="77"/></Item></variationData></CVehicleModelInfoVariation>');
  const carcols = strToU8('<CVehicleModelInfoVarGlobal><Sirens><Item><id value="77"/><timeMultiplier value="1.0"/><sequencerBpm value="600"/><sirens>' +
    '<Item><color value="0xFFFF0000"/><rotate value="false"/><flash value="true"/><intensity value="2.0"/><flashiness><sequencer value="2863311530"/><multiples value="1"/><syncToBpm value="true"/></flashiness></Item>' +
    '<Item><color value="0xFF0000FF"/><rotate value="false"/><flash value="true"/><intensity value="2.0"/><flashiness><sequencer value="1431655765"/><multiples value="1"/><syncToBpm value="true"/></flashiness></Item>' +
    '</sirens></Item></Sirens></CVehicleModelInfoVarGlobal>');

  const files = { 'patrol.yft': yftArchive, 'patrol.ytd': ytdArchive, 'carcols.meta': carcols, 'carvariations.meta': carvariations };
  const inspectRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({ ...files, 'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'inspect', activeModel: 'patrol.yft', files: Object.keys(files) })) }) as Uint8Array<ArrayBuffer>,
  });
  const inspection = await inspectRes.json();
  assert.equal(inspectRes.status, 200, inspection.error);
  const sirens = inspection.lights.filter((l: { kind: string }) => l.kind === 'siren');
  const nativeLight = inspection.lights.find((l: { kind: string }) => l.kind === 'native');
  const textureLight = inspection.lights.find((l: { kind: string }) => l.kind === 'texture');
  assert.equal(sirens.length, 2);
  assert.equal(sirens[0].configuration.editable, true);
  assert.ok(nativeLight && nativeLight.editable && nativeLight.color === '#FF0000');
  assert.ok(textureLight && textureLight.editable && textureLight.texture === 'lightbar_leds');

  const exportRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      ...files,
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'export', activeModel: 'patrol.yft', files: Object.keys(files),
        assetFingerprint: inspection.assetFingerprint, acknowledgeShared: true,
        edits: [
          { id: sirens[0].id, color: '#00FF00' },
          { id: nativeLight.id, color: '#FF8800' },
          { id: textureLight.id, color: '#0000FF' },
        ],
        controls: { edits: [{ id: sirens[0].id, sequencer: 0x00050005, phase: 4, intensity: 4 }], bpm: 480 },
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(exportRes.status, 200);
  const exportedZip = unzipSync(new Uint8Array(await exportRes.arrayBuffer()));
  const report = JSON.parse(strFromU8(exportedZip['emergency-lights-report.json']));
  assert.equal(report.checks.fullResourceAllowlist, 'passed');
  assert.match(strFromU8(exportedZip['carcols.meta']), /0xFF00FF00/);
  assert.match(strFromU8(exportedZip['carcols.meta']), /sequencerBpm value="480"/);

  // Re-inspect exported assets to confirm all edits survive full reopening.
  const reInspectRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'patrol.yft': exportedZip['patrol.yft'],
      'patrol.ytd': exportedZip['patrol.ytd'],
      'carcols.meta': exportedZip['carcols.meta'],
      'carvariations.meta': exportedZip['carvariations.meta'],
      'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'inspect', activeModel: 'patrol.yft', files: Object.keys(files) })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(reInspectRes.status, 200);
  const reopened = await reInspectRes.json();
  assert.equal(reopened.lights.find((l: { id: string }) => l.id === sirens[0].id)?.color, '#00FF00');
  assert.equal(reopened.lights.find((l: { id: string }) => l.id === nativeLight.id)?.color, '#FF8800');
  assert.equal(reopened.lights.find((l: { kind: string; texture?: string }) => l.kind === 'texture' && l.texture === 'lightbar_leds')?.color, '#0000FF');

  // Export complete FiveM resource ZIP (stream/*.yft, stream/*.ytd, *.meta, fxmanifest.lua) with edits applied.
  const fullVehicleRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      ...files,
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'export', activeModel: 'patrol.yft', files: Object.keys(files),
        assetFingerprint: inspection.assetFingerprint, acknowledgeShared: true, changedFilesOnly: false, fivemResourceLayout: true,
        edits: [
          { id: sirens[0].id, color: '#00FF00' },
          { id: nativeLight.id, color: '#FF8800' },
        ],
        controls: { edits: [{ id: sirens[0].id, sequencer: 0x0f0f0f0f }], bpm: 520 },
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(fullVehicleRes.status, 200);
  assert.match(fullVehicleRes.headers.get('Content-Disposition') || '', /filename="patrol_fivem\.zip"/);
  const fullZip = unzipSync(new Uint8Array(await fullVehicleRes.arrayBuffer()));
  assert.ok(fullZip['patrol/stream/patrol.yft']?.length > 16);
  assert.ok(fullZip['patrol/stream/patrol_hi.yft']?.length > 16);
  assert.ok(fullZip['patrol/stream/patrol.ytd']?.length > 16);
  assert.ok(fullZip['patrol/handling.meta']?.length > 0);
  assert.ok(fullZip['patrol/vehicles.meta']?.length > 0);
  assert.ok(fullZip['patrol/carcols.meta']?.length > 0);
  assert.ok(fullZip['patrol/carvariations.meta']?.length > 0);
  assert.ok(fullZip['patrol/fxmanifest.lua']?.length > 0);
  assert.equal(fullZip['patrol/emergency-lights-report.json'], undefined);
  assert.equal(Object.keys(fullZip).some(name => /report\.json/i.test(name)), false);
  assert.match(strFromU8(fullZip['patrol/handling.meta']), /<handlingName>PATROL<\/handlingName>/);
  assert.match(strFromU8(fullZip['patrol/vehicles.meta']), /<modelName>patrol<\/modelName>/);
  assert.match(strFromU8(fullZip['patrol/vehicles.meta']), /<txdName>patrol<\/txdName>/);
  assert.match(strFromU8(fullZip['patrol/vehicles.meta']), /<handlingId>PATROL<\/handlingId>/);
  const manifestLua = strFromU8(fullZip['patrol/fxmanifest.lua']);
  assert.match(manifestLua, /fx_version 'cerulean'/);
  assert.match(manifestLua, /data_file 'HANDLING_FILE' 'handling\.meta'/);
  assert.match(manifestLua, /data_file 'VEHICLE_METADATA_FILE' 'vehicles\.meta'/);
  assert.match(manifestLua, /data_file 'CARCOLS_FILE' 'carcols\.meta'/);
  assert.match(manifestLua, /data_file 'VEHICLE_VARIATION_FILE' 'carvariations\.meta'/);
  assert.match(strFromU8(fullZip['patrol/carcols.meta']), /0xFF00FF00/);
  assert.match(strFromU8(fullZip['patrol/carcols.meta']), /sequencerBpm value="520"/);

  // Also allow exporting complete FiveM vehicle with 0 new light drafts (e.g. right after Non-ELS conversion preview).
  const unmodifiedFullRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      ...files,
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'export', activeModel: 'patrol.yft', files: Object.keys(files),
        assetFingerprint: inspection.assetFingerprint, changedFilesOnly: false, fivemResourceLayout: true,
        edits: [],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(unmodifiedFullRes.status, 200);
  const unmodifiedZip = unzipSync(new Uint8Array(await unmodifiedFullRes.arrayBuffer()));
  assert.ok(unmodifiedZip['patrol/stream/patrol.yft']?.length > 16);
  assert.ok(unmodifiedZip['patrol/stream/patrol.ytd']?.length > 16);
  assert.ok(unmodifiedZip['patrol/fxmanifest.lua']?.length > 0);

  // Verify chunked upload session transport works end-to-end with X-Upload-Session header (bypasses proxy 32 MiB limit).
  const chunkedPayload = zipSync({
    ...files,
    'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'inspect', activeModel: 'patrol.yft', files: Object.keys(files) })),
  });
  const initRes = await fetch(`${baseUrl}/api/upload-chunks/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ totalBytes: chunkedPayload.byteLength }),
  });
  assert.equal(initRes.status, 200);
  const { sessionId } = await initRes.json() as { sessionId: string };
  assert.ok(sessionId);
  const splitPoint = Math.floor(chunkedPayload.byteLength / 2);
  const post1 = await fetch(`${baseUrl}/api/upload-chunks/${encodeURIComponent(sessionId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': '0' },
    body: chunkedPayload.subarray(0, splitPoint) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(post1.status, 200);
  const post2 = await fetch(`${baseUrl}/api/upload-chunks/${encodeURIComponent(sessionId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': '1' },
    body: chunkedPayload.subarray(splitPoint) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(post2.status, 200);
  const chunkedInspectRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST',
    headers: { 'X-Upload-Session': sessionId },
  });
  assert.equal(chunkedInspectRes.status, 200);
  const chunkedInspection = await chunkedInspectRes.json();
  assert.equal(chunkedInspection.assetFingerprint, inspection.assetFingerprint);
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

test('POST /api/emergency-lights/convert-els converts selected ELS extras to Non-ELS sirens while keeping normal extras', async () => {
  const { deflateRawSync } = await import('node:zlib');
  const { unzipSync, strFromU8 } = await import('fflate');
  const { rageJoaat } = await import('../src/utils/rsc7BinaryParser.ts');
  const enc = new TextEncoder();
  const yftBytes = new Uint8Array(8192);
  const yv = new DataView(yftBytes.buffer);
  const ptr = (at: number, target: number) => yv.setUint32(at, 0x50000000 + target, true);

  // FragType root -> DrawableBase at 0x100
  ptr(0x30, 0x100);
  ptr(0x110, 0x200); ptr(0x118, 0xc00);
  yv.setFloat32(0x12c, 2.5, true);
  ptr(0x150, 0x1b0);
  ptr(0x1b0, 0x1c0); yv.setUint16(0x1b8, 2, true); yv.setUint16(0x1ba, 2, true);
  ptr(0x1c0, 0x900); ptr(0x1c8, 0x940);

  // Skeleton at 0xC00: 3 bones (chassis, extra_1, extra_8), BonesMap (7 buckets at 0xB00, nodes at 0xB40), InvTrans (0xE00), Trans (0xEC0).
  ptr(0xc10, 0xb00); yv.setUint16(0xc18, 7, true);
  ptr(0xc20, 0xc80); yv.setUint16(0xc5e, 3, true);
  ptr(0xc28, 0xe00); ptr(0xc30, 0xec0);
  const bones = [
    { name: 'chassis', tag: 38221, parent: -1, nameAt: 0xd80 },
    { name: 'extra_1', tag: 8874, parent: 0, nameAt: 0xd90 },
    { name: 'extra_8', tag: 8881, parent: 0, nameAt: 0xda0 },
  ];
  bones.forEach((b, idx) => {
    const off = 0xc80 + idx * 0x50;
    yv.setFloat32(off + 0x0c, 1, true);
    yv.setInt16(off + 0x30, -1, true); yv.setInt16(off + 0x32, b.parent, true);
    ptr(off + 0x38, b.nameAt);
    yv.setUint16(off + 0x42, idx, true); yv.setUint16(off + 0x44, b.tag, true);
    yftBytes.set(enc.encode(b.name + '\0'), b.nameAt);
    // Identity matrices for Trans and InvTrans
    for (const base of [0xe00 + idx * 64, 0xec0 + idx * 64]) {
      yv.setFloat32(base + 0, 1, true); yv.setFloat32(base + 20, 1, true); yv.setFloat32(base + 40, 1, true);
    }
    // BonesMap node
    const nodeOff = 0xb40 + idx * 16;
    const bucket = b.tag % 7;
    const prevHead = yv.getUint32(0xb00 + bucket * 8, true);
    yv.setUint32(nodeOff, b.tag, true);
    yv.setUint32(nodeOff + 4, idx, true);
    yv.setUint32(nodeOff + 8, prevHead, true);
    ptr(0xb00 + bucket * 8, nodeOff);
  });

  // ShaderGroup at 0x200: shader 0 = vehicle_lightsemissive, shader 1 = vehicle_generic
  ptr(0x210, 0x240); yv.setUint16(0x218, 2, true); yv.setUint16(0x21a, 2, true);
  ptr(0x240, 0x300); ptr(0x248, 0x380);
  ptr(0x300, 0x340); yv.setUint32(0x308, rageJoaat('vehicle_lightsemissive'), true);
  yftBytes[0x310] = 1; yv.setUint32(0x318, rageJoaat('vehicle_lightsemissive.sps'), true);
  ptr(0x348, 0x400); yv.setUint32(0x350, rageJoaat('DiffuseSampler'), true);
  ptr(0x428, 0x480); yftBytes.set(enc.encode('emerglights\0'), 0x480);

  yv.setUint32(0x388, rageJoaat('vehicle_generic'), true);
  yftBytes[0x390] = 0; yv.setUint32(0x398, rageJoaat('vehicle_generic.sps'), true);

  // Model 0 at 0x900 -> geom 0x600 (bone 1 = extra_1, shader 0 = emissive)
  // Model 1 at 0x940 -> geom 0x690 (bone 2 = extra_8, shader 1 = generic equipment)
  const buildModel = (mOff: number, gList: number, sMap: number, gOff: number, vbOff: number, ibOff: number, boneIdx: number, shaderIdx: number, vOff: number, iOff: number, xOffset: number) => {
    ptr(mOff + 0x08, gList); yv.setUint16(mOff + 0x10, 1, true); yv.setUint16(mOff + 0x12, 1, true);
    ptr(mOff + 0x20, sMap); yv.setUint8(mOff + 0x2b, boneIdx);
    ptr(gList, gOff); yv.setUint16(sMap, shaderIdx, true);
    ptr(gOff + 0x18, vbOff); ptr(gOff + 0x38, ibOff);
    yv.setUint32(gOff + 0x58, 3, true); yv.setUint32(gOff + 0x5c, 1, true); yv.setUint16(gOff + 0x60, 3, true); yv.setUint16(gOff + 0x70, 24, true);
    yv.setUint16(vbOff + 0x08, 24, true); yv.setUint32(vbOff + 0x10, 0x60000000 + vOff, true); yv.setUint32(vbOff + 0x18, 3, true); ptr(vbOff + 0x30, 0x800);
    yv.setUint32(ibOff + 0x08, 3, true); yv.setUint32(ibOff + 0x10, 0x60000000 + iOff, true);
    for (let v = 0; v < 3; v++) {
      const base = 4096 + vOff + v * 24;
      yv.setFloat32(base, xOffset + (v === 1 ? 0.4 : 0), true);
      yv.setFloat32(base + 4, v === 2 ? 0.3 : 0, true);
      yv.setFloat32(base + 8, 1.2, true);
      yftBytes[base + 14] = 127;
      yv.setUint16(4096 + iOff + v * 2, v, true);
    }
  };
  yv.setUint32(0x800, (1 << 0) | (1 << 3) | (1 << 6), true); yv.setUint16(0x804, 24, true); yftBytes[0x807] = 3;
  yv.setBigUint64(0x808, 6n | (10n << 12n) | (5n << 24n), true);
  buildModel(0x900, 0x980, 0x990, 0x600, 0x700, 0x780, 1, 0, 0x000, 0x100, -0.3);
  buildModel(0x940, 0x9a0, 0x9b0, 0x500, 0x740, 0x7a0, 2, 1, 0x200, 0x300, 0.3);

  const yftComp = deflateRawSync(yftBytes);
  const yftArchive = new Uint8Array(16 + yftComp.length);
  const yh = new DataView(yftArchive.buffer);
  yh.setUint32(0, 0x37435352, true); yh.setUint32(4, 162, true); yh.setUint32(8, 0x08000003, true); yh.setUint32(12, 0x08000003, true);
  yftArchive.set(yftComp, 16);

  // 1. Inspect ELS vehicle first: should detect both extra_1 (emissive) and extra_8 (non-emissive).
  const preInspect = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': yftArchive,
      'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'inspect', activeModel: 'elsunit.yft', files: ['elsunit.yft'] })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(preInspect.status, 200);
  const preJson = await preInspect.json();
  assert.equal(preJson.elsExtras.length, 2);
  assert.deepEqual(preJson.elsOccupiedSirenSlots, []);
  assert.deepEqual(preJson.elsExtras.map((e: { bone: string; emissive: boolean }) => [e.bone, e.emissive]), [
    ['extra_1', true],
    ['extra_8', false],
  ]);

  // 2. Convert ONLY extra_1 -> siren1 while keeping extra_8 as a normal extra.
  const convertRes = await fetch(`${baseUrl}/api/emergency-lights/convert-els`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': yftArchive,
      'manifest.json': strToU8(JSON.stringify({
        version: 1,
        activeModel: 'elsunit.yft',
        files: ['elsunit.yft'],
        sirenSettingId: 1337,
        bpm: 600,
        scaleFactor: 100,
        mappings: [{ sourceBone: 'extra_1', targetSiren: 1, color: '#0000FF', sequencer: 0x00aa00aa, intensity: 3.5 }],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(convertRes.status, 200);
  const outZip = unzipSync(new Uint8Array(await convertRes.arrayBuffer()));
  const report = JSON.parse(strFromU8(outZip['els-conversion-report.json']));
  assert.equal(report.checks.fullResourceAllowlist, 'passed');
  assert.equal(report.checks.metadataReopen, 'passed');
  assert.deepEqual(report.keptExtras, ['extra_8']);
  assert.equal(report.convertedSirens[0].targetBone, 'siren1');
  assert.equal(report.convertedSirens[0].scaled, true);
  assert.ok(outZip['carcols.meta'] && outZip['carvariations.meta'] && outZip['NON_ELS_INSTALL.txt']);

  // 2b. Verify rigid (unskinned) vertex buffer is re-centered around (0,0,0) and GTA V runtime ON pos = exact original!
  const { inflateRsc7Stream, parseRsc7BinaryArchive } = await import('../src/utils/rsc7BinaryParser.ts');
  const patchedRaw = await inflateRsc7Stream(outZip['elsunit.yft'], 8192, 16 * 1024 * 1024);
  assert.ok(patchedRaw && patchedRaw.length === 8192);
  const pv = new DataView(patchedRaw.buffer, patchedRaw.byteOffset, patchedRaw.byteLength);
  const bTx = pv.getFloat32(0xc80 + 0x50 + 0x10, true);
  const bTy = pv.getFloat32(0xc80 + 0x50 + 0x14, true);
  const bTz = pv.getFloat32(0xc80 + 0x50 + 0x18, true);
  assert.ok(Math.hypot(bTx - (-0.1), bTy - 0.15, bTz - 1.2) < 1e-4, `Unexpected siren1 bone translation: ${[bTx, bTy, bTz]}`);
  const expectedOrigVerts: Array<[number, number, number]> = [
    [-0.3, 0, 1.2],
    [0.1, 0, 1.2],
    [-0.3, 0.3, 1.2],
  ];
  for (let v = 0; v < 3; v++) {
    const vx = pv.getFloat32(4096 + v * 24, true);
    const vy = pv.getFloat32(4096 + v * 24 + 4, true);
    const vz = pv.getFloat32(4096 + v * 24 + 8, true);
    // Rigid vertices must be re-centered near bone origin (0,0,0), never left at centroid!
    assert.ok(Math.hypot(vx, vy, vz) < 0.01, `Rigid siren1 vertex ${v} not re-centered near origin: ${[vx, vy, vz]}`);
    // GTA V rigid shader when ON (scale=100): v_world = v_local * 100 + boneTranslation == original!
    const onX = vx * 100 + bTx;
    const onY = vy * 100 + bTy;
    const onZ = vz * 100 + bTz;
    const [ex, ey, ez] = expectedOrigVerts[v];
    assert.ok(Math.hypot(onX - ex, onY - ey, onZ - ez) < 1e-4, `Rigid siren1 ON mismatch v${v}: ${[onX, onY, onZ]} vs ${[ex, ey, ez]}`);
  }
  // Verify Skytool's own RSC7 3D preview parser transforms the re-centered rigid siren1 back to C_world (Three.js [-rx, rz, ry])!
  const previewParsed = await parseRsc7BinaryArchive('elsunit.yft', outZip['elsunit.yft'].slice().buffer);
  const siren1Part = previewParsed.meshes.find(m => m.boneName === 'siren1');
  assert.ok(siren1Part && siren1Part.positions.length >= 9);
  assert.ok(
    Math.hypot(siren1Part.positions[0] - 0.1, siren1Part.positions[1] - 1.2, siren1Part.positions[2] - 0.15) < 0.02,
    `3D preview rigid siren1 misplaced: ${Array.from(siren1Part.positions.slice(0, 3))}`
  );

  // 3. Re-inspect converted Non-ELS output via /api/emergency-lights: siren1 editable + scaleFactor=100, extra_8 still intact!
  const postInspect = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': outZip['elsunit.yft'],
      'carcols.meta': outZip['carcols.meta'],
      'carvariations.meta': outZip['carvariations.meta'],
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'inspect', activeModel: 'elsunit.yft',
        files: ['elsunit.yft', 'carcols.meta', 'carvariations.meta'],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(postInspect.status, 200);
  const postJson = await postInspect.json();
  const siren1 = postJson.lights.find((l: { kind: string; sirenIndex?: number }) => l.kind === 'siren' && l.sirenIndex === 1);
  assert.ok(siren1 && siren1.editable && siren1.configuration.editable && siren1.color === '#0000FF');
  assert.equal(siren1.playback.scaleFactor, 100);
  assert.equal(postJson.sirenSettingId, 1337);
  assert.deepEqual(postJson.elsExtras.map((e: { bone: string }) => e.bone), ['extra_8']);
  assert.deepEqual(postJson.elsOccupiedSirenSlots, [1]);

  // 4. Second-pass incremental conversion: convert remaining extra_8 -> siren2 (even changing setting ID 1337 -> 1440)
  //    and verify BOTH siren1 (preserved!) and siren2 (newly converted) survive reopening intact.
  const pass2Res = await fetch(`${baseUrl}/api/emergency-lights/convert-els`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': outZip['elsunit.yft'],
      'carcols.meta': outZip['carcols.meta'],
      'carvariations.meta': outZip['carvariations.meta'],
      'manifest.json': strToU8(JSON.stringify({
        version: 1,
        activeModel: 'elsunit.yft',
        files: ['elsunit.yft', 'carcols.meta', 'carvariations.meta'],
        sirenSettingId: 1440,
        bpm: 600,
        scaleFactor: 100,
        mappings: [{ sourceBone: 'extra_8', targetSiren: 2, color: '#FF0000', sequencer: 0xaa00aa00, intensity: 3.0 }],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(pass2Res.status, 200);
  const outZip2 = unzipSync(new Uint8Array(await pass2Res.arrayBuffer()));
  const postInspect2 = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': outZip2['elsunit.yft'],
      'carcols.meta': outZip2['carcols.meta'],
      'carvariations.meta': outZip2['carvariations.meta'],
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'inspect', activeModel: 'elsunit.yft',
        files: ['elsunit.yft', 'carcols.meta', 'carvariations.meta'],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(postInspect2.status, 200);
  const postJson2 = await postInspect2.json();
  assert.equal(postJson2.sirenSettingId, 1440);
  const keptSiren1 = postJson2.lights.find((l: { kind: string; sirenIndex?: number }) => l.kind === 'siren' && l.sirenIndex === 1);
  const addedSiren2 = postJson2.lights.find((l: { kind: string; sirenIndex?: number }) => l.kind === 'siren' && l.sirenIndex === 2);
  assert.ok(keptSiren1 && keptSiren1.editable && keptSiren1.color === '#0000FF' && keptSiren1.playback.sequencer === 0x00aa00aa && keptSiren1.playback.scaleFactor === 100);
  assert.ok(addedSiren2 && addedSiren2.editable && addedSiren2.color === '#FF0000' && addedSiren2.playback.sequencer === 0xaa00aa00 && addedSiren2.playback.scaleFactor === 100);
  assert.equal(postJson2.elsExtras?.length ?? 0, 0);

  // 5. Complete FiveM resource export right after Non-ELS conversion (0 pending light drafts)
  //    packages converted YFT + META + fxmanifest.lua into a ready FiveM resource ZIP.
  const fullConvertedRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'elsunit.yft': outZip2['elsunit.yft'],
      'carcols.meta': outZip2['carcols.meta'],
      'carvariations.meta': outZip2['carvariations.meta'],
      'manifest.json': strToU8(JSON.stringify({
        version: 1, action: 'export', activeModel: 'elsunit.yft',
        files: ['elsunit.yft', 'carcols.meta', 'carvariations.meta'],
        assetFingerprint: postJson2.assetFingerprint,
        changedFilesOnly: false,
        fivemResourceLayout: true,
        edits: [],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(fullConvertedRes.status, 200);
  assert.match(fullConvertedRes.headers.get('Content-Disposition') || '', /filename="elsunit_fivem\.zip"/);
  const fullConvertedZip = unzipSync(new Uint8Array(await fullConvertedRes.arrayBuffer()));
  assert.ok(fullConvertedZip['elsunit/stream/elsunit.yft']?.length > 16);
  assert.ok(fullConvertedZip['elsunit/stream/elsunit_hi.yft']?.length > 16);
  assert.ok(fullConvertedZip['elsunit/handling.meta']?.length > 0);
  assert.ok(fullConvertedZip['elsunit/vehicles.meta']?.length > 0);
  assert.ok(fullConvertedZip['elsunit/carcols.meta']?.length > 0);
  assert.ok(fullConvertedZip['elsunit/carvariations.meta']?.length > 0);
  assert.equal(Object.keys(fullConvertedZip).some(name => /report\.json/i.test(name)), false);
  assert.match(strFromU8(fullConvertedZip['elsunit/handling.meta']), /<handlingName>ELSUNIT<\/handlingName>/);
  assert.match(strFromU8(fullConvertedZip['elsunit/vehicles.meta']), /<modelName>elsunit<\/modelName>/);
  assert.match(strFromU8(fullConvertedZip['elsunit/fxmanifest.lua']), /data_file 'HANDLING_FILE' 'handling\.meta'/);
  assert.match(strFromU8(fullConvertedZip['elsunit/fxmanifest.lua']), /data_file 'VEHICLE_METADATA_FILE' 'vehicles\.meta'/);
  assert.match(strFromU8(fullConvertedZip['elsunit/fxmanifest.lua']), /data_file 'CARCOLS_FILE' 'carcols\.meta'/);

  // 6. Compatibility path: action='convert-els' posted through /api/emergency-lights (also via chunked upload)
  const compatZip = zipSync({
    'elsunit.yft': yftArchive,
    'manifest.json': strToU8(JSON.stringify({
      version: 1,
      action: 'convert-els',
      activeModel: 'elsunit.yft',
      files: ['elsunit.yft'],
      sirenSettingId: 1441,
      bpm: 600,
      scaleFactor: 100,
      mappings: [{ sourceBone: 'extra_1', targetSiren: 1, color: '#0000FF', sequencer: 0x00aa00aa, intensity: 3.5 }],
    })),
  });
  const initChunk = await fetch(`${baseUrl}/api/upload-chunks/init`, { method: 'POST' });
  assert.equal(initChunk.status, 200);
  const { sessionId: elsSessionId } = await initChunk.json();
  const putChunk = await fetch(`${baseUrl}/api/upload-chunks/${elsSessionId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Index': '0' },
    body: compatZip as Uint8Array<ArrayBuffer>,
  });
  assert.equal(putChunk.status, 200);
  const compatRes = await fetch(`${baseUrl}/api/emergency-lights`, {
    method: 'POST',
    headers: { 'X-Upload-Session': elsSessionId },
  });
  assert.equal(compatRes.status, 200);
  const compatOut = unzipSync(new Uint8Array(await compatRes.arrayBuffer()));
  assert.ok(compatOut['elsunit.yft']?.length > 16);
  assert.ok(compatOut['carcols.meta']?.length > 0);
});

test('POST /api/emergency-lights/convert-els preserves local Transformations for skinned parented sirens and skips scaling bones with children', async () => {
  const { deflateRawSync } = await import('node:zlib');
  const { unzipSync, strFromU8 } = await import('fflate');
  const { rageJoaat, inflateRsc7Stream } = await import('../src/utils/rsc7BinaryParser.ts');
  const { simulateRageSirenVertex, readAffineMat34 } = await import('../src/utils/sirenBoneTransform.ts');
  const enc = new TextEncoder();
  const yftBytes = new Uint8Array(8192);
  const yv = new DataView(yftBytes.buffer);
  const ptr = (at: number, target: number) => yv.setUint32(at, 0x50000000 + target, true);

  // FragType root -> DrawableBase at 0x100
  ptr(0x30, 0x100);
  ptr(0x110, 0x200); ptr(0x118, 0xc00);
  yv.setFloat32(0x12c, 3.5, true);
  ptr(0x150, 0x1b0);
  ptr(0x1b0, 0x1c0); yv.setUint16(0x1b8, 1, true); yv.setUint16(0x1ba, 1, true);
  ptr(0x1c0, 0x900);

  // Skeleton at 0xA00 (5 bones at 0xA80..0xC10, InvTrans at 0xC40..0xD80, Trans at 0xD80..0xEC0, names at 0xEC0..0xF10, BonesMap at 0xF20)
  ptr(0x118, 0xa00);
  ptr(0xa10, 0xf20); yv.setUint16(0xa18, 7, true);
  ptr(0xa20, 0xa80); yv.setUint16(0xa5e, 5, true);
  ptr(0xa28, 0xc40); ptr(0xa30, 0xd80);
  const bones = [
    { name: 'chassis', tag: 38221, parent: -1, nameAt: 0xec0, local: [0, 0, 0], world: [0, 0, 0] },
    { name: 'lightbar', tag: 12345, parent: 0, nameAt: 0xed0, local: [0, -1.2, 2.3], world: [0, -1.2, 2.3] },
    { name: 'extra_1', tag: 8874, parent: 1, nameAt: 0xee0, local: [0, 0, 0], world: [0, -1.2, 2.3] },
    { name: 'extra_2', tag: 8875, parent: 0, nameAt: 0xef0, local: [0, 0.2, 2.1], world: [0, 0.2, 2.1] },
    { name: 'misc_b', tag: 22222, parent: 3, nameAt: 0xf00, local: [0, 0.2, 0.1], world: [0, 0.4, 2.2] },
  ];
  bones.forEach((b, idx) => {
    const off = 0xa80 + idx * 0x50;
    yv.setFloat32(off + 0x0c, 1, true);
    yv.setFloat32(off + 0x10, b.local[0], true);
    yv.setFloat32(off + 0x14, b.local[1], true);
    yv.setFloat32(off + 0x18, b.local[2], true);
    yv.setInt16(off + 0x30, -1, true); yv.setInt16(off + 0x32, b.parent, true);
    ptr(off + 0x38, b.nameAt);
    yv.setUint16(off + 0x42, idx, true); yv.setUint16(off + 0x44, b.tag, true);
    yftBytes.set(enc.encode(b.name + '\0'), b.nameAt);

    // InvTrans (+0x28): inverse world bind pose
    const inv = 0xc40 + idx * 64;
    yv.setFloat32(inv + 0, 1, true); yv.setFloat32(inv + 20, 1, true); yv.setFloat32(inv + 40, 1, true);
    yv.setFloat32(inv + 48, -b.world[0], true); yv.setFloat32(inv + 52, -b.world[1], true); yv.setFloat32(inv + 56, -b.world[2], true);
    yv.setFloat32(inv + 60, 1, true);

    // Trans (+0x30): standard GTA V LOCAL bind pose (matches crBoneData.Translation)
    const tr = 0xd80 + idx * 64;
    yv.setFloat32(tr + 0, 1, true); yv.setFloat32(tr + 20, 1, true); yv.setFloat32(tr + 40, 1, true);
    yv.setFloat32(tr + 48, b.local[0], true); yv.setFloat32(tr + 52, b.local[1], true); yv.setFloat32(tr + 56, b.local[2], true);
    yv.setFloat32(tr + 60, 1, true);

    const nodeOff = 0xf60 + idx * 16;
    const bucket = b.tag % 7;
    const prevHead = yv.getUint32(0xf20 + bucket * 8, true);
    yv.setUint32(nodeOff, b.tag, true);
    yv.setUint32(nodeOff + 4, idx, true);
    yv.setUint32(nodeOff + 8, prevHead, true);
    ptr(0xf20 + bucket * 8, nodeOff);
  });

  // ShaderGroup at 0x200: shader 0 = vehicle_lightsemissive
  ptr(0x210, 0x240); yv.setUint16(0x218, 1, true); yv.setUint16(0x21a, 1, true);
  ptr(0x240, 0x300);
  ptr(0x300, 0x340); yv.setUint32(0x308, rageJoaat('vehicle_lightsemissive'), true);
  yftBytes[0x310] = 1; yv.setUint32(0x318, rageJoaat('vehicle_lightsemissive.sps'), true);
  ptr(0x348, 0x400); yv.setUint32(0x350, rageJoaat('DiffuseSampler'), true);
  ptr(0x428, 0x480); yftBytes.set(enc.encode('emerglights\0'), 0x480);

  // Skinned DrawableModel (FVF channels 0=Pos Float3, 1=BlendWeights 4B, 2=BlendIndices 4B, 3=Normal 4B, 6=UV0 8B -> stride 32)
  yv.setUint32(0x800, (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 6), true);
  yv.setUint16(0x804, 32, true);
  yftBytes[0x807] = 5;
  yv.setBigUint64(0x808, 6n | (1n << 4n) | (1n << 8n) | (10n << 12n) | (5n << 24n), true);

  // BoneIds palette at 0x840: [2 (extra_1), 3 (extra_2)] as uint16
  yv.setUint16(0x840, 2, true);
  yv.setUint16(0x842, 3, true);

  ptr(0x900 + 0x08, 0x980); yv.setUint16(0x900 + 0x10, 1, true); yv.setUint16(0x900 + 0x12, 1, true);
  ptr(0x900 + 0x20, 0x990); yv.setUint8(0x900 + 0x2b, 0);
  ptr(0x980, 0x600); yv.setUint16(0x990, 0, true);
  ptr(0x600 + 0x18, 0x700); ptr(0x600 + 0x38, 0x780);
  yv.setUint32(0x600 + 0x58, 6, true); yv.setUint32(0x600 + 0x5c, 2, true);
  yv.setUint16(0x600 + 0x60, 6, true); yv.setUint16(0x600 + 0x70, 32, true);
  ptr(0x600 + 0x68, 0x840); yv.setUint16(0x600 + 0x72, 2, true);
  yv.setUint16(0x700 + 0x08, 32, true); yv.setUint32(0x700 + 0x10, 0x60000000, true);
  yv.setUint32(0x700 + 0x18, 6, true); ptr(0x700 + 0x30, 0x800);
  yv.setUint32(0x780 + 0x08, 6, true); yv.setUint32(0x780 + 0x10, 0x60000200, true);

  // Rear STOP sign (extra_1, palette index 0) at model-space y = -2.65, z = 2.4..2.6
  const stopVerts: Array<[number, number, number]> = [
    [-0.35, -2.65, 2.4],
    [0.35, -2.65, 2.4],
    [0, -2.65, 2.6],
  ];
  const extra2Verts: Array<[number, number, number]> = [
    [-0.2, 0.2, 2.1],
    [0.2, 0.2, 2.1],
    [0, 0.2, 2.3],
  ];
  const allVerts = [...stopVerts, ...extra2Verts];
  for (let v = 0; v < 6; v++) {
    const base = 4096 + v * 32;
    yv.setFloat32(base, allVerts[v][0], true);
    yv.setFloat32(base + 4, allVerts[v][1], true);
    yv.setFloat32(base + 8, allVerts[v][2], true);
    yftBytes[base + 12] = 255; // blendWeight lane 0
    yftBytes[base + 16] = v < 3 ? 0 : 1; // palette index (0=extra_1, 1=extra_2)
    yftBytes[base + 22] = 127; // normal +Z
    yv.setUint16(4096 + 0x200 + v * 2, v, true);
  }

  const yftComp = deflateRawSync(yftBytes);
  const yftArchive = new Uint8Array(16 + yftComp.length);
  const yh = new DataView(yftArchive.buffer);
  yh.setUint32(0, 0x37435352, true); yh.setUint32(4, 162, true); yh.setUint32(8, 0x08000003, true); yh.setUint32(12, 0x08000003, true);
  yftArchive.set(yftComp, 16);

  const res = await fetch(`${baseUrl}/api/emergency-lights/convert-els`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' },
    body: zipSync({
      'crafter.yft': yftArchive,
      'manifest.json': strToU8(JSON.stringify({
        version: 1,
        activeModel: 'crafter.yft',
        files: ['crafter.yft'],
        sirenSettingId: 2025,
        bpm: 600,
        scaleFactor: 100,
        mappings: [
          { sourceBone: 'extra_1', targetSiren: 1, color: '#FF0000', sequencer: 0x00aa00aa, intensity: 3.5 },
          { sourceBone: 'extra_2', targetSiren: 2, color: '#0000FF', sequencer: 0xaa00aa00, intensity: 3.5 },
        ],
      })),
    }) as Uint8Array<ArrayBuffer>,
  });
  assert.equal(res.status, 200);
  const outZip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const report = JSON.parse(strFromU8(outZip['els-conversion-report.json']));
  const s1Report = report.convertedSirens.find((b: { targetBone: string }) => b.targetBone === 'siren1');
  const s2Report = report.convertedSirens.find((b: { targetBone: string }) => b.targetBone === 'siren2');
  assert.equal(s1Report.scaled, true);
  assert.equal(s2Report.scaled, false);
  assert.match(s2Report.scaleSkipReason || '', /child bones/i);

  const patched = await inflateRsc7Stream(outZip['crafter.yft'], 8192, 16 * 1024 * 1024);
  assert.ok(patched);
  const pv = new DataView(patched.buffer, patched.byteOffset, patched.byteLength);

  // Verify BOTH crBoneData.Translation AND Transformations[siren1] store PARENT-LOCAL [0, -1.45, 0.20] (NEVER double-added world!)
  const bone2Off = 0xa80 + 2 * 0x50;
  const crLocal: [number, number, number] = [
    pv.getFloat32(bone2Off + 0x10, true),
    pv.getFloat32(bone2Off + 0x14, true),
    pv.getFloat32(bone2Off + 0x18, true),
  ];
  const trLocal: [number, number, number] = [
    pv.getFloat32(0xd80 + 2 * 64 + 48, true),
    pv.getFloat32(0xd80 + 2 * 64 + 52, true),
    pv.getFloat32(0xd80 + 2 * 64 + 56, true),
  ];
  assert.ok(Math.hypot(crLocal[0] - 0, crLocal[1] - (-1.45), crLocal[2] - 0.2) < 1e-4, `Wrong crBoneData local: ${crLocal}`);
  assert.ok(Math.hypot(trLocal[0] - 0, trLocal[1] - (-1.45), trLocal[2] - 0.2) < 1e-4, `Wrong Transformations local: ${trLocal}`);

  // Simulate GTA V skinned shader at sirenScale=100 (ON) and verify STOP sign sits in exact authored roof spot!
  const invBind = readAffineMat34(pv, 0xc40 + 2 * 64)!;
  const parentWorld = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1] as [number, number, number, number, number, number, number, number, number], t: [0, -1.2, 2.3] as [number, number, number] };
  for (let v = 0; v < 3; v++) {
    const pvPos: [number, number, number] = [
      pv.getFloat32(4096 + v * 32, true),
      pv.getFloat32(4096 + v * 32 + 4, true),
      pv.getFloat32(4096 + v * 32 + 8, true),
    ];
    const onPos = simulateRageSirenVertex({
      patchedVertex: pvPos,
      isSkinned: true,
      parentWorld,
      boneLocalRotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      boneLocalTranslation: trLocal,
      patchedInvWorldBind: invBind,
      sirenScale: 100,
    });
    assert.ok(
      Math.hypot(onPos[0] - stopVerts[v][0], onPos[1] - stopVerts[v][1], onPos[2] - stopVerts[v][2]) < 1e-4,
      `Skinned parented siren1 ON drifted: ${onPos} vs ${stopVerts[v]}`
    );
  }
});

test('Cloud Run startup binds to 0.0.0.0 by default and serves built dist without Vite middleware', async () => {
  const probe = createServer();
  probe.listen(0, '0.0.0.0');
  await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>((resolve, reject) => probe.close((err) => err ? reject(err) : resolve()));

  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port), K_SERVICE: 'skytool-cloudrun-test', STUDIO_CREDITS_ENABLED: 'false' };
  delete env.HOST;
  delete env.NODE_ENV;

  let logs = '';
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout!.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr!.on('data', (chunk) => { logs += chunk.toString(); });

  try {
    let healthy = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (child.exitCode !== null) throw new Error(`Cloud Run test server exited: ${logs}`);
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(500) });
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch {
        // wait until listening
      }
      await delay(100);
    }
    assert.equal(healthy, true, `Server did not become healthy. Logs: ${logs}`);
    assert.match(logs, new RegExp(`http://0\\.0\\.0\\.0:${port}`));

    const rootRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.match(html, /<title>Skytool/i);
    assert.doesNotMatch(html, /@vite\/client/);
  } finally {
    child.kill();
    await once(child, 'exit').catch(() => {});
  }
});

test('Photo wrap validates the native archive and reports missing provider configuration', async () => {
  const url = `${baseUrl}/api/livery-studio/photo-wrap`;
  const archive = (files:Record<string,Uint8Array>) => fetch(url,{
    method:'POST',headers:{'Content-Type':'application/zip'},body:zipSync(files) as Uint8Array<ArrayBuffer>,
  });
  assert.equal((await archive({})).status,422);
  const canvas=createCanvas(400,280);
  const body={
    'manifest.json':strToU8(JSON.stringify({model:'car.yft'})),
    'car.yft':strToU8('YFT stub'),
    'car.ytd':strToU8('YTD stub'),
    'reference-1.jpeg':canvas.toBuffer('image/jpeg',82),
  };
  const invalid=await archive({...body,'reference-1.jpeg':strToU8('not an image')});
  assert.equal(invalid.status,422);
  assert.match((await invalid.json()).error,/reference photos/i);
  const noProvider=await archive(body);
  assert.equal(noProvider.status,503);
  assert.match((await noProvider.json()).error,/server Gemini API key/i);
});

test('Livery Studio V1 API validates inputs, identifies vehicles from 3 views, and constrains 3 concepts to verified panels', async () => {
  const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  const badIdentify = await post('/api/livery-studio/identify', {
    frontImage: 'not-a-data-url',
    sideImage: samplePng,
    rearImage: samplePng,
  });
  assert.equal(badIdentify.status, 400);
  const fakeImage = await post('/api/livery-studio/identify', {
    frontImage: 'data:image/png;base64,SGVsbG8=',
    sideImage: samplePng,
    rearImage: samplePng,
  });
  assert.equal(fakeImage.status, 400);

  const okIdentify = await post('/api/livery-studio/identify', {
    frontImage: samplePng,
    sideImage: samplePng,
    rearImage: samplePng,
    vehicleFilename: 'kodiaqpz_hi.yft',
    partNames: ['bodyshell', 'door_dside_f', 'bonnet'],
  });
  assert.equal(okIdentify.status, 200);
  const identified = await okIdentify.json();
  assert.equal(identified.identity.make, 'Škoda');
  assert.equal(identified.identity.model, 'Kodiaq');
  assert.equal(identified.identity.bodyType, 'suv');
  assert.equal(identified.source, 'heuristic');

  const badConcepts = await post('/api/livery-studio/concepts', {
    prompt: '   ',
    vehicle: { make: 'Škoda', model: 'Kodiaq', bodyType: 'suv' },
    availablePanels: ['hood'],
    textEligiblePanels: ['hood'],
  });
  assert.equal(badConcepts.status, 400);

  const emptyPanels = await post('/api/livery-studio/concepts', {
    prompt: 'Police patrol livery',
    vehicle: { make: 'Škoda', model: 'Kodiaq', bodyType: 'suv' },
    availablePanels: [],
    textEligiblePanels: [],
  });
  assert.equal(emptyPanels.status, 400);

  const reference = createCanvas(32, 32);
  const referenceContext = reference.getContext('2d');
  referenceContext.fillStyle = '#2060C0';
  referenceContext.fillRect(0, 0, 32, 32);
  const photosWithoutGemini = await post('/api/livery-studio/concepts', {
    referenceImages: [reference.toDataURL('image/png')],
    availablePanels: ['hood'],
    textEligiblePanels: ['hood'],
  });
  assert.equal(photosWithoutGemini.status, 200);
  const localPalette = await photosWithoutGemini.json();
  assert.equal(localPalette.source, 'photo_palette');
  assert.equal(localPalette.concepts[0].accentColor, '#2060C0');
  assert.deepEqual(localPalette.concepts[0].texts, []);

  const okConcepts = await post('/api/livery-studio/concepts', {
    prompt: 'Modern Slovak police silver livery with blue and yellow diagonal stripes and POLÍCIA lettering',
    vehicle: { make: 'Škoda', model: 'Kodiaq', bodyType: 'suv' },
    availablePanels: ['hood'],
    textEligiblePanels: ['hood'],
    rejectedPanels: [{ panel: 'left_side', reason: 'Shared UV shell with right_side' }],
    vehicleFilename: 'kodiaqpz_hi.yft',
  });
  assert.equal(okConcepts.status, 200);
  const conceptPayload = await okConcepts.json();
  assert.equal(conceptPayload.source, 'deterministic_v1');
  assert.equal(Array.isArray(conceptPayload.concepts), true);
  assert.equal(conceptPayload.concepts.length, 3);
  for (const concept of conceptPayload.concepts) {
    assert.equal(typeof concept.title, 'string');
    assert.match(concept.baseColor, /^#[0-9A-F]{6}$/);
    for (const stripe of concept.stripes) {
      for (const panel of stripe.panels) {
        assert.equal(panel, 'hood', `Unexpected unverified stripe panel: ${panel}`);
      }
    }
    for (const text of concept.texts) {
      assert.equal(text.panel, 'hood', `Unexpected unverified text panel: ${text.panel}`);
    }
  }
});



test('Livery Studio sends three distinct views to Gemini and recovers from malformed output and provider failure', async () => {
  const canvas = createCanvas(8, 8);
  const ctx = canvas.getContext('2d');
  const capture = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  };
  const views = { frontImage: capture('#aa0000'), sideImage: capture('#00aa00'), rearImage: capture('#0000aa'), vehicleFilename: 'rav4pz.yft' };
  const calls: GenerateContentParameters[] = [];
  const photoCalls: Array<{ model: string; input: Array<{ type: string; data?: string }>; store: boolean; generation_config: { thinking_level: string } }> = [];
  let neonUnavailable = false;
  let hydrogenUnavailable = false;
  let reply: unknown = { make: 'Toyota', model: 'RAV4', bodyType: 'crossover', confidence: 'high', notes: 'Recognized the grille.' };
  const ai = {
    models: { generateContent: async (request: GenerateContentParameters) => {
      calls.push(request);
      if (reply instanceof Error) throw reply;
      return { text: JSON.stringify(reply) };
    } },
    interactions: { create: async (request: typeof photoCalls[number]) => {
      photoCalls.push(request);
      if (neonUnavailable && request.model === 'gemini-4-neon') throw Object.assign(new Error('Neon unavailable'), { statusCode: 429 });
      if (hydrogenUnavailable && request.model === 'gemini-4-hydrogen') throw Object.assign(new Error('Hydrogen unavailable'), { statusCode: 429 });
      if (reply instanceof Error) throw reply;
      return { output_text: JSON.stringify(reply) };
    } },
  } as unknown as GoogleGenAI;

  const identified = await identifyVehicleFromCaptures(ai, views);
  assert.equal(identified.source, 'gemini_vision');
  assert.equal(calls[0].model, 'gemini-4-hydrogen');
  assert.ok(calls[0].config?.abortSignal instanceof AbortSignal);

  assert.equal(identified.identity.bodyType, 'suv');
  const content = calls[0].contents as { parts: Array<{ inlineData?: { data: string } }> };
  assert.deepEqual(content.parts.flatMap((part) => part.inlineData?.data ?? []),
    [views.frontImage, views.sideImage, views.rearImage].map((image) => image.split(',')[1]));

  reply = null;
  assert.equal((await identifyVehicleFromCaptures(ai, views)).source, 'heuristic');
  const unknown = await identifyVehicleFromCaptures(null, { ...views, vehicleFilename: 'police_custom.yft' });
  assert.equal(unknown.identity.bodyType, 'unknown');
  assert.equal(unknown.identity.confidence, 'low');

  const request = {
    prompt: 'Racing livery in #113355 and #FFE100 with "Apex 8"',
    vehicle: identified.identity,
    availablePanels: ['roof' as const],
    textEligiblePanels: ['roof' as const],
  };
  reply = { concepts: [0, 1, 2].map((index) => ({
    id: 'duplicate', title: `AI design ${index}`, stripes: [
      { id: 'allowed', panels: ['roof', 'left_side'], pattern: 'double' },
      { id: 'rejected', panels: ['hood'], pattern: 'solid' },
    ], texts: [{ text: 'Wrong panel', panel: 'left_side' }],
  })) };
  const cloud = await generateLiveryStudioConcepts(ai, request);
  assert.equal(cloud.source, 'gemini');
  assert.equal(calls.at(-1)?.model, 'gemini-4-hydrogen');

  assert.equal(new Set(cloud.concepts.map(({ id }) => id)).size, 3);
  assert.ok(cloud.concepts.every((concept) => concept.texts.length === 0 && concept.stripes.length === 1 && concept.stripes[0].panels.join(',') === 'roof'));

  const photoRequest = {
    ...request, prompt: '', referenceImages: [views.sideImage, views.frontImage], hasEmblem: true,
  };
  reply = { concepts: [{
    title: 'Reconstructed reference',
    stripes: [{ panels: ['roof', 'left_side'], pattern: 'solid', thicknessNorm: 0.02, endHeightNorm: 0.4 }],
    texts: [
      { panel: 'roof', text: 'Emblem', artwork: 'emblem', sizeNorm: 0.04 },
      { panel: 'left_side', text: 'Wrong panel' },
    ],
  }] };
  const reconstruction = await generateLiveryStudioConcepts(ai, photoRequest);
  assert.equal(reconstruction.model, 'gemini-4-neon');
  assert.equal(reconstruction.thinkingLevel, 'high');
  assert.equal(reconstruction.concepts.length, 1);
  assert.equal(reconstruction.concepts[0].texts[0].artwork, 'emblem');
  assert.equal(reconstruction.concepts[0].texts[0].sizeNorm, 0.04);
  assert.equal(reconstruction.concepts[0].texts.length, 1);
  assert.equal(reconstruction.concepts[0].stripes[0].thicknessNorm, 0.02);
  assert.equal(reconstruction.concepts[0].stripes[0].endHeightNorm, 0.4);
  assert.deepEqual(reconstruction.concepts[0].stripes[0].panels, ['roof']);
  assert.equal(photoCalls[0].model, 'gemini-4-neon');
  assert.equal(photoCalls[0].generation_config.thinking_level, 'high');
  assert.equal(photoCalls[0].store, false);
  assert.deepEqual(photoCalls[0].input.flatMap((part) => part.data ?? []),
    photoRequest.referenceImages.map((photo) => photo.split(',')[1]));

  neonUnavailable = true;
  const alternative = await generateLiveryStudioConcepts(ai, photoRequest);
  assert.equal(alternative.model, 'gemini-4-hydrogen');
  assert.equal(alternative.thinkingLevel, 'xhigh');
  assert.equal(photoCalls.at(-1)?.generation_config.thinking_level, 'xhigh');
  hydrogenUnavailable = true;
  const flash = await generateLiveryStudioConcepts(ai, photoRequest);
  assert.equal(flash.model, 'gemini-3.5-flash-lite');
  assert.equal(flash.thinkingLevel, 'high');
  neonUnavailable = false;
  hydrogenUnavailable = false;
  let candidates = 0;
  const verified = await requestLiveryPhotoAnalysis(ai, 'Test', [], {}, undefined, () => ++candidates === 2);
  assert.equal(verified.model, 'gemini-4-hydrogen');
  assert.equal(candidates, 2);
  const controller = new AbortController();
  const beforeCancel = photoCalls.length;
  await assert.rejects(() => requestLiveryPhotoAnalysis(ai, 'Test', [], {}, controller.signal, () => {
    controller.abort();
    return false;
  }), { name: 'AbortError' });
  assert.equal(photoCalls.length, beforeCancel + 1);
  neonUnavailable = true;
  hydrogenUnavailable = true;
  reply = Object.assign(new Error('All providers at quota'), { statusCode: 429 });
  const palette = await generateLiveryStudioConcepts(ai, photoRequest);
  assert.equal(palette.source, 'photo_palette');
  assert.equal(palette.concepts.length, 1);
  assert.deepEqual(palette.concepts[0].texts, []);
  assert.ok(palette.concepts[0].stripes.every(stripe => stripe.panels.join(',') === 'roof'));
  assert.ok(['#A00000', '#00A000'].includes(palette.concepts[0].accentColor));
  neonUnavailable = false;
  hydrogenUnavailable = false;

  assert.deepEqual(await generateLiveryStudioConcepts(null, photoRequest), palette);
  await assert.rejects(() => generateLiveryStudioConcepts(ai, { ...photoRequest, referenceImages: ['https://example.com/photo.png'] }), /base64 PNG/);
  await assert.rejects(() => generateLiveryStudioConcepts(ai, { ...photoRequest, referenceImages: Array(7).fill(views.frontImage) }), /up to 6/);
  reply = new Error('Provider unavailable');
  await assert.rejects(() => generateLiveryStudioConcepts(ai, photoRequest), /could not generate a usable livery/);
  const fallback = await generateLiveryStudioConcepts(ai, request);
  assert.equal(fallback.source, 'deterministic_v1');
  assert.equal(fallback.concepts.length, 3);
  assert.ok(fallback.concepts.every((concept) => concept.baseColor === '#113355' &&
    concept.stripes.some((stripe) => stripe.panels.includes('roof')) &&
    concept.texts.some((text) => text.text === 'Apex 8' && text.panel === 'roof')));

  const named = await generateLiveryStudioConcepts(null, {
    ...request, prompt: 'Strieborný polep, modré a žlté pruhy a nápis "ZÁCHRANA"',
    availablePanels: ['left_side', 'right_side'], textEligiblePanels: ['left_side', 'right_side'],
  });
  assert.equal(named.concepts[0].baseColor, '#D6D9DE');
  assert.equal(named.concepts[0].stripes[0].color, '#0052CC');
  assert.equal(named.concepts[0].stripes[0].secondaryColor, '#FFD21F');
  assert.deepEqual(named.concepts[0].texts.map((text) => text.text), ['ZÁCHRANA', 'ZÁCHRANA']);

});
