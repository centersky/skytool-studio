import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectEmergencyMeta, patchEmergencyMeta } from './emergencyMeta.ts';

const variations = '<CVehicleModelInfoVariation><variationData><Item><modelName>rescue</modelName><sirenSettings value="42"/></Item><Item><modelName>other</modelName><sirenSettings value="42"/></Item></variationData></CVehicleModelInfoVariation>';
const cols = '<?xml version="1.0"?>\r\n<CVehicleModelInfoVarGlobal><Sirens><Item><id value="42"/><name>Authored</name><sequencerBpm value="120"/><sirens><Item><color value="0x80FF0000"/><flashiness><sequencer value="2863311530"/></flashiness></Item><Item><color value="0xFF0000FF"/></Item></sirens></Item></Sirens></CVehicleModelInfoVarGlobal>';
const docs = [{ name: 'carcols.meta', text: cols }, { name: 'carvariations.meta', text: variations }];

test('META follows exact model->setting references and reports shared siren consumers', () => {
  const result = inspectEmergencyMeta('rescue_hi.yft', docs);
  assert.equal(result.lights.length, 2);
  assert.equal(result.lights[0].color, '#FF0000');
  assert.deepEqual(result.lights[0].affected, ['rescue', 'other']);
  assert.equal(result.lights[0].shared, true);
  assert.equal(inspectEmergencyMeta('rescue2.yft', docs).lights.length, 0);
});

test('META patch changes only the selected color token, preserving alpha and sequencer', () => {
  const light = inspectEmergencyMeta('rescue.yft', docs).lights[0];
  const output = patchEmergencyMeta('rescue.yft', docs, [{ id: light.id, color: '#00FF00' }], true);
  assert.equal(output.get('carcols.meta'), cols.replace('0x80FF0000', '0x8000FF00'));
  assert.equal(output.get('carvariations.meta'), variations);
  assert.throws(() => patchEmergencyMeta('rescue.yft', docs, [{ id: light.id, color: '#00FF00' }], false), /shared/i);
});

test('META rejects malformed documents, DTDs, ambiguous settings and duplicate attributes', () => {
  for (const text of ['<!DOCTYPE x [<!ENTITY a SYSTEM "file:///test">]><x/>', '<a><b></a>', '<a x="1" x="2"/>']) {
    assert.throws(() => inspectEmergencyMeta('rescue.yft', [{ name: 'carcols.meta', text }]));
  }
  const ambiguous = [...docs, { name: 'other.meta', text: cols }];
  assert.throws(() => inspectEmergencyMeta('rescue.yft', ambiguous), /ambiguous/i);
});

const configuredCols = cols.replace('<sequencerBpm value="120"/>', '<timeMultiplier value="1.5"/><sequencerBpm value="120"/>')
  .replace('<flashiness><sequencer value="2863311530"/></flashiness>', '<rotate value="false"/><flash value="true"/><intensity value="2.5"/><lightGroup value="7"/><flashiness><sequencer value="2863311530"/><multiples value="2"/><syncToBpm value="true"/></flashiness>');
const configuredDocs = [{ name: 'carcols.meta', text: configuredCols }, { name: 'carvariations.meta', text: variations }];

test('META detects authored groups and rejects incomplete, rotating and unsynchronized timing controls', () => {
  const rows = inspectEmergencyMeta('rescue.yft', configuredDocs).lights;
  assert.deepEqual(rows[0].configuration, { editable: true, group: 7 });
  assert.equal(rows[0].playback!.timeMultiplier, 1.5);
  assert.equal(rows[1].configuration!.editable, false);
  for (const [from, to] of [['<rotate value="false"/>', '<rotate value="true"/>'], ['<syncToBpm value="true"/>', '<syncToBpm value="false"/>'], ['<intensity value="2.5"/>', '<intensity value="NaN"/>'], ['<multiples value="2"/>', '<multiples value="0"/>']]) {
    const changed = [{ name: 'carcols.meta', text: configuredCols.replace(from, to) }, configuredDocs[1]];
    const light = inspectEmergencyMeta('rescue.yft', changed).lights[0];
    assert.equal(light.configuration!.editable, false);
    assert.throws(() => patchEmergencyMeta('rescue.yft', changed, [], true, { edits: [{ id: light.id, enabled: false }] }));
  }
});

