import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate';
import { emergencyLightsRequest } from '../server/emergencyLights.ts';
import { vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import type { EmergencyInspection, EmergencyColorEdit } from '../src/utils/emergencyLights.ts';

const paths = process.argv.slice(2);
if (!paths.some(p => /\.yft$/i.test(p))) throw new Error('Usage: npm run verify:emergency-lights -- vehicle.yft [vehicle_hi.yft] [original.ytd] [carcols.meta] [carvariations.meta]');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-verification'); await mkdir(destination, { recursive: true });
const files = Object.fromEntries(await Promise.all(paths.map(async file => [path.basename(file), new Uint8Array(await readFile(file))] as const)));
const activeModel = Object.keys(files).find(n => /_hi\.yft$/i.test(n)) || Object.keys(files).find(n => /\.yft$/i.test(n))!;
const pack = (action: string, edits: EmergencyColorEdit[] = [], assetFingerprint?: string) => zipSync({ ...files,
  'manifest.json': strToU8(JSON.stringify({ version: 1, action, activeModel, files: Object.keys(files), edits, assetFingerprint, acknowledgeShared: true, matchShade: process.env.MATCH_EMERGENCY_SHADE === '1' })) }, { level: 0 });
const originalScan = await emergencyLightsRequest(pack('inspect'));
assert.ok('inspection' in originalScan);
const sourceInspection = originalScan.inspection as EmergencyInspection;
assert.ok(sourceInspection.lights.length, 'No light mechanism/candidate on the supplied vehicle.');
await writeFile(path.join(destination, 'original-scan.json'), JSON.stringify(sourceInspection, null, 2));

// These are explicitly generated metadata regression fixtures, never claimed as authored vehicle META.
const generatedMeta = !Object.keys(files).some(n => /\.meta$/i.test(n));
if (generatedMeta) {
  const key = vehicleAssetKey(activeModel);
  files['fixture_carvariations.meta'] = strToU8(`<CVehicleModelInfoVariation><variationData><Item><modelName>${key}</modelName><sirenSettings value="901"/></Item></variationData></CVehicleModelInfoVariation>`);
  files['fixture_carcols.meta'] = strToU8(`<CVehicleModelInfoVarGlobal><Sirens><Item><id value="901"/><name>Generated regression fixture only</name><sequencerBpm value="120"/><sirens>${Array.from({ length: 20 }, () => '<Item><color value="0xFFFF0000"/><intensity value="1.0"/><flashiness><sequencer value="2863311530"/></flashiness></Item>').join('')}</sirens></Item></Sirens></CVehicleModelInfoVarGlobal>`);
}
const inspected = await emergencyLightsRequest(pack('inspect'));
assert.ok('inspection' in inspected); const inspection = inspected.inspection as EmergencyInspection;
const texture = inspection.lights.find(l => l.kind === 'texture' && l.editable && l.sourceColor !== '#0000FF');
const native = inspection.lights.find(l => l.kind === 'native' && l.editable);
const siren = inspection.lights.find(l => l.kind === 'siren' && l.editable);
const edits = [texture && { id: texture.id, color: '#0000FF' }, native && { id: native.id, color: '#FF8800' }, siren && { id: siren.id, color: '#00FF00' }].filter((e): e is EmergencyColorEdit => !!e);
assert.ok(edits.length, 'No editable light binding in the supplied files.');
await assert.rejects(emergencyLightsRequest(pack('export', edits, 'stale-fingerprint')), /changed.*rescan/i);
const result = await emergencyLightsRequest(pack('export', edits, inspection.assetFingerprint));
assert.ok('bytes' in result); const output = unzipSync(result.bytes!);
const report = JSON.parse(strFromU8(output['emergency-lights-report.json']));
assert.equal(report.checks.fullResourceAllowlist, 'passed');
assert.equal(report.checks.FiveM_runtime, 'not_run');
for (const asset of report.assets) {
  assert.ok(output[asset.name]);
  if (!report.changes.some((change: { file?: string; type: string }) => change.file === asset.name) && !/\.meta$/i.test(asset.name))
    assert.deepEqual(output[asset.name], files[asset.name]);
}
for (const dictionary of report.dictionaries) for (const entry of dictionary.textures)
  if (entry.status === 'preserved') assert.equal(entry.originalPayloadHash, entry.outputPayloadHash);
const recolored = await emergencyLightsRequest(zipSync({ ...Object.fromEntries(Object.entries(output).filter(([name]) => name !== 'emergency-lights-report.json')),
  'manifest.json': strToU8(JSON.stringify({ version: 1, action: 'inspect', activeModel, files: Object.keys(files) })) }, { level: 0 }));
assert.ok('inspection' in recolored);
if (siren) assert.equal(recolored.inspection!.lights.find(l => l.id === siren.id)?.color, '#00FF00');
if (texture) {
  const after = recolored.inspection!.lights.find(l => l.kind === 'texture' && l.file === texture.file && l.texture === texture.texture)!;
  assert.notEqual(after.preview?.data, texture.preview?.data, 'The original dictionary texture RGB did not change.');
  assert.equal(after.preview?.width, texture.preview?.width); assert.equal(after.preview?.height, texture.preview?.height);
}
await writeFile(path.join(destination, 'emergency_lights_vehicle.zip'), result.bytes!);
await writeFile(path.join(destination, 'validation.json'), JSON.stringify({ completed: true, actualInputs: paths, generatedMetaFixtures: generatedMeta,
  detected: sourceInspection.lights.length, edited: edits, actualYftLightColorCovered: !!native, actualYtdTintCovered: !!texture,
  nativeReport: report, limitation: native ? null : 'Supplied actual models have no native LightAttributes records; YFT RGB field writing is not covered by this actual-vehicle fixture.' }, null, 2));
console.log(JSON.stringify({ completed: true, actualInputs: paths, generatedMetaFixtures: generatedMeta, detected: sourceInspection.lights.length,
  actualYftLightColorCovered: !!native, actualYtdTintCovered: !!texture, output: destination }));
