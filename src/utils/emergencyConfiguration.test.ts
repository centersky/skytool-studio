import test from 'node:test';
import assert from 'node:assert/strict';
import { assertEmergencyControlBindings, effectiveEmergencyPlayback, phaseEmergencySequence, readEmergencyConfiguration, validateEmergencyControls, type EmergencySavedConfiguration } from './emergencyConfiguration.ts';
import type { EmergencyLight, EmergencyInspection } from './emergencyLights.ts';

const light: EmergencyLight = { id: 'siren:cols:1:0', label: 'Siren 1', kind: 'siren', file: 'cols', color: '#FF0000', boneNames: ['siren1'], componentIds: [],
  confirmed: true, editable: true, mechanisms: [], affected: [], shared: false, playback: { sequencer: 0x80000001, bpm: 120, multiples: 2, intensity: 2, flash: true }, configuration: { editable: true, group: 4 } };
const inspection: EmergencyInspection = { lights: [light], assetFingerprint: 'original-hash', warnings: [], missingFiles: [] };

test('control validation rejects unknown keys, duplicates, unbounded numbers and invalid shapes', () => {
  validateEmergencyControls({ edits: [{ id: light.id, enabled: false, phase: 31, sequencer: 0xffffffff, intensity: 0 }], bpm: 1200 });
  for (const value of [null, [], {}, { edits: [], bpm: 0 }, { edits: [], bpm: '60' }, { edits: [], custom: true },
    { edits: [{ id: 'a' }] }, { edits: [{ id: '', enabled: false }] }, { edits: [{ id: 'a', phase: 32 }] },
    { edits: [{ id: 'a', sequencer: -1 }] }, { edits: [{ id: 'a', intensity: Infinity }] }, { edits: [{ id: 'a', intensity: 9 }] },
    { edits: [{ id: 'a', intensity: 1, overwrite: true }] }, { edits: [{ id: 'a', enabled: false }, { id: 'a', enabled: true }] }]) assert.throws(() => validateEmergencyControls(value));
});

test('phase wraps unsigned bit31; effective settings preserve originals and disable safely', () => {
  assert.equal(phaseEmergencySequence(0x80000001, 1), 3);
  assert.equal(phaseEmergencySequence(1, 31), 0x80000000);
  const before = structuredClone(light);
  assert.deepEqual(effectiveEmergencyPlayback(light, { edits: [{ id: light.id, sequencer: 1, phase: 31, intensity: 3 }], bpm: 300 }),
    { sequencer: 0x80000000, bpm: 300, multiples: 1, intensity: 3, flash: true });
  assert.equal(effectiveEmergencyPlayback(light, { edits: [{ id: light.id, enabled: false }] })!.intensity, 0);
  assert.deepEqual(light, before);
  assert.throws(() => assertEmergencyControlBindings({ edits: [{ id: 'unknown', enabled: false }] }, [light], true), /unsupported/i);
  assert.throws(() => assertEmergencyControlBindings({ edits: [], bpm: 300 }, [{ ...light, configuration: { editable: false } }], true), /complete supported/i);
  assert.throws(() => assertEmergencyControlBindings({ edits: [], bpm: 300 }, [{ ...light, shared: true }], false), /shared/i);
});

test('saved configuration round trip binds to exact assets and rejects malformed data atomically', () => {
  const saved: EmergencySavedConfiguration = { kind: 'skytool-emergency-lights', version: 1, assetFingerprint: 'original-hash', colors: [{ id: light.id, color: '#0000FF' }],
    controls: { edits: [{ id: light.id, phase: 31, enabled: false }], bpm: 300 }, matchShade: true, preview: { mode: 'steady', strength: 2 } };
  assert.deepEqual(readEmergencyConfiguration(JSON.stringify(saved), inspection), saved);
  for (const value of [{ ...saved, version: 2 }, { ...saved, assetFingerprint: 'other' }, { ...saved, acknowledgeShared: true },
    { ...saved, colors: [{ id: 'missing', color: '#0000FF' }] }, { ...saved, controls: { edits: [{ id: light.id, phase: 32 }] } },
    { ...saved, preview: { mode: 'flashing', strength: 99 } }]) assert.throws(() => readEmergencyConfiguration(JSON.stringify(value), inspection));
  assert.throws(() => readEmergencyConfiguration(' '.repeat(256 * 1024 + 1), inspection), /256 KiB/);
  assert.equal(inspection.lights[0], light);
});
