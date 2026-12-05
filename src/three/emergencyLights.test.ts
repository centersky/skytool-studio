import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyEmergencyLightPreview } from './emergencyLights.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';
import type { EmergencyLight } from '../utils/emergencyLights.ts';

test('embedded source pixels replace a blue external namesake even before a color draft', () => {
  const external = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1);
  const material = new THREE.MeshPhysicalMaterial({ map: external, emissiveMap: external });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const nodes = { rootGroup: new THREE.Group(), partMeshes: new Map([['led', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  const light: EmergencyLight = { id: 'embedded', label: 'Embedded red', kind: 'texture', storage: 'yft', file: 'vehicle.yft', texture: 'same_name',
    color: '#FF0000', sourceColor: '#FF0000', boneNames: ['siren1'], componentIds: [], partIds: ['led'], mechanisms: [], affected: [], confirmed: true, shared: true, editable: true,
    preview: { data: Buffer.from([0, 0, 255, 91]).toString('base64'), format: 'D3DFMT_A8R8G8B8', width: 1, height: 1 } };
  const restore = applyEmergencyLightPreview(nodes, [light], {}, []);
  assert.ok(mesh.material.map instanceof THREE.DataTexture);
  assert.ok(mesh.material.map.image.data);
  assert.deepEqual([...mesh.material.map.image.data], [255, 0, 0, 91]);
  assert.equal(mesh.material.map, mesh.material.emissiveMap);
  restore(); assert.equal(mesh.material, material);
  external.dispose(); material.dispose(); mesh.geometry.dispose();
});

test('actual appearance preview composes original color families and preserves lens material behavior', () => {
  const map = new THREE.Texture(); map.flipY = false; map.channel = 1; map.repeat.set(2, 3);
  const material = new THREE.MeshPhysicalMaterial({ map, transparent: true, opacity: .6, emissiveIntensity: .3, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const nodes = { rootGroup: new THREE.Group(), partMeshes: new Map([['lens', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  nodes.rootGroup.add(mesh);
  const light: EmergencyLight = { id: 'red', label: 'Appearance / Red', kind: 'texture', file: 'original.ytd', texture: 'lens', color: '#FF0000', sourceColor: '#FF0000',
    boneNames: ['siren1'], componentIds: [], partIds: ['lens'], mechanisms: [], affected: [], confirmed: true, shared: true, editable: true,
    preview: { data: Buffer.from([0, 0, 255, 83, 255, 0, 0, 191, 255, 255, 255, 255, 20, 20, 25, 17]).toString('base64'), format: 'D3DFMT_A8R8G8B8', width: 4, height: 1 } };
  let restore: (() => void) | undefined;
  try {
    restore = applyEmergencyLightPreview(nodes, [light, { ...light, id: 'blue', sourceColor: '#0000FF' }], { red: '#0000FF', blue: '#00FF00' }, []);
    const actual = mesh.material as THREE.MeshPhysicalMaterial;
    assert.notEqual(actual, material); assert.equal(actual.transparent, true); assert.equal(actual.opacity, .6);
    assert.equal(actual.emissiveIntensity, .3); assert.equal(actual.emissiveMap, null); assert.equal(actual.depthWrite, false);
    assert.equal(actual.map!.channel, 1); assert.equal(actual.map!.flipY, false); assert.deepEqual(actual.map!.repeat.toArray(), [2, 3]);
    assert.ok(actual.map instanceof THREE.DataTexture);
    const pixels = actual.map.image.data;
    assert.ok(pixels);
    assert.deepEqual([...pixels], [0, 0, 255, 83, 0, 255, 0, 191, 255, 255, 255, 255, 25, 20, 20, 17]);
  } finally {
    restore?.();
    assert.equal(mesh.material, material); map.dispose(); material.dispose(); mesh.geometry.dispose();
  }
});

test('META corona edits never pretend to recolor visible texture or material surfaces', () => {
  const original = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF' });
  const lightMesh = new THREE.Mesh(new THREE.BoxGeometry(), original), body = new THREE.Mesh(new THREE.BoxGeometry(), original);
  const nodes = { rootGroup: new THREE.Group(), partMeshes: new Map([['light', [lightMesh]], ['body', [body]]]) } as unknown as BuiltVehicleSceneNodes;
  nodes.rootGroup.add(lightMesh, body);
  const light: EmergencyLight = { id: 'one', label: 'Siren 1', kind: 'siren', file: 'carcols.meta', color: '#FF0000', boneNames: ['siren1'], componentIds: [], partIds: ['light'],
    mechanisms: ['Siren configuration'], affected: [], confirmed: true, shared: false, editable: true };
  const restore = applyEmergencyLightPreview(nodes, [light], { one: '#0000FF' }, ['one']);
  assert.equal(lightMesh.material, original); assert.equal(body.material, original);
  assert.equal((lightMesh.material as THREE.MeshPhysicalMaterial).color.getHexString(), 'ffffff');
  assert.equal(original.color.getHexString(), 'ffffff');
  restore(); assert.equal(lightMesh.material, original); assert.equal(nodes.rootGroup.children.length, 2);
  original.dispose(); lightMesh.geometry.dispose(); body.geometry.dispose();
});

test('matched 3D preview uses authoritative original shade on both colored sides without alpha loss', () => {
  const material = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: .65 }), mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const nodes = { rootGroup: new THREE.Group(), partMeshes: new Map([['lens', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  const light: EmergencyLight = { id: 'red', label: 'Red', kind: 'texture', file: 'any.ytd', color: '#FF0000', sourceColor: '#FF0000',
    boneNames: ['siren7'], componentIds: [], partIds: ['lens'], mechanisms: [], affected: [], confirmed: true, shared: true, editable: true,
    shadeReferences: { Blue: { color: '#2151DE' } }, preview: { data: Buffer.from([0, 12, 140, 17, 222, 81, 33, 190]).toString('base64'), format: 'D3DFMT_A8R8G8B8', width: 2, height: 1 } };
  const restore = applyEmergencyLightPreview(nodes, [light], { red: '#0000FF' }, [], false, true);
  const actual = mesh.material as THREE.MeshPhysicalMaterial;
  assert.ok(actual.map instanceof THREE.DataTexture); assert.ok(actual.map.image.data);
  assert.deepEqual([...actual.map.image.data], [33, 81, 222, 17, 33, 81, 222, 190]);
  assert.equal(actual.opacity, .65); restore(); assert.equal(mesh.material, material);
  material.dispose(); mesh.geometry.dispose();
});

test('light editing never adds synthetic circle markers or changes actual emitter surfaces', () => {
  const material = new THREE.MeshPhysicalMaterial(), geometry = new THREE.BoxGeometry(.2, .1, .3);
  geometry.translate(1, 2, 3);
  const mesh = new THREE.Mesh(geometry, material); mesh.position.x = 10; mesh.userData = { boneName: 'siren1', partId: 'light' };
  const nodes = { rootGroup: new THREE.Group(), partMeshes: new Map([['light', [mesh]]]) } as unknown as BuiltVehicleSceneNodes;
  nodes.rootGroup.add(mesh);
  const light: EmergencyLight = { id: 'one', label: 'Siren 1', kind: 'siren', file: 'carcols.meta', color: '#FF0000', boneNames: ['siren1'], componentIds: [], partIds: ['light'],
    mechanisms: ['Siren configuration'], affected: [], confirmed: true, shared: false, editable: true };
  const restore = applyEmergencyLightPreview(nodes, [light], {}, [], true);
  assert.equal(mesh.children.length, 0); assert.equal(mesh.material, material);
  const markers: THREE.Object3D[] = []; nodes.rootGroup.traverse(object => { if (object.userData.emergencyMarker) markers.push(object); });
  assert.equal(markers.length, 0);
  restore(); assert.equal(mesh.children.length, 0); assert.equal(mesh.material, material);
  geometry.dispose(); material.dispose();
});
