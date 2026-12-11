import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMERGENCY_LIGHT_PRESETS,
  EMERGENCY_PATTERNS,
  EMPTY_EMERGENCY_CONTROLS,
  applyEmergencyLightPreset,
  applyEmergencySyncMode,
  assertEmergencyControlBindings,
  clampGlobalAnimationSpeed,
  describeEmergencyPattern,
  doubleSpeedEmergencySequence,
  effectiveEmergencyPlayback,
  mirrorEmergencySequence,
  phaseEmergencySequence,
  readEmergencyConfiguration,
  resolveLightTier,
  synchronizePresetsSpeed,
  validateEmergencyControls,
  type EmergencySavedConfiguration,
} from './emergencyConfiguration.ts';
import type { EmergencyLight, EmergencyInspection } from './emergencyLights.ts';

const light: EmergencyLight = { id: 'siren:cols:1:0', label: 'Siren 1', kind: 'siren', file: 'cols', color: '#FF0000', boneNames: ['siren1'], componentIds: [], sirenIndex: 1, zone: 'Roof', tier: 'upper',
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

test('Steady + Pattern Sequence preset configures roof steady burn and custom sequence on newly converted sirens', () => {
  const fleet: EmergencyLight[] = [
    { ...light, id: 's1', label: 'Siren 1', sirenIndex: 1, boneNames: ['siren1'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's2', label: 'Siren 2', sirenIndex: 2, boneNames: ['siren2'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's7', label: 'Siren 7', sirenIndex: 7, boneNames: ['siren7'], zone: 'Front', tier: 'lower' },
  ];

  // Hybrid steady burn on roof + Triple flash on newly converted siren7
  const hybrid = applyEmergencyLightPreset('steady-custom', fleet, EMPTY_EMERGENCY_CONTROLS, {
    upperSequencer: 0xffffffff,
    lowerSequencer: 0x00150015,
    customTarget: 'converted',
    convertedSirens: [7],
  });
  validateEmergencyControls(hybrid.controls);
  assertEmergencyControlBindings(hybrid.controls, fleet, true);
  assert.equal(hybrid.playbackMode, 'flashing');
  assert.equal(effectiveEmergencyPlayback(fleet[0], hybrid.controls)?.sequencer, 0xffffffff);
  assert.equal(effectiveEmergencyPlayback(fleet[1], hybrid.controls)?.sequencer, 0xffffffff);
  assert.equal(effectiveEmergencyPlayback(fleet[2], hybrid.controls)?.sequencer, 0x00150015);
  assert.equal(describeEmergencyPattern(0xffffffff), 'Steady');
  assert.equal(describeEmergencyPattern(0x00150015), 'Triple flash');

  // All-steady returns 'steady' playbackMode
  const allSteady = applyEmergencyLightPreset('steady-custom', fleet, EMPTY_EMERGENCY_CONTROLS, {
    upperSequencer: 0xffffffff,
    lowerSequencer: 0xffffffff,
    customTarget: 'all',
  });
  assert.equal(allSteady.playbackMode, 'steady');
  for (const s of fleet) {
    assert.equal(effectiveEmergencyPlayback(s, allSteady.controls)?.sequencer, 0xffffffff);
  }

  // Every built-in vehicle preset produces valid, exportable controls
  for (const preset of EMERGENCY_LIGHT_PRESETS) {
    const res = applyEmergencyLightPreset(preset.id, fleet, EMPTY_EMERGENCY_CONTROLS, { convertedSirens: [7] });
    validateEmergencyControls(res.controls);
    assertEmergencyControlBindings(res.controls, fleet, true);
    assert.equal(res.controls.edits.length, 3);
  }
});

test('Complete light sync supports Up = Down, Down -> Up, Up/Down Alternate, Mirror, Wave, Center-Out, Cross-Diagonal, and Invert', () => {
  const fleet: EmergencyLight[] = [
    { ...light, id: 's1', label: 'Siren 1', sirenIndex: 1, boneNames: ['siren1'], zone: 'Roof', tier: 'upper', playback: { sequencer: 0x00050005, bpm: 600, multiples: 1, intensity: 3, flash: true } },
    { ...light, id: 's2', label: 'Siren 2', sirenIndex: 2, boneNames: ['siren2'], zone: 'Roof', tier: 'upper', playback: { sequencer: 0x000f000f, bpm: 600, multiples: 1, intensity: 3, flash: true } },
    { ...light, id: 's3', label: 'Siren 3', sirenIndex: 3, boneNames: ['siren3'], zone: 'Roof', tier: 'upper', playback: { sequencer: 0x000f000f, bpm: 600, multiples: 1, intensity: 3, flash: true } },
    { ...light, id: 's7', label: 'Siren 7', sirenIndex: 7, boneNames: ['siren7'], zone: 'Front', tier: 'lower', playback: { sequencer: 0x0a0a0a0a, bpm: 600, multiples: 1, intensity: 3, flash: true } },
    { ...light, id: 's8', label: 'Siren 8', sirenIndex: 8, boneNames: ['siren8'], zone: 'Front', tier: 'lower', playback: { sequencer: 0x0a0a0a0a, bpm: 600, multiples: 1, intensity: 3, flash: true } },
  ];
  assert.equal(resolveLightTier(fleet[0], fleet), 'upper');
  assert.equal(resolveLightTier(fleet[3], fleet), 'lower');

  // Up = Down copies upper roof sequence onto lower front grille
  const upToDown = applyEmergencySyncMode('copy-upper-to-lower', fleet, EMPTY_EMERGENCY_CONTROLS);
  validateEmergencyControls(upToDown.controls);
  assert.equal(effectiveEmergencyPlayback(fleet[0], upToDown.controls)?.sequencer, 0x00050005);
  assert.equal(effectiveEmergencyPlayback(fleet[3], upToDown.controls)?.sequencer, 0x00050005);

  // Down -> Up copies lower sequence onto upper roof
  const downToUp = applyEmergencySyncMode('copy-lower-to-upper', fleet, EMPTY_EMERGENCY_CONTROLS);
  validateEmergencyControls(downToUp.controls);
  assert.equal(effectiveEmergencyPlayback(fleet[0], downToUp.controls)?.sequencer, 0x0a0a0a0a);
  assert.equal(effectiveEmergencyPlayback(fleet[1], downToUp.controls)?.sequencer, 0x0a0a0a0a);

  // Alternate Up <-> Down offsets lower by +8 steps
  const altUpDown = applyEmergencySyncMode('alternate-upper-lower', fleet, EMPTY_EMERGENCY_CONTROLS);
  validateEmergencyControls(altUpDown.controls);
  assert.equal(altUpDown.controls.edits.find(e => e.id === 's1')?.phase, 0);
  assert.equal(altUpDown.controls.edits.find(e => e.id === 's7')?.phase, 8);

  // Center-out puts middle siren of scope (s3) at phase 0 and outer sirens symmetrically delayed
  const centerOut = applyEmergencySyncMode('center-out', fleet, EMPTY_EMERGENCY_CONTROLS);
  validateEmergencyControls(centerOut.controls);
  assert.equal(centerOut.controls.edits.find(e => e.id === 's3')?.phase, 0);
  assert.equal(
    centerOut.controls.edits.find(e => e.id === 's1')?.phase,
    centerOut.controls.edits.find(e => e.id === 's8')?.phase,
  );
  assert.equal(
    centerOut.controls.edits.find(e => e.id === 's2')?.phase,
    centerOut.controls.edits.find(e => e.id === 's7')?.phase,
  );
  assert.ok((centerOut.controls.edits.find(e => e.id === 's1')?.phase ?? 0) > 0);

  // Cross-diagonal pairs upper-even with lower-odd on phase 0 and opposite diagonal on phase +8
  const crossDiag = applyEmergencySyncMode('cross-diagonal', fleet, EMPTY_EMERGENCY_CONTROLS);
  validateEmergencyControls(crossDiag.controls);
  assert.equal(crossDiag.controls.edits.find(e => e.id === 's1')?.phase, 0);
  assert.equal(crossDiag.controls.edits.find(e => e.id === 's2')?.phase, 8);
  assert.equal(crossDiag.controls.edits.find(e => e.id === 's7')?.phase, 0);
  assert.equal(crossDiag.controls.edits.find(e => e.id === 's8')?.phase, 8);

  // Mirror L <-> R, Wave Sweep, Invert +16 all validate cleanly
  for (const mode of ['together', 'alternate-odd-even', 'mirror-left-right', 'wave-sweep', 'invert-phase', 'center-out', 'cross-diagonal'] as const) {
    const res = applyEmergencySyncMode(mode, fleet, EMPTY_EMERGENCY_CONTROLS);
    validateEmergencyControls(res.controls);
    assertEmergencyControlBindings(res.controls, fleet, true);
  }
});

test('Expanded pattern library, authentic EU/US/EMS presets, and sequence transforms behave deterministically', () => {
  // Pattern library integrity: 25 unique patterns with valid 32-bit unsigned masks
  assert.equal(EMERGENCY_PATTERNS.length, 25);
  const patternIds = new Set(EMERGENCY_PATTERNS.map(p => p.id));
  assert.equal(patternIds.size, EMERGENCY_PATTERNS.length);
  for (const p of EMERGENCY_PATTERNS) {
    assert.ok(p.name.trim().length > 0);
    assert.ok(p.description.trim().length > 0);
    assert.ok(Number.isInteger(p.sequencer) && p.sequencer >= 0 && p.sequencer <= 0xffffffff);
  }

  // Preset library integrity: 15 presets across all 4 categories with valid dual preview masks
  assert.equal(EMERGENCY_LIGHT_PRESETS.length, 15);
  const categories = new Set(EMERGENCY_LIGHT_PRESETS.map(p => p.category));
  assert.deepEqual([...categories].sort(), ['eu', 'pursuit', 'steady', 'sync']);
  for (const preset of EMERGENCY_LIGHT_PRESETS) {
    assert.ok(Number.isInteger(preset.previewUpper) && preset.previewUpper >= 0 && preset.previewUpper <= 0xffffffff);
    assert.ok(Number.isInteger(preset.previewLower) && preset.previewLower >= 0 && preset.previewLower <= 0xffffffff);
  }

  const fleet: EmergencyLight[] = [
    { ...light, id: 's1', label: 'Siren 1', sirenIndex: 1, boneNames: ['siren1'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's2', label: 'Siren 2', sirenIndex: 2, boneNames: ['siren2'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's3', label: 'Siren 3', sirenIndex: 3, boneNames: ['siren3'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's4', label: 'Siren 4', sirenIndex: 4, boneNames: ['siren4'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's7', label: 'Siren 7', sirenIndex: 7, boneNames: ['siren7'], zone: 'Front', tier: 'lower' },
    { ...light, id: 's8', label: 'Siren 8', sirenIndex: 8, boneNames: ['siren8'], zone: 'Front', tier: 'lower' },
  ];

  // EU R65 Synchro locks roof to 0x00330033 and offsets lower grille by +8 steps
  const r65 = applyEmergencyLightPreset('eu-r65-synchro', fleet, EMPTY_EMERGENCY_CONTROLS);
  assert.equal(r65.controls.bpm, 540);
  assert.equal(r65.controls.edits.find(e => e.id === 's1')?.sequencer, 0x00330033);
  assert.equal(r65.controls.edits.find(e => e.id === 's7')?.phase, 8);

  // California Steady + Code 3 keeps first roof siren in solid steady burn while remaining upper run Title 13 and lower run CometFlash
  const cali = applyEmergencyLightPreset('california-steady-code3', fleet, EMPTY_EMERGENCY_CONTROLS);
  assert.equal(effectiveEmergencyPlayback(fleet[0], cali.controls)?.sequencer, 0xffffffff);
  assert.equal(cali.controls.edits.find(e => e.id === 's2')?.sequencer, 0x07070707);
  assert.equal(cali.controls.edits.find(e => e.id === 's7')?.sequencer, 0x01150115);

  // Night Cruise / Scene uses calm tempo and steady/heartbeat sequencers
  const cruise = applyEmergencyLightPreset('night-cruise-markers', fleet, EMPTY_EMERGENCY_CONTROLS);
  assert.equal(cruise.controls.bpm, 300);
  assert.equal(cruise.controls.edits.find(e => e.id === 's1')?.sequencer, 0xffffefff);
  assert.equal(cruise.controls.edits.find(e => e.id === 's7')?.sequencer, 0x80018001);

  // Center-Out Advisor assigns symmetrical center-out phases across the 6-siren fleet (s3=s4 inner, s2=s7 mid, s1=s8 outer)
  const advisor = applyEmergencyLightPreset('center-out-advisor', fleet, EMPTY_EMERGENCY_CONTROLS);
  assert.equal(advisor.controls.edits.find(e => e.id === 's3')?.phase, 0);
  assert.equal(advisor.controls.edits.find(e => e.id === 's4')?.phase, 0);
  assert.equal(advisor.controls.edits.find(e => e.id === 's2')?.phase, advisor.controls.edits.find(e => e.id === 's7')?.phase);
  assert.equal(advisor.controls.edits.find(e => e.id === 's1')?.phase, advisor.controls.edits.find(e => e.id === 's8')?.phase);

  // Pure bit transforms: mirrorEmergencySequence & doubleSpeedEmergencySequence
  assert.equal(mirrorEmergencySequence(0x00000001), 0x80000000);
  assert.equal(mirrorEmergencySequence(0x80000000), 0x00000001);
  assert.equal(mirrorEmergencySequence(mirrorEmergencySequence(0x0115003f)), 0x0115003f);
  assert.equal(doubleSpeedEmergencySequence(0x00000003), 0x00010001);
  assert.equal(doubleSpeedEmergencySequence(0x000f000f), 0x03030303);
  assert.equal(doubleSpeedEmergencySequence(0xffffffff), 0xffffffff);
  assert.equal(doubleSpeedEmergencySequence(0x00000000), 0x00000000);
});

test('Global animation speed synchronizes single and multiple selected light presets simultaneously', () => {
  assert.equal(clampGlobalAnimationSpeed(10), 30);
  assert.equal(clampGlobalAnimationSpeed(2500), 1200);
  assert.equal(clampGlobalAnimationSpeed(719.6), 720);
  assert.equal(clampGlobalAnimationSpeed(Number.NaN), 480);

  const fleet: EmergencyLight[] = [
    { ...light, id: 's1', label: 'Siren 1', sirenIndex: 1, boneNames: ['siren1'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's2', label: 'Siren 2', sirenIndex: 2, boneNames: ['siren2'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's3', label: 'Siren 3', sirenIndex: 3, boneNames: ['siren3'], zone: 'Roof', tier: 'upper' },
    { ...light, id: 's7', label: 'Siren 7', sirenIndex: 7, boneNames: ['siren7'], zone: 'Front', tier: 'lower' },
  ];

  // Zero selected presets still applies shared global BPM without clobbering existing edits
  const speedOnly = synchronizePresetsSpeed([], fleet, { edits: [{ id: 's1', sequencer: 0x000f000f }] }, 840);
  validateEmergencyControls(speedOnly.controls);
  assert.equal(speedOnly.bpm, 840);
  assert.equal(speedOnly.controls.bpm, 840);
  assert.equal(speedOnly.controls.edits.find(e => e.id === 's1')?.sequencer, 0x000f000f);

  // Two selected presets partition cleanly into upper (Roof) and lower (Front) at the exact shared global BPM
  const dual = synchronizePresetsSpeed(['steady-burn-all', 'pursuit-quad'], fleet, EMPTY_EMERGENCY_CONTROLS, 900);
  validateEmergencyControls(dual.controls);
  assertEmergencyControlBindings(dual.controls, fleet, true);
  assert.equal(dual.bpm, 900);
  assert.equal(dual.controls.bpm, 900);
  assert.equal(dual.playbackMode, 'flashing');
  assert.deepEqual(dual.assignments, [
    { presetId: 'steady-burn-all', sirenIds: ['s1', 's2', 's3'] },
    { presetId: 'pursuit-quad', sirenIds: ['s7'] },
  ]);
  for (const s of fleet) {
    assert.equal(effectiveEmergencyPlayback(s, dual.controls)?.bpm, 900);
  }
  assert.equal(effectiveEmergencyPlayback(fleet[0], dual.controls)?.sequencer, 0xffffffff);
  assert.notEqual(effectiveEmergencyPlayback(fleet[3], dual.controls)?.sequencer, 0xffffffff);

  // Three selected presets distribute across all sirens and lock every siren to the shared BPM
  const triple = synchronizePresetsSpeed(['euro-code3', 'us-patrol-wigwag', 'traffic-sweep'], fleet, EMPTY_EMERGENCY_CONTROLS, 360);
  validateEmergencyControls(triple.controls);
  assertEmergencyControlBindings(triple.controls, fleet, true);
  assert.equal(triple.controls.bpm, 360);
  assert.equal(triple.assignments.length, 3);
  for (const s of fleet) {
    assert.equal(effectiveEmergencyPlayback(s, triple.controls)?.bpm, 360);
  }
});
