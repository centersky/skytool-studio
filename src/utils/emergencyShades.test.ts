import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectEmergencyShades, mergeEmergencyTextureEdits, decodeEmergencyTexture, resolveEmergencyShade, emergencyTextureColors, colorFamily } from './emergencyLights.ts';
import { linkEmergencyPeerShades, type EmergencyShadePeer } from '../../server/emergencyAppearance.ts';
import { exportEmergencyLights } from './emergencyLightsClient.ts';

test('an old server cannot silently export a shading-preserving file for a matching preview', async () => {
  await assert.rejects(exportEmergencyLights([], 'any.yft', [], { lights: [], warnings: [], missingFiles: [], assetFingerprint: 'original' }, true, new AbortController().signal, true), /Restart the local server/);
});

test('matching equalizes darker red and existing blue RGB while preserving alpha and neutral pixels', () => {
  const source = new Uint8Array([0, 12, 140, 80, 0, 8, 41, 160, 156, 49, 0, 220, 255, 255, 255, 191, 0, 128, 255, 255]);
  const references = inspectEmergencyShades(source, 'D3DFMT_A8R8G8B8', 5, 1);
  assert.equal(references.Blue.color, '#00319C');
  const matched = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [{ sourceColor: '#FF0000', color: '#0000FF' }], undefined, { matchShade: true, references });
  assert.deepEqual([...matched.bytes], [156, 49, 0, 80, 156, 49, 0, 160, 156, 49, 0, 220, 255, 255, 255, 191, 0, 128, 255, 255]);
  assert.deepEqual(matched.shadeMatches[0].normalizedFamilies, ['Red', 'Blue']);
  assert.deepEqual([...source.subarray(0, 4)], [0, 12, 140, 80]);
  const preserved = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [{ sourceColor: '#FF0000', color: '#0000FF' }]);
  assert.deepEqual([...preserved.bytes.subarray(0, 4)], [140, 0, 0, 80]);
});

test('RAV4-like BC3 red/blue endpoints become exactly the same native RGB565 shade', () => {
  const source = new Uint8Array([255, 255, 0, 0, 0, 0, 0, 0, 2, 224, 155, 34, 0x44, 0x44, 0x44, 0x44]);
  const matched = mergeEmergencyTextureEdits(source, 'D3DFMT_DXT5', [{ sourceColor: '#FF0000', color: '#0000FF' }], { width: 4, height: 4, levels: 1 }, { matchShade: true });
  assert.deepEqual([...matched.bytes.subarray(8, 12)], [155, 34, 155, 34]);
  assert.deepEqual(matched.bytes.subarray(0, 8), source.subarray(0, 8)); assert.deepEqual(matched.bytes.subarray(12), source.subarray(12));
  const pixels = decodeEmergencyTexture(matched.bytes, 'D3DFMT_DXT5', 4, 4);
  for (let i = 0; i < pixels.length; i += 4) assert.deepEqual([...pixels.subarray(i, i + 4)], [33, 81, 222, 255]);
});

test('shade normalization respects explicit family edits without cascading or implicit conflicts', () => {
  const source = new Uint8Array([0, 0, 100, 255, 80, 0, 0, 100, 255, 255, 255, 75]);
  const result = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [
    { sourceColor: '#FF0000', color: '#0000FF' }, { sourceColor: '#0000FF', color: '#00FF00' },
  ], undefined, { matchShade: true, references: { Blue: { color: '#00319C' } } });
  assert.deepEqual([...result.bytes], [156, 49, 0, 255, 0, 255, 0, 100, 255, 255, 255, 75]);
  assert.deepEqual(result.shadeMatches[0].normalizedFamilies, ['Red']);
  assert.throws(() => mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [
    { sourceColor: '#FF0000', color: '#0033FF' }, { sourceColor: '#FF0000', color: '#00FF00' },
  ], undefined, { matchShade: true }), /Conflicting explicit/);
});

test('different custom blue targets keep explicit edits and report ambiguous existing-blue normalization', () => {
  const source = new Uint8Array([0, 0, 255, 255, 0, 255, 0, 255, 150, 30, 0, 80]);
  const result = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [
    { sourceColor: '#FF0000', color: '#0033FF' }, { sourceColor: '#00FF00', color: '#0055FF' },
  ], undefined, { matchShade: true });
  assert.deepEqual([...result.bytes], [255, 51, 0, 255, 255, 85, 0, 255, 150, 30, 0, 80]);
  assert.ok(result.shadeMatches.every(m => m.targetNormalizationSkipped));
});

test('references favor represented bright colors; custom RGB and neutral white remain explicit', () => {
  const source = new Uint8Array([...Array.from({ length: 20 }, () => [20, 0, 0, 255]).flat(),
    ...Array.from({ length: 5 }, () => [156, 49, 0, 255]).flat(), 255, 0, 0, 255]);
  const references = inspectEmergencyShades(source, 'D3DFMT_A8R8G8B8', 26, 1);
  assert.equal(references.Blue.color, '#00319C');
  assert.equal(resolveEmergencyShade('#0000FF', references).color, '#00319C');
  assert.equal(resolveEmergencyShade('#0055EE', references).color, '#0055EE');
  assert.equal(resolveEmergencyShade('#FFFFFF', references).color, '#FFFFFF');
});

test('dark gray or incidental cyan pixels cannot become a blue matching reference', () => {
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([25, 20, 16, 255], i);
  assert.equal(inspectEmergencyShades(pixels, 'D3DFMT_A8R8G8B8', 128, 128).Blue, undefined);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([90, 93, 66, 255], i);
  assert.equal(inspectEmergencyShades(pixels, 'D3DFMT_A8R8G8B8', 128, 128).Blue, undefined);
  assert.equal(resolveEmergencyShade('#0000FF', {}).strategy, 'requested_color_no_reference');
  const purple = emergencyTextureColors(new Uint8Array([255, 0, 204, 255]), 'D3DFMT_A8R8G8B8', 1, 1).find(c => c.name === 'Purple')!;
  const color = purple.color; assert.equal(colorFamily(parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)), 'Purple');
});

test('peer shade inference requires matching native layout, shared siren binding and unambiguous RGB', () => {
  const source: EmergencyShadePeer = { model: 'arbitrary.yft', file: 'original.ytd', texture: 'red_flare', boneNames: ['siren6', 'siren7'], format: 'D3DFMT_DXT5', width: 64, height: 64, levels: 1, references: { Red: { color: '#8C0C00' } } };
  const peer = { ...source, texture: 'blue_flare', boneNames: ['siren6'], references: { Blue: { color: '#00319C' } } };
  assert.deepEqual(linkEmergencyPeerShades(source, [peer]).Blue, { color: '#00319C', file: 'original.ytd', texture: 'blue_flare', peer: true });
  assert.equal(linkEmergencyPeerShades(source, [{ ...peer, width: 1024 }]).Blue, undefined);
  assert.equal(linkEmergencyPeerShades(source, [{ ...peer, boneNames: ['extra_6'] }]).Blue, undefined);
  assert.equal(linkEmergencyPeerShades(source, [{ ...peer, model: 'other.yft' }]).Blue, undefined);
  assert.equal(linkEmergencyPeerShades(source, [peer, { ...peer, texture: 'conflicting', references: { Blue: { color: '#0000FF' } } }]).Blue, undefined);
});
