import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tintEmergencyTexture, decodeEmergencyTexture, validateLightEdits, isEmergencyBone, isEmergencyEmissiveShader } from './emergencyLights.ts';
import { readHttpErrorMessage } from './chunkedUploadClient.ts';
import { assertEmergencyRanges, emergencyLightsRequest } from '../../server/emergencyLights.ts';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

test('emergency tint preserves brightness and alpha without mutating source pixels', () => {
  const pixels = new Uint8Array([0, 10, 240, 91, 32, 64, 0, 0]);
  const before = pixels.slice();
  assert.deepEqual([...tintEmergencyTexture(pixels, 'D3DFMT_A8R8G8B8', '#0000FF').bytes], [240, 0, 0, 91, 64, 0, 0, 0]);
  assert.deepEqual(pixels, before);
  assert.throws(() => tintEmergencyTexture(pixels, 'D3DFMT_A8R8G8B8', 'blue'), /color/i);
});

test('ordinary extras, headlamps and guessed preview shaders are not emergency evidence', () => {
  assert.equal(isEmergencyBone('siren12'), true);
  assert.equal(isEmergencyBone('extra_1'), false);
  assert.equal(isEmergencyBone('headlight_l'), false);
  assert.equal(isEmergencyEmissiveShader('vehicle_lightsemissive.sps'), true);
  assert.equal(isEmergencyEmissiveShader('vehicle_dash_emissive.sps'), false);
  assert.equal(isEmergencyEmissiveShader('vehicle_paint3.sps'), false);
});

test('invalid duplicate and unsupported color edits fail before writing', () => {
  assert.throws(() => validateLightEdits([{ id: 'a', color: '#123456' }, { id: 'a', color: '#654321' }]), /duplicate/i);
  assert.throws(() => validateLightEdits([{ id: '../a', color: '#12345' }]), /color|invalid/i);
  assert.throws(() => validateLightEdits({}), /invalid/i);
});

test('native DXT5 tint changes RGB endpoints only and preserves every mip alpha/index byte', () => {
  const source = new Uint8Array(32);
  source.set([255, 0, 0x88, 0xC6, 0xFA, 0x88, 0xC6, 0xFA, 0, 0xF8, 0, 0x78, 0x55, 0x55, 0x55, 0x55]);
  source.set(source.subarray(0, 16), 16);
  const before = source.slice(), output = tintEmergencyTexture(source, 'D3DFMT_DXT5', '#0000FF');
  assertEmergencyRanges(source, output.bytes, output.ranges);
  assert.deepEqual(source, before);
  assert.deepEqual([...output.bytes.subarray(0, 8)], [...source.subarray(0, 8)]);
  assert.deepEqual([...output.bytes.subarray(12, 16)], [...source.subarray(12, 16)]);
  const original = decodeEmergencyTexture(source, 'D3DFMT_DXT5', 4, 4), tinted = decodeEmergencyTexture(output.bytes, 'D3DFMT_DXT5', 4, 4);
  for (let i = 0; i < tinted.length; i += 4) { assert.equal(tinted[i], 0); assert.equal(tinted[i + 1], 0); assert.equal(tinted[i + 3], original[i + 3]); }
  assert.throws(() => tintEmergencyTexture(source, 'D3DFMT_DXT1', '#0000FF'), /validated/);
});

test('native allowlist rejects changes outside ranges, overlaps and resource-size changes', () => {
  const original = new Uint8Array(30), output = original.slice(); output[15] = 1;
  assert.throws(() => assertEmergencyRanges(original, output, [[0, 3]]), /Unapproved/);
  assert.throws(() => assertEmergencyRanges(original, original, [[1, 4], [3, 2]]), /Overlapping/);
  assert.throws(() => assertEmergencyRanges(original, new Uint8Array(29), []), /size/);
});

test('authored legacy sub-block mip tails remain identical and incompatible mip layouts fail', () => {
  const source = new Uint8Array(85); source.fill(0x71);
  const result = tintEmergencyTexture(source, 'D3DFMT_DXT5', '#FF0000', { width: 8, height: 8, levels: 4 });
  assert.equal(result.preservedTailBytes, 5);
  assert.deepEqual(result.bytes.subarray(80), source.subarray(80));
  assertEmergencyRanges(source, result.bytes, result.ranges);
  assert.throws(() => tintEmergencyTexture(new Uint8Array(180), 'D3DFMT_DXT5', '#FF0000', { width: 12, height: 12, levels: 2 }), /non-block-aligned/);
});

