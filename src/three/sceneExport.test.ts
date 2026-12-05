import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildProceduralVehicleRig } from './vehicleBuilder.ts';
import { exportSceneToWavefrontObj } from './sceneExport.ts';
import { createInitialMaterials, createInitialParts } from '../utils/vehiclePresets.ts';

function createScene() {
  const parts = createInitialParts();
  const materials = createInitialMaterials();
  const texture = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const nodes = buildProceduralVehicleRig('comet_s2', parts, materials, texture, texture, texture);
  return { parts, materials, nodes };
}

test('OBJ export preserves all 12 faces of the default indexed Cube and links its MTL', () => {
  const { parts, materials, nodes } = createScene();
  const { obj, mtl } = exportSceneToWavefrontObj('blender_scene_custom', nodes, parts, materials);
  assert.equal(obj.split('\n').filter((line) => line.startsWith('f ')).length, 12);
  assert.equal(obj.split('\n').filter((line) => line.startsWith('v ')).length, 24);
  assert.ok(obj.includes('mtllib blender_scene_custom.mtl'));
  assert.ok(mtl.includes('newmtl mat_paint_primary'));
});

test('OBJ export applies part and parent transforms without mutating geometry or UVs', () => {
  const { parts, materials, nodes } = createScene();
  const mesh = nodes.partMeshes.get('Cube')![0];
  const originalPositions = new Float32Array(mesh.geometry.getAttribute('position').array);
  const originalUvs = new Float32Array(mesh.geometry.getAttribute('uv').array);
  nodes.rootGroup.position.set(1, 0, 0);
  nodes.partGroups.get('Cube')!.position.set(3, 2, -1);
  nodes.partGroups.get('Cube')!.scale.set(2, 1, 0.5);

  const { obj } = exportSceneToWavefrontObj('transformed', nodes, parts, materials);
  const vertices = obj.split('\n').filter((line) => line.startsWith('v '))
    .map((line) => line.split(' ').slice(1).map(Number));
  assert.ok(Math.abs(Math.min(...vertices.map((v) => v[0])) - 2.4) < 1e-5);
  assert.ok(Math.abs(Math.max(...vertices.map((v) => v[0])) - 5.6) < 1e-5);
  assert.ok(Math.abs(Math.min(...vertices.map((v) => v[1])) - 1.2) < 1e-5);
  const uvLines = obj.split('\n').filter((line) => line.startsWith('vt '));
  assert.equal(uvLines.length, originalUvs.length / 2);
  for (let i = 0; i < uvLines.length; i++) {
    const [, u, v] = uvLines[i].split(' ');
    assert.ok(Math.abs(Number(u) - originalUvs[i * 2]) < 1e-5);
    assert.ok(Math.abs(Number(v) - originalUvs[i * 2 + 1]) < 1e-5);
  }
  assert.deepEqual(mesh.geometry.getAttribute('position').array, originalPositions);
  assert.deepEqual(mesh.geometry.getAttribute('uv').array, originalUvs);
});

test('OBJ export excludes hidden parts and diagnostic overlays', () => {
  const { parts, materials, nodes } = createScene();
  nodes.editModeOverlayGroup.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20)));
  const { obj } = exportSceneToWavefrontObj('clean', nodes, parts, materials);
  assert.equal(obj.split('\n').filter((line) => line.startsWith('f ')).length, 12);
  parts[0].visible = false;
  assert.throws(() => exportSceneToWavefrontObj('hidden', nodes, parts, materials), /No visible mesh/);
});

test('OBJ export keeps outward face winding after a negative scale', () => {
  const { parts, materials, nodes } = createScene();
  nodes.partGroups.get('Cube')!.scale.x = -1;
  const { obj } = exportSceneToWavefrontObj('mirrored', nodes, parts, materials);
  const vertices = obj.split('\n').filter((line) => line.startsWith('v '))
    .map((line) => new THREE.Vector3(...line.split(' ').slice(1).map(Number) as [number, number, number]));
  const normals = obj.split('\n').filter((line) => line.startsWith('vn '))
    .map((line) => new THREE.Vector3(...line.split(' ').slice(1).map(Number) as [number, number, number]));
  for (const face of obj.split('\n').filter((line) => line.startsWith('f '))) {
    const [a, b, c] = face.split(' ').slice(1).map((index) => Number(index.split('/')[0]) - 1);
    const faceNormal = vertices[b].clone().sub(vertices[a]).cross(vertices[c].clone().sub(vertices[a])).normalize();
    assert.ok(faceNormal.dot(normals[a]) > 0.99);
  }
});
