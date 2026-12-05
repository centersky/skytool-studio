import test from 'node:test';
import assert from 'node:assert/strict';
import { assertOriginalDictionaryPolicy, fingerprintVehicleGeometry, getNativeExportBlockers, importedMaterialId, resolvePaintDictionary, vehicleAssetKey } from './readyToPaint.ts';
import { createInitialMaterials, createInitialParts } from './vehiclePresets.ts';
import { resetMaterialUvTransforms } from './textureBinding.ts';
import { DEFAULT_LIVERY_TEXTURE_TRANSFORM } from './liveryUvMapper.ts';
import type { ParsedYftPartGeometry } from './yftMeshParser.ts';
import { buildBgraMipChain } from '../../server/readyToPaintExport.ts';

const geometry = (): ParsedYftPartGeometry => ({ id: 'body', name: 'body', boneName: 'bodyshell', category: 'primary', shader: 'vehicle_paint3.sps',
  liveryTextureName: 'sign_1', textureSampler: 'DiffuseSampler2', textureUvChannel: 1, isLiveryPaint: true,
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9),
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]), uvsSecondary: new Float32Array([.25, .25, .75, .25, .25, .75]),
  indices: new Uint32Array([0, 1, 2]), vertexCount: 3, triangleCount: 1, explodeVector: [0, 0, 0] });

test('dictionary routing follows actual texture ownership for arbitrary vehicle and dictionary names', () => {
  for (const vehicle of ['custom_van_72', 'rescue-truck', 'sportscar+v2']) {
    const key = vehicleAssetKey(`${vehicle.toUpperCase()}_HI.YFT`);
    assert.equal(key, vehicle);
    const dictionaries = [{ name: 'shared_paint.YTD', textures: ['fleet_wrap'] }, { name: `${vehicle}.ytd`, textures: ['equipment'] }];
    assert.equal(resolvePaintDictionary('FLEET_WRAP', dictionaries, key), 'shared_paint.YTD');
    assert.equal(resolvePaintDictionary('new_body', dictionaries, key), `${vehicle}.ytd`);
    assert.equal(resolvePaintDictionary('new_body', [{ name: 'different_txd_name.ytd', textures: ['equipment'] }], key), 'different_txd_name.ytd');
    assert.equal(resolvePaintDictionary('new_body', [], key), `${vehicle}.ytd`);
  }
  assert.throws(() => resolvePaintDictionary('wrap', [{ name: 'a.ytd', textures: ['wrap'] }, { name: 'b.ytd', textures: ['WRAP'] }], 'vehicle'), /multiple dictionaries/);
  assert.throws(() => resolvePaintDictionary('wrap', [{ name: 'a.ytd', textures: [] }, { name: 'b.ytd', textures: [] }], 'vehicle'), /intended vehicle dictionary/);
});

test('native geometry fingerprint detects UV0, UV1, indices, vertices, normals and material bindings', async () => {
  const original = await fingerprintVehicleGeometry([geometry()]);
  for (const field of ['positions', 'normals', 'uvs', 'uvsSecondary', 'indices'] as const) {
    const part = geometry(); part[field]![0] += 1;
    assert.notEqual(await fingerprintVehicleGeometry([part]), original, field);
  }
  const material = geometry(); material.liveryTextureName = 'different_sign';
  assert.notEqual(await fingerprintVehicleGeometry([material]), original);
  const authored = geometry(); authored.authoredShader = 'vehicle_interior.sps';
  assert.notEqual(await fingerprintVehicleGeometry([authored]), original, 'Native shader identity must survive the simplified preview material');
  assert.equal(await fingerprintVehicleGeometry([geometry()]), original);
  const a = { ...geometry(), id: 'chassis' }, b = { ...geometry(), id: 'hood' };
  assert.equal(await fingerprintVehicleGeometry([a, b]), await fingerprintVehicleGeometry([b, a]), 'Scene ordering must not affect the native fingerprint');
});

test('Mode A guard rejects native transforms and shader changes, allowing texture-only painting', () => {
  const geo = geometry(), materials = resetMaterialUvTransforms(createInitialMaterials());
  const part = { ...createInitialParts()[0], id: geo.id, boneName: geo.boneName, category: geo.category, uvProjection: 'smart_livery' as const, materialId: importedMaterialId(geo) };
  assert.deepEqual(getNativeExportBlockers([part], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM), []);
  materials.mat_paint_primary.baseColor = '#FF0000';
  assert.deepEqual(getNativeExportBlockers([part], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM), []);
  assert.ok(getNativeExportBlockers([{ ...part, uvProjection: 'box' }], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM).length);
  assert.ok(getNativeExportBlockers([{ ...part, positionOffset: [1, 0, 0] }], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM).length);
  materials.mat_paint_primary.shader = 'vehicle_vehglass.sps';
  assert.ok(getNativeExportBlockers([part], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM).length);
  materials.mat_paint_primary.shader = 'vehicle_paint3.sps';
  materials.mat_paint_primary.textureId = 'renamed_sign';
  assert.ok(getNativeExportBlockers([part], [geo], materials, DEFAULT_LIVERY_TEXTURE_TRANSFORM).length);
});

test('native lossless mip chain preserves BGRA bytes, alpha and non-square dimensions', () => {
  const pixels = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([25, 80, 190, 255], i);
  const result = buildBgraMipChain(pixels, 4, 4);
  assert.equal(result.levels, 3); assert.equal(result.bytes.length, 84);
  assert.deepEqual([...result.bytes.slice(0, 4)], [190, 80, 25, 255]);
  assert.deepEqual([...result.bytes.slice(-4)], [190, 80, 25, 255]);
  const rectangle = buildBgraMipChain(new Uint8ClampedArray(8 * 4 * 4), 8, 4);
  assert.equal(rectangle.levels, 3); assert.equal(rectangle.bytes.length, 168);
  const nonPowerOfTwo = buildBgraMipChain(new Uint8ClampedArray(12 * 20 * 4), 12, 20);
  assert.equal(nonPowerOfTwo.levels, 3); assert.equal(nonPowerOfTwo.bytes.length, (12 * 20 + 6 * 10 + 3 * 5) * 4);
  assert.throws(() => buildBgraMipChain(new Uint8ClampedArray(3 * 4 * 4), 3, 4), /multiples of 4/);
});

test('native export cannot silently replace an unsupplied original YTD with a one-texture dictionary', () => {
  assert.throws(() => assertOriginalDictionaryPolicy([]), /Import the original YTD/);
  assert.throws(() => assertOriginalDictionaryPolicy([], false), /Import the original YTD/);
  assert.doesNotThrow(() => assertOriginalDictionaryPolicy(['vehicle.ytd']));
  assert.doesNotThrow(() => assertOriginalDictionaryPolicy([], true));
});
