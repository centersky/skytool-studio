import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOfflineSnapshot } from './offlinePhoto.ts';
import type { OfflinePhotoSnapshot } from './offlinePhoto.ts';
import { decodePhotoArchive, photoRenderCapabilities } from '../../server/offlinePhoto.ts';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';

function fixture() {
  const files: Record<string, Uint8Array> = {};
  const buffer = (name: string, values: Float32Array | Uint32Array, itemSize: number) => {
    const file = `buffers/${name}.bin`, bytes = new Uint8Array(values.buffer); files[file] = bytes;
    return { file, count: values.length / itemSize, itemSize, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const snapshot: OfflinePhotoSnapshot = { version: 1, width: 3840, height: 2160, background: 'garage', light: 1,
    camera: { matrix: identity, fov: 45, near: .1, far: 100, focus: 4 }, images: [], limitations: [],
    materials: [{ id: 'm', name: 'source', type: 'pbr', surface: 'standard', emergency: false, color: [1, 1, 1], emissive: [0, 0, 0], emissiveIntensity: 0, roughness: .4, metalness: .2, clearcoat: .8, clearcoatRoughness: .1, ior: 1.5, opacity: 1, alphaTest: 0, transparent: false, normalScale: [1, 1], bumpScale: 0, aoMapIntensity: 1, side: 2, maps: {} }],
    meshes: [{ id: 'mesh', name: 'actual', role: 'vehicle', matrix: identity, materials: ['m'], shader: 'vehicle_paint1.sps', sourceUvChannel: 0, diffuseTarget: '',
      attributes: { position: buffer('position', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3), normal: buffer('normal', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3), uv: buffer('uv', new Float32Array([0, 0, 1, 0, 0, 1]), 2) },
      indices: buffer('indices', new Uint32Array([0, 1, 2]), 1), triangleMaterials: buffer('materials', new Uint32Array([0]), 1) }],
  };
  return { files, snapshot, zip: () => zipSync({ ...files, 'manifest.json': strToU8(JSON.stringify(snapshot)) }) };
}

test('offline photo rejects preview images and unsupported/empty geometry instead of substituting a car', () => {
  for (const value of [null, {}, { version: 1, width: 1920, height: 1080 }, { version: 1, width: 3840, height: 2160, background: 'garage', light: 1 }]) assert.throws(() => validateOfflineSnapshot(value), /Unsupported offline photo/);
});

test('an unavailable configured renderer is reported explicitly, without using a preview fallback', async () => {
  const previous = process.env.BLENDER_PATH; process.env.BLENDER_PATH = 'C:/__missing_skytool_renderer__/blender.exe';
  try { const result = await photoRenderCapabilities(); assert.equal(result.available, false); assert.match(result.reason, /BLENDER_PATH/); }
  finally { if (previous === undefined) delete process.env.BLENDER_PATH; else process.env.BLENDER_PATH = previous; }
});

test('offline archive independently validates full source arrays and refuses changed hashes, missing UVs, duplicates and unsafe extras', () => {
  const valid = fixture(); assert.doesNotThrow(() => decodePhotoArchive(valid.zip()));
  const corrupt = fixture(); corrupt.files['buffers/position.bin'][0] = 1; assert.throws(() => decodePhotoArchive(corrupt.zip()), /checksum mismatch/);
  const duplicate = fixture(); duplicate.snapshot.meshes.push(duplicate.snapshot.meshes[0]); assert.throws(() => decodePhotoArchive(duplicate.zip()), /duplicate/);
  const retiredPlate = fixture(); Object.assign(retiredPlate.snapshot.materials[0], { registrationPreview: 'AB123CD' }); assert.throws(() => validateOfflineSnapshot(retiredPlate.snapshot), /were removed/);
  const staleFont = fixture(); staleFont.snapshot.materials[0].name = 'Runtime registration preview'; assert.throws(() => validateOfflineSnapshot(staleFont.snapshot), /were removed/);
  const extra = fixture(); extra.files['images/unreferenced.png'] = new Uint8Array([1]); assert.throws(() => decodePhotoArchive(extra.zip()), /Unreferenced/);
  const unsafe = fixture(); unsafe.files['../bad.py'] = new Uint8Array([1]); assert.throws(() => decodePhotoArchive(unsafe.zip()), /Unsafe/);
  const missingUv = fixture(); missingUv.snapshot.images.push({ file: 'images/map.png', width: 1, height: 1, sha256: '0'.repeat(64), pixelSha256: '0'.repeat(64) });
  missingUv.snapshot.materials[0].maps.map = { image: 'images/map.png', channel: 'uv1', matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1], flipY: true, wrapS: 1000, wrapT: 1000, colorSpace: 'srgb' };
  assert.throws(() => validateOfflineSnapshot(missingUv.snapshot), /missing uv1/);
  const index = fixture(); const ref = index.snapshot.meshes[0].indices; index.files[ref.file] = new Uint8Array(new Uint32Array([0, 1, 99]).buffer); ref.sha256 = createHash('sha256').update(index.files[ref.file]).digest('hex');
  assert.throws(() => decodePhotoArchive(index.zip()), /exceeds source/);
  const nonfinite = fixture(); const p = nonfinite.snapshot.meshes[0].attributes.position; new Float32Array(nonfinite.files[p.file].buffer)[0] = NaN; p.sha256 = createHash('sha256').update(nonfinite.files[p.file]).digest('hex');
  assert.throws(() => decodePhotoArchive(nonfinite.zip()), /Non-finite/);
});
