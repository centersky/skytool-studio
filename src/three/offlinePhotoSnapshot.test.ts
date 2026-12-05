import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { copyPhotoMesh, createOfflinePhotoZip, smallEmergencyGeometryWarning } from './offlinePhotoSnapshot.ts';
import { decodePhotoArchive } from '../../server/offlinePhoto.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';
import { withPhotoStageView } from './photoStageVisibility.ts';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

test('offline mesh transfer preserves mirrored local buffers, world transforms and material group assignment without modifying originals', () => {
  const geometry = new THREE.PlaneGeometry(2, 3), mesh = new THREE.Mesh(geometry, [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]);
  geometry.clearGroups(); geometry.addGroup(0, 3, 0); geometry.addGroup(3, 3, 1);
  const secondary = new THREE.Float32BufferAttribute([.12345679, 1.000001, -1, 0, .25, .75, .33333334, .6666667], 2); geometry.setAttribute('uv2', secondary);
  mesh.scale.set(-2, 3, 1); mesh.updateMatrixWorld();
  const before = geometry.index!.array.slice(), position = geometry.getAttribute('position').array.slice();
  const result = copyPhotoMesh(mesh, 'vehicle', ['a', 'b'], 'original');
  assert.deepEqual(result.arrays.indices, Uint32Array.from(before)); assert.deepEqual(result.arrays.position, position);
  assert.deepEqual(result.arrays.triangleMaterials, new Uint32Array([0, 1])); assert.deepEqual(result.matrix, mesh.matrixWorld.toArray());
  assert.deepEqual(result.arrays.uv, geometry.getAttribute('uv').array); assert.deepEqual(result.arrays.uv2, secondary.array); assert.deepEqual(result.arrays.normal, geometry.getAttribute('normal').array);
  result.arrays.position[0] = 99; assert.deepEqual(geometry.getAttribute('position').array, position); assert.deepEqual(geometry.index!.array, before);
  geometry.clearGroups(); geometry.addGroup(0, 3, 0); assert.throws(() => copyPhotoMesh(mesh, 'vehicle', ['a', 'b'], 'bad'), /Unassigned/);
  geometry.addGroup(0, 6, 1); assert.throws(() => copyPhotoMesh(mesh, 'vehicle', ['a', 'b'], 'bad'), /Overlapping/);
  assert.throws(() => copyPhotoMesh(new THREE.InstancedMesh(geometry, mesh.material, 1), 'vehicle', ['a'], 'bad'), /instanced/);
  geometry.setIndex(new THREE.Float32BufferAttribute([0, 1, 1.5], 1)); assert.throws(() => copyPhotoMesh(mesh, 'vehicle', ['a'], 'bad'), /Invalid source triangle index/);
});

test('a complete immutable offline snapshot round-trips actual arrays and refuses procedural demo substitution', async () => {
  const geometry = new THREE.PlaneGeometry(2, 3), material = new THREE.MeshPhysicalMaterial({ color: '#3774AB' });
  material.name = 'siren_1';
  const mesh = new THREE.Mesh(geometry, material); mesh.scale.x = -1; mesh.userData.isImportedVehicleMesh = true; mesh.userData.authoredShader = 'vehicle_paint1.sps';
  const rootGroup = new THREE.Group(), part = new THREE.Group(); rootGroup.add(part); part.add(mesh);
  const nodes: BuiltVehicleSceneNodes = { rootGroup, partGroups: new Map([['part', part]]), partMeshes: new Map([['part', [mesh]]]), partBasePositions: new Map(), materialsMap: new Map([['m', material]]), editModeOverlayGroup: new THREE.Group(), uvSeamOverlayGroup: new THREE.Group() };
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, .1, 100); camera.position.set(4, 3, 4);
  const positions = geometry.getAttribute('position').array.slice(), originalMaterial = mesh.material;
  const { snapshot, files } = decodePhotoArchive(await createOfflinePhotoZip(nodes, new THREE.Group(), camera, { background: 'garage', light: 1 }));
  assert.equal(snapshot.meshes.length, 1); assert.equal(snapshot.materials[0].surface, 'paint'); assert.equal(snapshot.images.length, 0);
  assert.equal(snapshot.materials[0].emergency, false, 'A material name cannot classify an emergency emitter');
  const bound = decodePhotoArchive(await createOfflinePhotoZip(nodes, new THREE.Group(), camera, { background: 'garage', light: 1 }, undefined, new Set([material])));
  assert.equal(bound.snapshot.materials[0].emergency, true, 'Only the explicit live controller binding enables physical emergency radiance');
  const body = copyPhotoMesh(mesh, 'vehicle', ['body'], 'body');
  const tinyMesh = new THREE.Mesh(new THREE.PlaneGeometry(.001, .001), material); tinyMesh.updateMatrixWorld();
  const tiny = copyPhotoMesh(tinyMesh, 'vehicle', [bound.snapshot.materials[0].id], 'tiny');
  assert.match(smallEmergencyGeometryWarning([body, tiny], bound.snapshot.materials)!, /authored size is preserved/);
  assert.equal(tinyMesh.scale.x, 1, 'Reporting a small emitter must never enlarge it');
  assert.deepEqual(new Float32Array(files[snapshot.meshes[0].attributes.position.file].buffer), positions);
  assert.equal(mesh.material, originalMaterial); assert.deepEqual(geometry.getAttribute('position').array, positions);
  nodes.partMeshes.set('duplicate', [mesh]); await assert.rejects(createOfflinePhotoZip(nodes, new THREE.Group(), camera, { background: 'garage', light: 1 }), /Duplicate vehicle mesh/); nodes.partMeshes.delete('duplicate');
  mesh.userData.isImportedVehicleMesh = false; await assert.rejects(createOfflinePhotoZip(nodes, new THREE.Group(), camera, { background: 'garage', light: 1 }), /procedural demos/);
});

