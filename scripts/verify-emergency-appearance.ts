import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { emergencyLightsRequest } from '../server/emergencyLights.ts';
import { runNativeAssetTool } from '../server/nativeAssetTool.ts';
import { computeRsc7SegmentSize, inflateRsc7Stream } from '../src/utils/rsc7BinaryParser.ts';
import { colorFamily, colorRgb, decodeEmergencyTexture, type EmergencyInspection } from '../src/utils/emergencyLights.ts';

const root = path.resolve(process.argv[2] || '');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-appearance');
const matchShade = process.env.MATCH_EMERGENCY_SHADE === '1';
await mkdir(destination, { recursive: true });
const files: Record<string, Uint8Array> = {};
for (const dir of ['', 'stream']) for (const name of await readdir(path.join(root, dir))) {
  if (/\.(yft|ytd|meta)$/i.test(name)) files[name] = new Uint8Array(await readFile(path.join(root, dir, name)));
}
const activeModel = Object.keys(files).find(n => /\.yft$/i.test(n) && !/_hi\.yft$/i.test(n))!;
const request = (action: string, edits: Array<{ id: string; color: string }> = [], assetFingerprint?: string) => zipSync({ ...files,
  'manifest.json': strToU8(JSON.stringify({ version: 1, action, activeModel, files: Object.keys(files), edits, assetFingerprint, acknowledgeShared: true, matchShade })) }, { level: 0 });