test('META settings-only and combined patches preserve all unapproved text, alpha, rotation and other sirens', () => {
  const id = inspectEmergencyMeta('rescue.yft', configuredDocs).lights[0].id;
  const output = patchEmergencyMeta('rescue.yft', configuredDocs, [{ id, color: '#FFFFFF' }], true, { edits: [{ id, sequencer: 1, phase: 31, intensity: 3 }] });
  const expected = configuredCols.replace('0x80FF0000', '0x80FFFFFF').replace('intensity value="2.5"', 'intensity value="3"')
    .replace('sequencer value="2863311530"', 'sequencer value="2147483648"').replace('multiples value="2"', 'multiples value="1"');
  assert.equal(output.get('carcols.meta'), expected);
  assert.equal(output.get('carvariations.meta'), variations);
  const off = patchEmergencyMeta('rescue.yft', configuredDocs, [], true, { edits: [{ id, enabled: false }] });
  const disabled = inspectEmergencyMeta('rescue.yft', [...off].map(([name, text]) => ({ name, text }))).lights[0];
  assert.equal(disabled.playback!.sequencer, 0); assert.equal(disabled.playback!.intensity, 0);
  assert.throws(() => patchEmergencyMeta('rescue.yft', configuredDocs, [], false, { edits: [{ id, phase: 1 }] }), /shared/i);
  assert.throws(() => patchEmergencyMeta('rescue.yft', configuredDocs, [], true, { edits: [], bpm: 300 }), /complete supported/i);
});

test('META setting BPM patches once and affects all supported sirens while preserving unrelated settings', () => {
  const text = configuredCols.replace('<Item><color value="0xFF0000FF"/></Item>', '');
  const docs = [{ name: 'carcols.meta', text }, configuredDocs[1]];
  const output = patchEmergencyMeta('rescue.yft', docs, [], true, { edits: [], bpm: 300 });
  assert.equal(output.get('carcols.meta'), text.replace('sequencerBpm value="120"', 'sequencerBpm value="300"'));
});

test('META parses signed 32-bit decimal color and sequencer masks and case-insensitive boolean flags', () => {
  const signedCols = '<?xml version="1.0" encoding="UTF-8"?><CVehicleModelInfoVarGlobal><Sirens><Item><id value="42"/><sequencerBpm value="600"/><sirens><Item><color value="-65536"/><rotate value="False"/><flash value="True"/><intensity value="1.5"/><flashiness><sequencer value="-1431655766"/><multiples value="2"/><syncToBpm value="True"/></flashiness></Item></sirens></Item></Sirens></CVehicleModelInfoVarGlobal>';
  const result = inspectEmergencyMeta('rescue.yft', [{ name: 'carcols.meta', text: signedCols }, { name: 'carvariations.meta', text: variations }]);
  assert.equal(result.lights.length, 1);
  assert.equal(result.lights[0].color, '#FF0000');
  assert.equal(result.lights[0].playback?.sequencer, 0xaaaaaaaa);
  assert.equal(result.lights[0].configuration?.editable, true);
  const patched = patchEmergencyMeta('rescue.yft', [{ name: 'carcols.meta', text: signedCols }, { name: 'carvariations.meta', text: variations }], [{ id: result.lights[0].id, color: '#0000FF' }], true, { edits: [{ id: result.lights[0].id, sequencer: 0x00050005, phase: 4 }] });
  const reopened = inspectEmergencyMeta('rescue.yft', [...patched].map(([name, text]) => ({ name, text })));
  assert.equal(reopened.lights[0].color, '#0000FF');
  assert.equal(reopened.lights[0].playback?.sequencer, 0x00500050);
});

