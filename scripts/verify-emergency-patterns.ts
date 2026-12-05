import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate';
import { emergencyLightsRequest } from '../server/emergencyLights.ts';
import { inspectEmergencyMeta } from '../src/utils/emergencyMeta.ts';
import { effectiveEmergencyPlayback, readEmergencyConfiguration, type EmergencyControls, type EmergencySavedConfiguration } from '../src/utils/emergencyConfiguration.ts';

const inputs = process.argv.slice(2);
assert.ok(inputs.some(file => /\.yft$/i.test(file)) && inputs.filter(file => /\.meta$/i.test(file)).length >= 2, 'Supply original YFT[/hi], YTD, carcols and carvariations META.');
const files = Object.fromEntries(await Promise.all(inputs.map(async file => [path.basename(file), new Uint8Array(await readFile(file))])));
const activeModel = Object.keys(files).find(name => /\.yft$/i.test(name) && !/_hi\.yft$/i.test(name))!;
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-pattern-verification', activeModel.replace(/\.yft$/i, ''));
await mkdir(destination, { recursive: true });
const request = (manifest: object) => emergencyLightsRequest(zipSync({ ...files, 'manifest.json': strToU8(JSON.stringify({ version: 1, files: Object.keys(files), activeModel, ...manifest })) }, { level: 0 }));
const result = await request({ action: 'inspect' }); assert.ok('inspection' in result);
const inspection = result.inspection;
const configurable = inspection.lights.filter(light => light.configuration?.editable);
assert.ok(configurable.length >= 2, 'Real original META must expose at least two supported sirens.');
const first = configurable[0], second = configurable[1];
const controls: EmergencyControls = { edits: [{ id: first.id, sequencer: 0x00050005, phase: 31, intensity: 2.2 }, { id: second.id, enabled: false }], bpm: 600 };
const saved: EmergencySavedConfiguration = { kind: 'skytool-emergency-lights', version: 1, assetFingerprint: inspection.assetFingerprint,
  controls, colors: [], matchShade: true, preview: { mode: 'flashing', strength: 2 } };
assert.deepEqual(readEmergencyConfiguration(JSON.stringify(saved), inspection), saved);
const exported = await request({ action: 'export', edits: [], controls, assetFingerprint: inspection.assetFingerprint, acknowledgeShared: true, changedFilesOnly: true });
assert.ok('bytes' in exported); const archive = unzipSync(exported.bytes);
await writeFile(path.join(destination, 'settings-only.zip'), exported.bytes);
const report = JSON.parse(strFromU8(archive['emergency-lights-report.json']));
assert.match(report.checks.metadataControls, /CodeWalker.Core/);
assert.equal(report.checks.FiveM_runtime, 'not_run');
assert.ok(report.assets.filter((asset: any) => /\.(yft|ytd)$/i.test(asset.name)).every((asset: any) => asset.originalSha256 === asset.outputSha256));
assert.deepEqual(Object.keys(archive).filter(name => /\.(yft|ytd)$/i.test(name)), []);
const meta = Object.entries(files).filter(([name]) => /\.meta$/i.test(name)).map(([name, bytes]) => ({ name, text: strFromU8(archive[name] || bytes) }));
const reopened = inspectEmergencyMeta(activeModel, meta);
for (const light of configurable) assert.deepEqual(reopened.lights.find(candidate => candidate.id === light.id)!.playback, effectiveEmergencyPlayback(light, controls));
const combined = await request({ action: 'export', edits: [{ id: first.id, color: '#FF8800' }], controls, assetFingerprint: inspection.assetFingerprint, acknowledgeShared: true, changedFilesOnly: true });
assert.ok('bytes' in combined); await writeFile(path.join(destination, 'combined.zip'), combined.bytes);
await assert.rejects(request({ action: 'export', edits: [], controls: { edits: [{ id: 'unknown', enabled: false }] }, assetFingerprint: inspection.assetFingerprint }), /unsupported/i);
for (const input of inputs) assert.equal(createHash('sha256').update(await readFile(input)).digest('hex'), createHash('sha256').update(files[path.basename(input)]).digest('hex'));
await writeFile(path.join(destination, 'report.json'), JSON.stringify({ model: activeModel, originalFiles: Object.keys(files), configurableSirens: configurable.length,
  settingsOnly: true, combined: true, configurationRoundTrip: true, unknownBindingRejected: true, originalFilesUnchanged: true, nativeAndMetaReader: 'CodeWalker.Core',
  gameRuntime: 'not_run', validation: report }, null, 2));
console.log(`Verified ${configurable.length} real configured sirens, settings-only/combined exports, native preservation and independent META reader: ${destination}`);
