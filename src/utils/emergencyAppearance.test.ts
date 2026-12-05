import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorFamily, tintEmergencyTexture, mergeEmergencyTextureEdits, decodeEmergencyTexture } from './emergencyLights.ts';
import { validateAppearanceScope } from '../../server/emergencyAppearance.ts';
import { rageJoaat } from './rsc7BinaryParser.ts';

test('red replacement preserves blue, white, neutral pixels and alpha in native BGRA', () => {
  const source = new Uint8Array([0, 0, 255, 83, 255, 0, 0, 255, 255, 255, 255, 191, 50, 50, 50, 0]);
  const result = tintEmergencyTexture(source, 'D3DFMT_A8R8G8B8', '#0000FF', undefined, '#FF0000');
  assert.deepEqual([...result.bytes], [255, 0, 0, 83, 255, 0, 0, 255, 255, 255, 255, 191, 50, 50, 50, 0]);
  assert.deepEqual(result.ranges, [[0, 3]]);
  assert.equal(colorFamily(255, 0, 0), 'Red'); assert.equal(colorFamily(0, 0, 255), 'Blue');
});

test('native BC3 red endpoint changes leave blue endpoints, alpha and color indices intact', () => {
  const source = new Uint8Array([255, 0, 0, 0, 0, 0, 0, 0, 0, 248, 31, 0, 0x44, 0x44, 0x44, 0x44]);
  const result = tintEmergencyTexture(source, 'D3DFMT_DXT5', '#0000FF', undefined, '#FF0000');
  assert.deepEqual(result.ranges, [[8, 2]]);
  assert.deepEqual(result.bytes.subarray(0, 8), source.subarray(0, 8));
  assert.deepEqual(result.bytes.subarray(10), source.subarray(10));
  const px = decodeEmergencyTexture(result.bytes, 'D3DFMT_DXT5', 4, 4);
  assert.equal(px[0], 0); assert.equal(px[2], 255);
});

test('pooled Node buffer views remain immutable and produce the same RGB edits as standalone arrays', () => {
  const pool = Buffer.alloc(64, 0x66), source = pool.subarray(16, 32);
  source.set([255, 0, 0, 0, 0, 0, 0, 0, 0, 248, 31, 0, 0x44, 0x44, 0x44, 0x44]);
  const before = Buffer.from(pool);
  const edits = [{ sourceColor: '#FF0000', color: '#0000FF' }];
  const expected = mergeEmergencyTextureEdits(Uint8Array.from(source), 'D3DFMT_DXT5', edits);
  const actual = mergeEmergencyTextureEdits(source, 'D3DFMT_DXT5', edits);
  assert.deepEqual(actual, expected); assert.deepEqual(pool, before);
});

test('multiple source families replay from immutable original pixels without cascading recolors', () => {
  const source = new Uint8Array([0, 0, 255, 255, 255, 0, 0, 255, 255, 255, 255, 99]);
  const result = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [{ sourceColor: '#FF0000', color: '#0000FF' }, { sourceColor: '#0000FF', color: '#00FF00' }]);
  assert.deepEqual([...result.bytes], [255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 99]);
  assert.deepEqual([...source], [0, 0, 255, 255, 255, 0, 0, 255, 255, 255, 255, 99]);
});

test('rectangular native mip tails follow the independently declared quarter-length stride', () => {
  const source = new Uint8Array(349525);
  const result = tintEmergencyTexture(source, 'D3DFMT_DXT5', '#0000FF', { width: 1024, height: 256, levels: 11 }, '#FF0000');
  assert.equal(result.preservedTailBytes, 21);
  assert.deepEqual(result.bytes, source);
});

test('large authored BGRA color regions merge without argument-stack overflow', () => {
  const source = new Uint8Array(200000 * 4);
  for (let i = 0; i < source.length; i += 4) { source[i + 2] = 255; source[i + 3] = 127; }
  const result = mergeEmergencyTextureEdits(source, 'D3DFMT_A8R8G8B8', [{ sourceColor: '#FF0000', color: '#0000FF' }]);
  assert.equal(result.ranges.length, 200000); assert.deepEqual([...result.bytes.subarray(-4)], [255, 0, 0, 127]);
});

test('shared appearance allows only exact diffuse users in bounded emergency assemblies', () => {
  const diffuse = rageJoaat('DiffuseSampler');
  const emitter = { shaderHash: rageJoaat('vehicle_lightsemissive.sps'), boneNames: ['siren7'], bounds: { min: [0, 0, 0], max: [.01, .01, .01] } };
  const lens = { shaderHash: rageJoaat('vehicle_vehglass.sps'), boneNames: ['sklo'], bounds: { min: [-.6, -.05, -.1], max: [.6, .05, .1] } };
  assert.equal(validateAppearanceScope([emitter, lens], [emitter.bounds], [{ shaderHash: lens.shaderHash, samplerHash: diffuse }]).length, 0);
  assert.ok(validateAppearanceScope([emitter, { ...lens, shaderHash: rageJoaat('vehicle_paint1.sps') }], [emitter.bounds], []).length);
  assert.ok(validateAppearanceScope([emitter, { ...lens, bounds: { min: [0, 0, -3], max: [1, 1, -2] } }], [emitter.bounds], []).length);
  assert.ok(validateAppearanceScope([emitter, lens], [emitter.bounds], [{ shaderHash: lens.shaderHash, samplerHash: rageJoaat('SpecSampler') }]).length);
  const reusedSpec = { shaderHash: rageJoaat('vehicle_lights.sps'), samplerHash: rageJoaat('SpecSampler'), diffuseReuse: true };
  assert.equal(validateAppearanceScope([emitter, { ...lens, shaderHash: reusedSpec.shaderHash }], [emitter.bounds], [reusedSpec]).length, 0);
  assert.ok(validateAppearanceScope([emitter, lens], [emitter.bounds], [{ ...reusedSpec, samplerHash: rageJoaat('BumpSampler') }]).length);
  assert.ok(validateAppearanceScope([emitter, lens], [emitter.bounds], [{ ...reusedSpec, shaderHash: rageJoaat('vehicle_paint1.sps') }]).length);
});
