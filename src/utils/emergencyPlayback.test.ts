import test from 'node:test';
import assert from 'node:assert/strict';
import { emergencyFlashLevel, emergencyPlaybackLights, hasEmergencySequence } from './emergencyPlayback.ts';
import { inspectEmergencyMeta, patchEmergencyMeta } from './emergencyMeta.ts';
import type { EmergencyLight } from './emergencyLights.ts';

const light: EmergencyLight = { id: 'one', label: 'Siren', kind: 'siren', file: 'carcols.meta', color: '#FF0000', boneNames: ['siren1'], componentIds: [], partIds: ['led'], confirmed: true, editable: true, mechanisms: [], shared: false, affected: [] };

test('studio timing preserves unsigned bit 31, zero masks, BPM and declared multiples', () => {
  const authored = { ...light, playback: { sequencer: 0x80000001, bpm: 120, multiples: 2 } };
  assert.equal(emergencyFlashLevel(authored, 0, 'flashing'), 1);
  assert.equal(emergencyFlashLevel(authored, .25, 'flashing'), 0);
  assert.equal(emergencyFlashLevel(authored, 7.75, 'flashing'), 1);
  assert.equal(emergencyFlashLevel(authored, 8, 'flashing'), 1);
  assert.equal(emergencyFlashLevel({ ...authored, playback: { ...authored.playback, sequencer: 0 } }, 0, 'flashing'), 0);
  assert.equal(emergencyFlashLevel({ ...authored, playback: { ...authored.playback, sequencer: 0xffffffff } }, 2, 'flashing'), 1);
  assert.equal(emergencyFlashLevel({ ...authored, playback: { ...authored.playback, sequencer: 0 } }, 2, 'steady'), 1);
  assert.equal(hasEmergencySequence({ ...authored, playback: { ...authored.playback, bpm: Infinity } }), false);
});

test('fallback alternation is stable by siren binding and excludes unconfirmed/texture-only rows', () => {
  assert.equal(emergencyFlashLevel(light, 0, 'flashing'), 1);
  assert.equal(emergencyFlashLevel({ ...light, boneNames: ['siren2'] }, 0, 'flashing'), 0);
  assert.equal(emergencyFlashLevel({ ...light, boneNames: ['siren2'] }, .5, 'flashing'), 1);
  assert.equal(emergencyFlashLevel(light, .125, 'flashing'), 0);
  assert.deepEqual(emergencyPlaybackLights([light, { ...light, confirmed: false }, { ...light, kind: 'texture' }, { ...light, partIds: [] }]), [light]);
});

test('META adds read-only playback descriptors without modifying source XML or color-only export', () => {
  const cols = '<CVehicleModelInfoVarGlobal><Sirens><Item><id value="9"/><sequencerBpm value="240"/><sirens><Item><color value="0x80FF0000"/><intensity value="2.5"/><flash value="true"/><flashiness><sequencer value="0x80000001"/><multiples value="3"/></flashiness></Item></sirens></Item></Sirens></CVehicleModelInfoVarGlobal>';
  const docs = [{ name: 'carcols.meta', text: cols }, { name: 'carvariations.meta', text: '<CVehicleModelInfoVariation><variationData><Item><modelName>any</modelName><sirenSettings value="9"/></Item></variationData></CVehicleModelInfoVariation>' }];
  const row = inspectEmergencyMeta('any.yft', docs).lights[0];
  assert.deepEqual(row.playback, { sequencer: 0x80000001, bpm: 240, multiples: 3, flash: true, intensity: 2.5 });
  const output = patchEmergencyMeta('any.yft', docs, [{ id: row.id, color: '#0000FF' }], false);
  assert.equal(output.get('carcols.meta'), cols.replace('0x80FF0000', '0x800000FF')); assert.equal(docs[0].text, cols);
});

test('disabled lights stay off in steady mode; phase, tempo and multiplier follow deterministic settings', () => {
  const authored = { ...light, playback: { sequencer: 1, bpm: 60, multiples: 1, intensity: 1, flash: true, timeMultiplier: 2 } };
  assert.equal(emergencyFlashLevel(authored, 0, 'steady', { edits: [{ id: light.id, enabled: false }] }), 0);
  assert.equal(emergencyFlashLevel(authored, 0, 'flashing', { edits: [{ id: light.id, phase: 1 }] }), 0);
  assert.equal(emergencyFlashLevel(authored, .5, 'flashing', { edits: [{ id: light.id, phase: 1 }] }), 1);
  assert.equal(emergencyFlashLevel(authored, .25, 'flashing', { edits: [{ id: light.id, phase: 1 }], bpm: 120 }), 1);
  // Fallback unconfigured lights also scale frequency when global BPM is set
  assert.equal(emergencyFlashLevel({ ...light, boneNames: ['siren2'] }, .25, 'flashing', { edits: [], bpm: 960 }), 1);
});