test('offline transfer uses the camera cutaway and restores the complete live stage after immutable capture', async () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 5), new THREE.MeshStandardMaterial()); mesh.position.y = 1; mesh.userData.isImportedVehicleMesh = true;
  const rootGroup = new THREE.Group(); rootGroup.add(mesh);
  const nodes = { rootGroup, partMeshes: new Map([['body', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  const stage = new THREE.Group(), back = new THREE.Group(); back.userData.photoCutaway = { normal: [0, 0, -1], distance: 4.8 }; stage.add(back);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 4, .1), new THREE.MeshStandardMaterial()); wall.name = 'occluding_wall'; wall.position.set(0, 2, -5.8); back.add(wall);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 18), new THREE.MeshStandardMaterial()); floor.name = 'remaining_floor'; floor.rotation.x = -Math.PI / 2; stage.add(floor);
  stage.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, .1, 100); camera.position.set(0, 2, -9); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  const liveNames = withPhotoStageView(stage, camera, new THREE.Vector3(0, 1, 0), () => { const names: string[] = []; stage.traverseVisible(object => { if (object instanceof THREE.Mesh) names.push(object.name); }); return names; });
  const { snapshot } = decodePhotoArchive(await createOfflinePhotoZip(nodes, stage, camera, { background: 'garage', light: 1 }));
  assert.deepEqual(snapshot.meshes.filter(mesh => mesh.role === 'stage').map(mesh => mesh.name), liveNames);
  assert.equal(snapshot.meshes.filter(mesh => mesh.role === 'vehicle').length, 1);
  assert.equal(back.visible, true); assert.equal(wall.visible, true);
  assert.ok(snapshot.limitations.some(message => message.includes('same cutaway')));
  for (const object of [mesh, wall, floor]) { object.geometry.dispose(); object.material.dispose(); }
});

test('offline DataTexture snapshots encode and hash the same immutable RGBA bytes without a browser canvas', async () => {
  const rgba = new Uint8Array([137, 83, 219, 17, 7, 231, 54, 0]);
  const texture = new THREE.DataTexture(rgba, 2, 1); texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: texture }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), material);
  mesh.userData.isImportedVehicleMesh = true;
  const rootGroup = new THREE.Group(); rootGroup.add(mesh);
  const nodes = { rootGroup, partMeshes: new Map([['body', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, .1, 100); camera.position.z = 5; camera.updateMatrixWorld();
  const { snapshot, files } = decodePhotoArchive(await createOfflinePhotoZip(nodes, new THREE.Group(), camera, { background: 'garage', light: 1 }));
  assert.equal(snapshot.images[0].pixelSha256, createHash('sha256').update(rgba).digest('hex'));
  const png = files[snapshot.images[0].file], view = new DataView(png.buffer, png.byteOffset, png.byteLength), idat: Uint8Array[] = [];
  for (let at = 8; at < png.length;) { const size = view.getUint32(at); if (Buffer.from(png.subarray(at + 4, at + 8)).toString() === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  assert.deepEqual(inflateSync(Buffer.concat(idat)).subarray(1), Buffer.from(rgba));
  assert.deepEqual(texture.image.data, rgba); assert.equal(material.map, texture);
  texture.dispose(); material.dispose(); mesh.geometry.dispose();
});