const scan = await emergencyLightsRequest(request('inspect'));
assert.ok('inspection' in scan);
const inspection = scan.inspection as EmergencyInspection;
const selected = inspection.lights.filter(l => l.editable && colorFamily(...colorRgb(l.sourceColor || l.color)) === 'Red');
assert.ok(selected.some(l => l.effect === 'appearance'), 'No genuine red appearance writer was available.');
const expectedTexture = process.argv[3];
if (expectedTexture) assert.ok(selected.some(l => l.texture === expectedTexture), 'The reported visible lens texture was not editable.');
const edits = selected.map(l => ({ id: l.id, color: '#0000FF' }));
const result = await emergencyLightsRequest(request('export', edits, inspection.assetFingerprint));
assert.ok('bytes' in result); const output = unzipSync(result.bytes);
const report = JSON.parse(strFromU8(output['emergency-lights-report.json']));
for (const [name, bytes] of Object.entries(files)) if (/\.yft$/i.test(name)) assert.deepEqual(output[name], bytes, 'Texture edits altered native model geometry.');
for (const [name, bytes] of Object.entries(files)) if (/\.meta$/i.test(name) && !selected.some(l => l.kind === 'siren')) assert.deepEqual(output[name], bytes, 'Shade matching changed authored flash/intensity metadata.');
assert.equal(report.colorMode, matchShade ? 'match_shade_and_brightness' : 'preserve_source_shading');
const inventories = Object.keys(files).filter(n => /\.ytd$/i.test(n));
for (const name of inventories) await writeFile(path.join(destination, name), files[name]);
await writeFile(path.join(destination, 'job.json'), JSON.stringify({ models: [], dictionaries: [], inventories: inventories.map(n => path.join(destination, n)) }));
await runNativeAssetTool(path.join(destination, 'job.json'), path.join(destination, 'native-original.json'));
const native = JSON.parse(await readFile(path.join(destination, 'native-original.json'), 'utf8'));
const evidence = [];
for (const dictionary of native.inventories) {
  const original = files[dictionary.file], changed = output[dictionary.file];
  const header = new DataView(original.buffer, original.byteOffset, original.byteLength);
  const system = computeRsc7SegmentSize(header.getUint32(8, true)), size = system + computeRsc7SegmentSize(header.getUint32(12, true));
  const before = await inflateRsc7Stream(original, size, 512 * 1024 * 1024), after = await inflateRsc7Stream(changed, size, 512 * 1024 * 1024);
  assert.ok(before && after);
  for (const entry of dictionary.textures) {
    const at = (entry.address & 0x0fffffff) + (entry.address >>> 28 === 6 ? system : 0);
    const a: Uint8Array = before.subarray(at, at + entry.length), b: Uint8Array = after.subarray(at, at + entry.length);
    if (!selected.some(l => l.texture === entry.name.toLowerCase() && l.file === dictionary.file)) { assert.deepEqual(b, a, `Unrelated texture changed: ${entry.name}`); continue; }
    assert.notDeepEqual(a, b, `No real pixel changes: ${entry.name}`);
    if (entry.format === 'D3DFMT_A8R8G8B8') {
      for (let i = 0; i < a.length; i += 4) {
        assert.equal(b[i + 3], a[i + 3]);
        const family = colorFamily(a[i + 2], a[i + 1], a[i]);
        if (family !== 'Red' && (!matchShade || family !== 'Blue')) assert.deepEqual(b.subarray(i, i + 4), a.subarray(i, i + 4));
      }
    } else {
      for (let i = 0; i + 16 <= a.length; i += 16) {
        assert.deepEqual(b.subarray(i, i + 8), a.subarray(i, i + 8)); assert.deepEqual(b.subarray(i + 12, i + 16), a.subarray(i + 12, i + 16));
        for (const endpoint of [8, 10]) {
          const v = a[i + endpoint] | a[i + endpoint + 1] << 8;
          const family = colorFamily(Math.round((v >> 11) * 255 / 31), Math.round(((v >> 5) & 63) * 255 / 63), Math.round((v & 31) * 255 / 31));
          if (family !== 'Red' && (!matchShade || family !== 'Blue'))
            assert.deepEqual(b.subarray(i + endpoint, i + endpoint + 2), a.subarray(i + endpoint, i + endpoint + 2));
        }
      }
    }
    const count = (bytes: Uint8Array) => {
      const pixels = decodeEmergencyTexture(bytes, entry.format, entry.width, entry.height); let red = 0, blue = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 16) {
        const family = colorFamily(pixels[i], pixels[i + 1], pixels[i + 2]); if (family === 'Red') red++; if (family === 'Blue') blue++;
      }
      return { red, blue };
    };
    const counts = { texture: entry.name, before: count(a), after: count(b) };
    assert.ok(counts.after.red <= counts.before.red * .1, `Red appearance remained: ${JSON.stringify(counts)}`);
    if (entry.name.toLowerCase() === expectedTexture) assert.equal(counts.after.red, 0, 'The reported lens texture still has red pixels.');
    if (matchShade && entry.name.toLowerCase() === expectedTexture) {
      const light = selected.find(l => l.texture === expectedTexture)!;
      const originalPixels = decodeEmergencyTexture(a, entry.format, entry.width, entry.height), actualPixels = decodeEmergencyTexture(b, entry.format, entry.width, entry.height);
      const sample = (color: string) => {
        const rgb = colorRgb(color);
        for (let i = 0; i < originalPixels.length; i += 4) if (originalPixels[i + 3] > 128 && rgb.every((v, c) => originalPixels[i + c] === v)) return [...actualPixels.subarray(i, i + 3)];
        throw new Error(`Missing original reference region: ${color}`);
      };
      assert.deepEqual(sample(light.shadeReferences!.Red.color), sample(light.shadeReferences!.Blue.color), 'Opposite colored regions still differ in exact RGB/brightness.');
      assert.deepEqual(sample(light.shadeReferences!.Blue.color), colorRgb(light.shadeReferences!.Blue.color));
    }
    evidence.push(counts);
  }
}
await writeFile(path.join(destination, 'emergency_lights_vehicle.zip'), result.bytes);
await writeFile(path.join(destination, 'validation.json'), JSON.stringify({ completed: true, root, selected: selected.map(l => ({ id: l.id, texture: l.texture, effect: l.effect })), evidence, report }, null, 2));
console.log(JSON.stringify({ completed: true, destination, evidence }));
