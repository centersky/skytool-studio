import assert from 'node:assert/strict';
import test from 'node:test';
import { detectPlateMounts } from './licensePlates.ts';
import type { ExtractedRsc7MeshPart, ExtractedRsc7Bone } from './rsc7BinaryParser.ts';

const bones: ExtractedRsc7Bone[] = ['chassis', 'bumper_f', 'boot'].map((name, index) => ({
  name, index, tag: index, translation: [0, 0, 0],
}));

function rectangle(x: number, y: number, z: number, width: number, height: number) {
  const left = x - width / 2, right = x + width / 2, low = y - height / 2, high = y + height / 2;
  return [left, low, z, right, low, z, right, high, z, left, low, z, right, high, z, left, high, z];
}

function mesh(boneName: string, positions: number[], settings: Partial<ExtractedRsc7MeshPart> = {}): ExtractedRsc7MeshPart {
  const vertexCount = positions.length / 3;
  return { name: boneName, boneName, boneIndex: 0, shaderIndex: 0,
    positions: Float32Array.from(positions), normals: new Float32Array(positions.length),
    uvs: new Float32Array(vertexCount * 2), indices: Uint32Array.from({ length: vertexCount }, (_, index) => index),
    vertexCount, triangleCount: vertexCount / 3, hasAuthoredUvs: false, isLiveryMapped: false, isWheelMesh: false, ...settings };
}

test('resolves both ends of a shared, deindexed factory plate geometry independently', () => {
  const plates = mesh('chassis', [...rectangle(.05, .6, 2.4, .44, .1), ...rectangle(-.03, .86, -2.35, .46, .11)],
    { shaderName: 'vehicle_licenseplate.sps', diffuseTextureName: 'plate02' });
  const mounts = detectPlateMounts({ bones, meshes: [plates] });
  assert.deepEqual(mounts.map(mount => mount.side), ['front', 'rear']);
  assert.ok(Math.abs(mounts[0].center[1] - .6) < .001);
  assert.ok(Math.abs(mounts[1].center[1] - .86) < .001);
  assert.deepEqual(mounts.map(mount => mount.source), ['original', 'original']);
});

test('locates a plate baked into the tailgate atlas using welded nearby high-density faces', () => {
  const atlasUvs = Float32Array.from([0, 0, .98, 0, .98, .51, 0, 0, .98, .51, 0, .51, ...new Array<number>(12).fill(0)]);
  const tailgate = mesh('boot', [...rectangle(0, .67, -2.26, .49, .113), ...rectangle(0, .78, -2.2, 1.6, .7)],
    { liveryTextureName: 'car_sign_1', uvs: atlasUvs });
  const bumper = mesh('bumper_f', rectangle(0, .52, 2.28, 1.7, .65));
  const mounts = detectPlateMounts({ bones, meshes: [tailgate, bumper] });
  assert.equal(mounts.length, 2);
  assert.equal(mounts[1].bone, 'boot');
  assert.ok(Math.abs(mounts[1].center[1] - .67) < .001);
  assert.ok(Math.abs(mounts[1].center[2] + 2.26) < .001);
  assert.equal(mounts[0].source, 'surface');
  assert.ok(mounts[0].center[2] > 2.28);
});

test('leaves locations unset when the vehicle ends have no usable triangle support', () => {
  const roof = mesh('chassis', [-1, 1, -2, 1, 1, -2, 1, 1, 2, -1, 1, -2, 1, 1, 2, -1, 1, 2]);
  assert.deepEqual(detectPlateMounts({ bones, meshes: [roof] }), []);
});