test('emergency API rejects duplicate names, unknown actions and missing base models before writing', async () => {
  const pack = (manifest: unknown, extra: Record<string, Uint8Array> = {}) => zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), ...extra });
  await assert.rejects(emergencyLightsRequest(pack({ version: 1, action: 'rewrite-shader', activeModel: 'a.yft', files: [] })), /Invalid/);
  await assert.rejects(emergencyLightsRequest(pack({ version: 1, action: 'inspect', activeModel: 'a.yft', files: ['a.yft', 'A.yft'] }, { 'a.yft': new Uint8Array(20), 'A.yft': new Uint8Array(20) })), /duplicate/i);
  await assert.rejects(emergencyLightsRequest(pack({ version: 1, action: 'export', activeModel: 'a.yft', files: ['a.yft'], matchShade: 'yes' }, { 'a.yft': new Uint8Array(20) })), /Invalid light shade matching mode/);
  await assert.rejects(emergencyLightsRequest(pack({ version: 1, action: 'export', activeModel: 'a.yft', files: ['a.yft'], changedFilesOnly: 'yes' }, { 'a.yft': new Uint8Array(20) })), /Invalid light update delivery mode/);
});

test('readHttpErrorMessage surfaces JSON, gateway 413/504 HTML and plain text errors without swallowing them', async () => {
  const fallback = 'Fallback error';
  const jsonRes = new Response(JSON.stringify({ error: 'Siren setting #1337 not found.' }), { status: 422, headers: { 'Content-Type': 'application/json' } });
  assert.equal(await readHttpErrorMessage(jsonRes, fallback), 'Siren setting #1337 not found.');

  const html413 = new Response('<html><title>413 Request Entity Too Large</title></html>', { status: 413, headers: { 'Content-Type': 'text/html' } });
  assert.match(await readHttpErrorMessage(html413, fallback), /413|too large/i);

  const html504 = new Response('<html><body>504 Gateway Timeout</body></html>', { status: 504, headers: { 'Content-Type': 'text/html' } });
  assert.match(await readHttpErrorMessage(html504, fallback), /504|timed out/i);

  const textRes = new Response('Upstream quota exceeded', { status: 500, headers: { 'Content-Type': 'text/plain' } });
  assert.match(await readHttpErrorMessage(textRes, fallback), /Upstream quota exceeded/);
});

test('metaOnly emergency export patches BPM and siren controls and completes missing FiveM metas without binary YFT/YTD upload', async () => {
  const carvariations = strToU8('<CVehicleModelInfoVariation><variationData><Item><modelName>sheriff</modelName><sirenSettings value="1337" /></Item></variationData></CVehicleModelInfoVariation>');
  const carcols = strToU8(
    '<CVehicleModelInfoVarGlobal><Sirens><Item><id value="1337" /><timeMultiplier value="1.0" /><sequencerBpm value="300" /><sirens>' +
    '<Item><color value="0xFF0000FF" /><rotate value="false" /><flash value="true" /><intensity value="1.0" /><flashiness><sequencer value="2863311530" /><multiples value="1" /><syncToBpm value="true" /></flashiness></Item>' +
    '<Item><color value="0xFF0000FF" /><rotate value="false" /><flash value="true" /><intensity value="1.0" /><flashiness><sequencer value="2863311530" /><multiples value="1" /><syncToBpm value="true" /></flashiness></Item>' +
    '</sirens></Item></Sirens></CVehicleModelInfoVarGlobal>'
  );
  const payload = zipSync({
    'carcols.meta': carcols,
    'carvariations.meta': carvariations,
    'manifest.json': strToU8(JSON.stringify({
      version: 1,
      action: 'export',
      activeModel: 'sheriff.yft',
      files: ['carcols.meta', 'carvariations.meta'],
      metaOnly: true,
      fivemResourceLayout: true,
      edits: [{ id: 'siren:carcols.meta:1337:0', color: '#FF0000' }],
      controls: {
        bpm: 660,
        edits: [{ id: 'siren:carcols.meta:1337:1', sequencer: 0x0f0f0f0f, phase: 25 }],
      },
    })),
  });
  const res = await emergencyLightsRequest(payload);
  assert.ok('bytes' in res && res.bytes instanceof Uint8Array);
  assert.match(res.filename, /sheriff_meta_patch\.zip$/);
  const out = unzipSync(res.bytes);
  assert.ok(out['carcols.meta']?.length > 0);
  assert.ok(out['carvariations.meta']?.length > 0);
  assert.ok(out['vehicles.meta']?.length > 0);
  assert.ok(out['handling.meta']?.length > 0);
  const outCarcols = strFromU8(out['carcols.meta']);
  assert.match(outCarcols, /sequencerBpm value="660"/);
  assert.match(outCarcols, /0xFFFF0000/);
  assert.match(strFromU8(out['vehicles.meta']), /<modelName>sheriff<\/modelName>/);
  assert.match(strFromU8(out['handling.meta']), /<handlingName>SHERIFF<\/handlingName>/);
});

