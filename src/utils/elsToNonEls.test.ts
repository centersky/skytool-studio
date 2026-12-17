import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  rageBoneTag,
  parseElsVcfXml,
  buildNonElsCarcolsMeta,
  extractExistingSirenSlotXmls,
  extractModelSirenSettingId,
  patchCarvariationsMeta,
  patchVehiclesMetaFlags,
  defaultSequencerForSiren,
  assignElsSirenSlots,
} from './elsToNonEls.ts';
import { inspectEmergencyMeta } from './emergencyMeta.ts';

describe('ELS to Non-ELS pure utilities', () => {
  it('previews the target slot of an unchecked extra without changing the conversion draft', () => {
    const extras = ['extra_8', 'extra_11', 'extra_12'].map(bone => ({ bone }));
    const occupied = [1, 3];
    const selected = { extra_11: true, extra_12: true };
    assert.deepEqual([...assignElsSirenSlots(extras, occupied, selected)], [['extra_11', 2], ['extra_12', 4]]);
    assert.equal(assignElsSirenSlots(extras, occupied, selected, 'extra_8').get('extra_8'), 2);
    assert.deepEqual(selected, { extra_11: true, extra_12: true });
    assert.equal(assignElsSirenSlots(extras, Array.from({ length: 20 }, (_, i) => i + 1), selected, 'extra_8').size, 0);
  });

  it('computes exact GTA V crBoneData.Tag hashes verified against native RSC7 skeletons', () => {
    const knownTags: Record<string, number> = {
      siren_glass1: 63112,
      extra_1: 8874,
      extra_2: 8875,
      extra_3: 8876,
      extra_4: 8877,
      extra_5: 8878,
      extra_6: 8879,
      extra_7: 8880,
      door_dside_f: 60963,
      bonnet: 42990,
      boot: 31608,
      wheel_lf: 27922,
      steeringwheel: 20285,
      siren1: 24999,
      siren2: 25000,
      siren9: 25007,
      siren10: 5714,
      siren20: 5698,
    };
    for (const [name, expected] of Object.entries(knownTags)) {
      assert.equal(rageBoneTag(name), expected, `Tag mismatch for ${name}`);
    }
    // Case-insensitive uppercase normalization matches GTA V atHash16U.
    assert.equal(rageBoneTag('SIREN1'), rageBoneTag('siren1'));
    assert.equal(rageBoneTag('Extra_5'), rageBoneTag('extra_5'));
  });

  it('parses ELS VCF XML (<vcfroot>) and rejects DTD/ENTITY payloads', () => {
    const sampleVcf = `<?xml version="1.0" encoding="utf-8"?>
<vcfroot Description="Danish police Mercedes" Author="Tester">
  <INTERFACE><LstgActivationType>euro</LstgActivationType></INTERFACE>
  <EOVERRIDE>
    <Extra01 IsElsControlled="true" AllowEnvLight="true" Color="blue" OffsetX="-0.70" OffsetY="-0.20" OffsetZ="0.50" />
    <Extra02 IsElsControlled="true" AllowEnvLight="true" Color="red" OffsetX="0.70" OffsetY="-0.20" OffsetZ="0.50" />
    <Extra05 IsElsControlled="false" AllowEnvLight="false" Color="amber" />
  </EOVERRIDE>
</vcfroot>`;
    const parsed = parseElsVcfXml(sampleVcf);
    assert.equal(parsed.lightingFormat, 'euro');
    assert.equal(parsed.extras.length, 3);
    assert.equal(parsed.extras[0].bone, 'extra_1');
    assert.equal(parsed.extras[0].color, '#0000FF');
    assert.equal(parsed.extras[0].isElsControlled, true);
    assert.equal(parsed.extras[1].bone, 'extra_2');
    assert.equal(parsed.extras[1].color, '#FF0000');
    assert.equal(parsed.extras[2].bone, 'extra_5');
    assert.equal(parsed.extras[2].isElsControlled, false);
    assert.equal(parsed.extras[2].color, '#FF8800');

    assert.throws(() => parseElsVcfXml('<!DOCTYPE vcfroot><vcfroot></vcfroot>'), /DTD/);
    assert.throws(() => parseElsVcfXml('<CVehicleModelInfoVarGlobal />'), /Not an ELS VCF/);
  });

  it('merges Non-ELS <Sirens> cleanly into an existing carcols.meta without losing <Lights> and passes inspectEmergencyMeta', () => {
    const existingCarcols = `<?xml version="1.0" encoding="UTF-8"?>
<CVehicleModelInfoVarGlobal>
  <Lights>
    <Item>
      <id value="956" />
    </Item>
  </Lights>
</CVehicleModelInfoVarGlobal>`;
    const existingCarvariations = `<?xml version="1.0" encoding="UTF-8"?>
<CVehicleModelInfoVariation>
  <variationData>
    <Item>
      <modelName>mercedespoliti</modelName>
      <lightSettings value="956" />
      <sirenSettings value="0" />
    </Item>
  </variationData>
</CVehicleModelInfoVariation>`;

    const updatedCarcols = buildNonElsCarcolsMeta(existingCarcols, {
      sirenSettingId: 1337,
      name: 'mercedespoliti_nonels',
      bpm: 600,
      scaleFactor: 100,
      sirens: [
        { sourceBone: 'extra_1', targetSiren: 1, color: '#0000FF', sequencer: defaultSequencerForSiren(1), scale: true },
        { sourceBone: 'extra_2', targetSiren: 2, color: '#FF0000', sequencer: defaultSequencerForSiren(2), scale: true },
      ],
    });
    assert.match(updatedCarcols, /<id value="956" \/>/, 'Preserves existing <Lights> setting');
    assert.match(updatedCarcols, /<id value="1337" \/>/, 'Inserts new Non-ELS <Sirens> setting');

    const updatedCarvariations = patchCarvariationsMeta(existingCarvariations, 'mercedespoliti', 1337);
    assert.match(updatedCarvariations, /<sirenSettings value="1337" \/>/);

    // Verify independent reopening via Skytool's own inspectEmergencyMeta!
    const inspection = inspectEmergencyMeta('mercedespoliti.yft', [
      { name: 'carcols.meta', text: updatedCarcols },
      { name: 'carvariations.meta', text: updatedCarvariations },
    ]);
    assert.equal(inspection.missingFiles.length, 0);
    assert.equal(inspection.sirenSettingId, 1337);
    assert.equal(inspection.sequencerBpm, 600);
    assert.equal(inspection.lights.length, 2);
    assert.equal(inspection.lights[0].color, '#0000FF');
    assert.equal(inspection.lights[0].editable, true);
    assert.equal(inspection.lights[0].configuration?.editable, true);
    assert.equal(inspection.lights[0].playback?.scaleFactor, 100);
    assert.equal(inspection.lights[1].color, '#FF0000');
    assert.equal(inspection.lights[1].configuration?.editable, true);
    assert.equal(inspection.lights[1].playback?.scaleFactor, 100);
  });

  it('preserves previously configured siren slots across incremental conversions (even when sirenSettingId changes)', () => {
    const pass1Carcols = buildNonElsCarcolsMeta(null, {
      sirenSettingId: 915,
      name: 'mercedespoliti_nonels',
      bpm: 600,
      scaleFactor: 100,
      sirens: [
        { sourceBone: 'extra_1', targetSiren: 1, color: '#0000FF', sequencer: 0x00aa00aa, scale: true },
        { sourceBone: 'extra_2', targetSiren: 2, color: '#FF0000', sequencer: 0xaa00aa00, scale: true },
      ],
    });
    const pass1Carvars = patchCarvariationsMeta(null, 'mercedespoliti', 915);
    assert.equal(extractModelSirenSettingId(pass1Carvars, 'mercedespoliti'), 915);
    assert.equal(extractExistingSirenSlotXmls(pass1Carcols, 915).length, 2);

    // Second pass adds siren3 under a new setting ID (1337) while preserving slots 1..2 from 915.
    const pass2Carcols = buildNonElsCarcolsMeta(pass1Carcols, {
      sirenSettingId: 1337,
      preserveFromSettingId: 915,
      name: 'mercedespoliti_nonels',
      bpm: 600,
      scaleFactor: 100,
      sirens: [
        { sourceBone: 'extra_5', targetSiren: 3, color: '#FF8800', sequencer: 0x0f0f0f0f, scale: true },
      ],
    });
    const pass2Carvars = patchCarvariationsMeta(pass1Carvars, 'mercedespoliti', 1337);

    const inspection = inspectEmergencyMeta('mercedespoliti.yft', [
      { name: 'carcols.meta', text: pass2Carcols },
      { name: 'carvariations.meta', text: pass2Carvars },
    ]);
    assert.equal(inspection.sirenSettingId, 1337);
    assert.equal(inspection.lights.length, 3);
    assert.equal(inspection.lights[0].color, '#0000FF');
    assert.equal(inspection.lights[0].playback?.sequencer, 0x00aa00aa);
    assert.equal(inspection.lights[0].playback?.scaleFactor, 100);
    assert.equal(inspection.lights[1].color, '#FF0000');
    assert.equal(inspection.lights[1].playback?.sequencer, 0xaa00aa00);
    assert.equal(inspection.lights[1].playback?.scaleFactor, 100);
    assert.equal(inspection.lights[2].color, '#FF8800');
    assert.equal(inspection.lights[2].playback?.sequencer, 0x0f0f0f0f);
    assert.equal(inspection.lights[2].playback?.scaleFactor, 100);
  });

  it('adds FLAG_LAW_ENFORCEMENT and FLAG_EMERGENCY_SERVICE to vehicles.meta without duplicating flags', () => {
    const vehiclesMeta = `<?xml version="1.0" encoding="UTF-8"?>
<CVehicleModelInfo__InitDataList>
  <InitDatas>
    <Item>
      <modelName>mercedespoliti</modelName>
      <flags>FLAG_PARKING_SENSORS FLAG_HAS_INTERIOR_EXTRAS</flags>
    </Item>
  </InitDatas>
</CVehicleModelInfo__InitDataList>`;
    const patched = patchVehiclesMetaFlags(vehiclesMeta, 'mercedespoliti');
    assert.match(patched, /FLAG_PARKING_SENSORS FLAG_HAS_INTERIOR_EXTRAS FLAG_LAW_ENFORCEMENT FLAG_EMERGENCY_SERVICE/);
    // Idempotent second call:
    assert.equal(patchVehiclesMetaFlags(patched, 'mercedespoliti'), patched);
  });
});
