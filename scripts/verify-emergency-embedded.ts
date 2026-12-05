import assert from 'node:assert/strict';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { emergencyLightsRequest } from '../server/emergencyLights.ts';
import { runNativeAssetTool } from '../server/nativeAssetTool.ts';
import { computeRsc7SegmentSize, inflateRsc7Stream } from '../src/utils/rsc7BinaryParser.ts';
import { colorFamily, colorRgb, emergencyTextureColorCounts } from '../src/utils/emergencyLights.ts';

const root = path.resolve(process.argv[2] || '');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-embedded');
const patchOnly = process.env.EMERGENCY_PATCH_ONLY === '1';
await mkdir(destination, { recursive: true });
const files: Record<string, Uint8Array> = {};
for (const dir of ['', 'stream']) for (const name of await readdir(path.join(root, dir)).catch(error => {
  if (dir === 'stream' && error.code === 'ENOENT') return []; throw error;
})) if (/\.(yft|ytd|meta)$/i.test(name)) files[name] = new Uint8Array(await readFile(path.join(root, dir, name)));
const activeModel = Object.keys(files).find(n => /_hi\.yft$/i.test(n)) || Object.keys(files).find(n => /\.yft$/i.test(n))!;
const request = (action: string, edits: Array<{ id: string; color: string }> = [], assetFingerprint?: string) => zipSync({ ...files,
  'manifest.json': strToU8(JSON.stringify({ version: 1, action, activeModel, files: Object.keys(files), edits, assetFingerprint, acknowledgeShared: true, matchShade: true, changedFilesOnly: patchOnly })) }, { level: 0 });
const scan = await emergencyLightsRequest(request('inspect'));
assert.ok('inspection' in scan);
const selected = scan.inspection.lights.filter(l => l.editable && colorFamily(...colorRgb(l.sourceColor || l.color)) === 'Red');
assert.ok(selected.some(l => l.storage === 'yft'), 'Fixture must contain genuinely red embedded light pixels.');
const result = await emergencyLightsRequest(request('export', selected.map(l => ({ id: l.id, color: '#0000FF' })), scan.inspection.assetFingerprint));
assert.ok('bytes' in result);
const archive = unzipSync(result.bytes), output = patchOnly ? { ...files, ...archive } : archive;
const report = JSON.parse(strFromU8(archive['emergency-lights-report.json']));
if (patchOnly) {
  assert.equal(report.delivery.mode, 'light_update_patch');
  assert.deepEqual(Object.keys(archive).sort(), [...Object.keys(files).filter(n => /\.yft$/i.test(n)), 'APPLY_LIGHT_UPDATE.txt', 'emergency-lights-report.json'].sort());
  assert.deepEqual(report.delivery.includedAssets.slice().sort(), Object.keys(files).filter(n => /\.yft$/i.test(n)).sort());
  assert.ok(report.delivery.preservedAssets.some((n: string) => /\.ytd$/i.test(n)));
}
for (const phase of ['before', 'after']) {
  const dir = path.join(destination, phase); await mkdir(dir, { recursive: true });
  const assets = phase === 'before' ? files : output;
  for (const [name, bytes] of Object.entries(assets)) if (/\.(yft|ytd)$/i.test(name)) await writeFile(path.join(dir, name), bytes);
  const paths = Object.keys(files).map(n => path.join(dir, n));
  await writeFile(path.join(dir, 'job.json'), JSON.stringify({ models: paths.filter(n => /\.yft$/i.test(n)), inventories: paths.filter(n => /\.ytd$/i.test(n)), dictionaries: [] }));
  await runNativeAssetTool(path.join(dir, 'job.json'), path.join(dir, 'native.json'));
}
const before = JSON.parse(await readFile(path.join(destination, 'before/native.json'), 'utf8'));
const after = JSON.parse(await readFile(path.join(destination, 'after/native.json'), 'utf8'));
const evidence = [];
for (const model of before.models) {
  const actual = after.models.find((m: any) => m.file === model.file);
  for (const field of ['skeletonFingerprint', 'vertexBuffers', 'nativeLayout', 'textureReferences', 'emergencyLights']) assert.deepEqual(actual[field], model[field], `${model.file}: changed ${field}`);
  const h = new DataView(files[model.file].buffer, files[model.file].byteOffset, files[model.file].byteLength);
  const system = computeRsc7SegmentSize(h.getUint32(8, true)), size = system + computeRsc7SegmentSize(h.getUint32(12, true));
  const a = await inflateRsc7Stream(files[model.file], size, 128 * 1024 * 1024), b = await inflateRsc7Stream(output[model.file], size, 128 * 1024 * 1024);
  assert.ok(a && b); const approved = new Uint8Array(size);
  for (const entry of model.embeddedTextures) {
    const actualEntry = actual.embeddedTextures.find((t: any) => t.name === entry.name && t.address === entry.address);
    assert.equal(actualEntry.metadata, entry.metadata);
    const edited = selected.some(l => l.file === model.file && l.texture === entry.name.toLowerCase());
    if (!edited) { assert.equal(actualEntry.payloadHash, entry.payloadHash); continue; }
    assert.notEqual(actualEntry.payloadHash, entry.payloadHash);
    assert.ok(['D3DFMT_DXT3', 'D3DFMT_DXT5'].includes(entry.format), 'This independent block audit expects BC2/BC3.');
    const at = (entry.address & 0xfffffff) + (entry.address >>> 28 === 6 ? system : 0);
    // Independently permit only source red/blue RGB565 endpoints. Alpha, index bits and all geometry stay original.
    let cursor = 0, levelLength = entry.width * entry.height;
    for (let level = 0; level < entry.levels; level++) {
      for (let block = 0; block + 16 <= Math.floor(levelLength); block += 16) for (const lane of [8, 10]) {
        const address = at + cursor + block + lane, value = a[address] | a[address + 1] << 8;
        const family = colorFamily(Math.round((value >> 11) * 255 / 31), Math.round(((value >> 5) & 63) * 255 / 63), Math.round((value & 31) * 255 / 31));
        if (family === 'Red' || family === 'Blue') approved.fill(1, address, address + 2);
      }
      cursor += Math.floor(levelLength); levelLength /= 4;
    }
    const countsBefore = Object.fromEntries(emergencyTextureColorCounts(a.subarray(at, at + entry.length), entry.format, entry.width, entry.height));
    const countsAfter = Object.fromEntries(emergencyTextureColorCounts(b.subarray(at, at + entry.length), entry.format, entry.width, entry.height));
    assert.ok((countsAfter.Red || 0) < (countsBefore.Red || 0) * .03, `${entry.name}: significant red pixels remain`);
    evidence.push({ file: model.file, texture: entry.name, countsBefore, countsAfter });
  }
  let changes = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { assert.ok(approved[i], `${model.file}: unapproved byte ${i}`); changes++; }
  assert.ok(changes, `${model.file}: embedded RGB never changed`);
}
for (const [name, bytes] of Object.entries(files)) if (!/\.yft$/i.test(name)) assert.deepEqual(output[name], bytes, `${name}: shadowed YTD/authored META changed`);
assert.equal(report.checks.FiveM_runtime, 'not_run');
await writeFile(path.join(destination, 'emergency_lights_vehicle.zip'), result.bytes);
await writeFile(path.join(destination, 'validation.json'), JSON.stringify({ completed: true, root, evidence, report }, null, 2));
console.log(JSON.stringify({ completed: true, destination, evidence }));
