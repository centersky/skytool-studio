import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bindImportedTextureMaterial } from './textureMaterials.ts';
import { createInitialMaterials, createInitialParts, createInitialRigState } from '../utils/vehiclePresets.ts';
import { buildProceduralVehicleRig, createThreeMaterialFromSpec, disposeVehicleScene, updateVehicleRigKinematics, syncThreeMaterialWithSpec, type BuiltVehicleSceneNodes } from './vehicleBuilder.ts';

test('imported lamp emission samples authored optics instead of tinting white headlights with the demo red preset', () => {
  const spec = createInitialMaterials().mat_lights_emissive, base = new THREE.MeshPhysicalMaterial({ emissive: spec.secondaryColor, emissiveIntensity: spec.emissiveIntensity });
  const pixels = new Uint8Array([240, 240, 240, 255, 230, 5, 5, 255, 240, 150, 5, 255]), texture = new THREE.DataTexture(pixels, 3, 1);
  const originalPixels = pixels.slice();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), base); mesh.userData = { isImportedVehicleMesh: true, authoredShader: 'vehicle_lightsemissive.sps' };
  bindImportedTextureMaterial(mesh, base, spec, texture, false, false);
  const bound = mesh.material as THREE.MeshPhysicalMaterial;
  assert.equal(bound.emissive.getHexString(), 'ffffff'); assert.equal(bound.emissiveMap, texture); assert.equal(bound.map, texture);
  assert.equal(bound.emissiveIntensity, spec.emissiveIntensity); assert.equal(base.emissive.getHexString(), 'ef4444'); assert.deepEqual(texture.image.data, originalPixels);
  base.emissiveIntensity = 0; bindImportedTextureMaterial(mesh, base, spec, texture, false, false); assert.equal(bound.emissiveIntensity, 0);
  delete mesh.userData.isImportedVehicleMesh; bindImportedTextureMaterial(mesh, base, spec, texture, false, false); assert.equal(bound.emissive.getHexString(), 'ef4444');
});

test('a missing imported texture never falls back to the global body livery', () => {
  const spec = createInitialMaterials().mat_paint_primary;
  const livery = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const base = createThreeMaterialFromSpec(spec, livery, livery, livery);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), base);
  bindImportedTextureMaterial(mesh, base, spec, undefined, false, false);
  assert.equal((mesh.material as THREE.MeshPhysicalMaterial).map, null);
  assert.equal(base.map, livery, 'Another mesh still needs the shared body material');
});

test('native glass uses one thin alpha pass without refractive feedback or opaque shadows and preserves source data', () => {
  const spec = createInitialMaterials().mat_vehglass, geometry = new THREE.BoxGeometry();
  const texture = new THREE.DataTexture(new Uint8Array([20, 40, 60, 128]), 1, 1);
  const base = new THREE.MeshPhysicalMaterial({ transmission: spec.transmission, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, base);
  mesh.userData = { isImportedVehicleMesh: true, authoredShader: 'vehicle_vehglass.sps' };
  const uv = Array.from(geometry.getAttribute('uv').array), pixels = new Uint8Array(texture.image.data!).slice();
  bindImportedTextureMaterial(mesh, base, spec, texture, false, false);
  const material = mesh.material as THREE.MeshPhysicalMaterial;
  assert.equal(material.transmission, 0); assert.equal(material.forceSinglePass, true);
  assert.equal(material.transparent, true); assert.equal(material.depthWrite, false); assert.equal(material.side, THREE.DoubleSide);
  assert.equal(material.opacity, .65); assert.equal(material.roughness, spec.roughness);
  assert.equal(mesh.castShadow, false); assert.equal(mesh.receiveShadow, false);
  assert.equal(material.map, texture); assert.deepEqual(texture.image.data, pixels); assert.deepEqual(Array.from(geometry.getAttribute('uv').array), uv);
  const oldOpacity = material.opacity;
  bindImportedTextureMaterial(mesh, base, { ...spec, transmission: .2 }, texture, false, false);
  assert.ok(material.opacity > oldOpacity, 'Existing transmission control still changes native glass transparency');
  assert.equal(spec.transmission, .78); material.dispose(); base.dispose(); texture.dispose(); geometry.dispose();
});

test('solid and UV diagnostic glass reset depth and avoid refractive offscreen passes', () => {
  const spec = createInitialMaterials().mat_vehglass, texture = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const material = createThreeMaterialFromSpec(spec, texture, texture, texture);
  syncThreeMaterialWithSpec(material, spec, texture, texture, texture, false, 'clay');
  assert.equal(material.transmission, 0); assert.equal(material.depthWrite, true); assert.equal(material.transparent, false);
  syncThreeMaterialWithSpec(material, spec, texture, texture, texture, false, 'uv_checker');
  assert.equal(material.transmission, 0); assert.equal(material.forceSinglePass, true); assert.equal(material.map, texture);
  syncThreeMaterialWithSpec(material, spec, texture, texture, texture, false, 'pbr');
  assert.equal(material.transmission, spec.transmission); assert.equal(material.forceSinglePass, false);
  material.dispose(); texture.dispose();
});

test('native emitter/housing alpha masks discard invisible texels without interpreting paint alpha as a cutout', () => {
  const spec = createInitialMaterials().mat_lights_emissive, base = new THREE.MeshPhysicalMaterial();
  const texture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0, 20, 50, 250, 1]), 2, 1), mesh = new THREE.Mesh(new THREE.BufferGeometry(), base);
  mesh.userData.isImportedVehicleMesh = true;
  for (const shader of ['vehicle_lightsemissive.sps', 'vehicle_interior2.sps', 'vehicle_badges.sps']) {
    mesh.userData.authoredShader = shader; bindImportedTextureMaterial(mesh, base, spec, texture, false, false);
    const alphaTest = (mesh.material as THREE.MeshPhysicalMaterial).alphaTest;
    assert.ok(alphaTest > 0 && alphaTest < 1 / 255, 'Retain the first nonzero authored alpha step');
  }
  mesh.userData.authoredShader = 'vehicle_paint3.sps'; bindImportedTextureMaterial(mesh, base, spec, texture, true, false);
  assert.equal((mesh.material as THREE.MeshPhysicalMaterial).alphaTest, 0);
  assert.deepEqual(Array.from(texture.image.data!), [0, 0, 0, 0, 20, 50, 250, 1]);
  (mesh.material as THREE.Material).dispose(); base.dispose(); mesh.geometry.dispose(); texture.dispose();
});

test('switching native glass, paint, X-Ray and explicit custom physical glass resets render flags', () => {
  const specs = createInitialMaterials(), glass = new THREE.MeshPhysicalMaterial({ transmission: .78, side: THREE.DoubleSide }), paint = new THREE.MeshPhysicalMaterial();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), glass);
  mesh.userData = { isImportedVehicleMesh: true, authoredShader: 'vehicle_vehglass.sps' };
  bindImportedTextureMaterial(mesh, glass, specs.mat_vehglass, undefined, false, true);
  const material = mesh.material as THREE.MeshPhysicalMaterial; assert.equal(material.opacity, .48);
  mesh.userData.authoredShader = 'vehicle_paint1.sps';
  bindImportedTextureMaterial(mesh, paint, specs.mat_paint_primary, undefined, true, false);
  assert.equal(mesh.material, material); assert.equal(material.transmission, 0); assert.equal(material.forceSinglePass, false);
  assert.equal(material.transparent, false); assert.equal(material.depthWrite, true); assert.equal(material.alphaTest, 0);
  assert.equal(mesh.castShadow, true); assert.equal(mesh.receiveShadow, true);
  delete mesh.userData.isImportedVehicleMesh; delete mesh.userData.authoredShader;
  bindImportedTextureMaterial(mesh, glass, specs.mat_vehglass, undefined, false, false);
  assert.equal(material.transmission, .78, 'Explicit custom physical materials remain available');
  material.dispose(); glass.dispose(); paint.dispose(); mesh.geometry.dispose();
});

test('per-mesh materials preserve texture color and follow glass, clearcoat, and x-ray updates', () => {
  const specs = createInitialMaterials();
  const texture = new THREE.Texture();
  const base = new THREE.MeshPhysicalMaterial({ color: '#406080', clearcoat: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), base);
  bindImportedTextureMaterial(mesh, base, specs.mat_paint_primary, texture, true, true);
  const bound = mesh.material as THREE.MeshPhysicalMaterial;
  assert.equal(bound.map, texture);
  assert.equal(bound.color.getHexString(), 'ffffff', 'Diffuse pixels must not be tinted twice');
  assert.equal(bound.opacity, 0.48);
  base.clearcoat = 0.12;
  bindImportedTextureMaterial(mesh, base, specs.mat_paint_primary, texture, true, false);
  assert.equal(mesh.material, bound, 'Reuse the mesh-local material');
  assert.equal(bound.clearcoat, 0.12);
  assert.equal(bound.transparent, false);
  assert.equal(bound.depthWrite, true);
  bindImportedTextureMaterial(mesh, base, { ...specs.mat_paint_primary, shader: 'vehicle_vehglass.sps' }, texture, false, false);
  assert.equal(bound.transparent, true);
  assert.equal(bound.depthWrite, false);
});

test('missing external tire textures use dark rough rubber while supplied diffuse pixels remain untinted', () => {
  const spec = createInitialMaterials().mat_tire_rubber;
  const dummy = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const base = createThreeMaterialFromSpec(spec, dummy, dummy, dummy), mesh = new THREE.Mesh(new THREE.BufferGeometry(), base);
  mesh.userData.authoredShader = 'vehicle_tire.sps';
  bindImportedTextureMaterial(mesh, base, spec, undefined, false, false);
  const material = mesh.material as THREE.MeshPhysicalMaterial;
  assert.equal(material.color.getHexString(), '1c1c1c'); assert.equal(material.map, null);
  assert.equal(material.roughness, .84); assert.equal(material.metalness, .08);
  const texture = new THREE.Texture(); bindImportedTextureMaterial(mesh, base, spec, texture, false, false);
  assert.equal(material.color.getHexString(), 'ffffff'); assert.equal(material.map, texture);
  material.dispose(); base.dispose(); dummy.dispose(); texture.dispose(); mesh.geometry.dispose();
});

test('wheel display hides only wheel assemblies and restores original per-part visibility without asset edits', () => {
  const parts = createInitialParts(), texture = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const nodes = buildProceduralVehicleRig('comet_s2', parts, createInitialMaterials(), texture, texture, texture);
  const part = parts[0], rig = createInitialRigState(), original = structuredClone(parts);
  part.category = 'wheel'; part.boneName = 'wheel_lf';
  const before = structuredClone(parts), geometry = nodes.partMeshes.get(part.id)![0].geometry;
  assert.equal(updateVehicleRigKinematics(nodes, parts, rig, part.id, false, 1 / 60, false), true);
  assert.equal(nodes.partGroups.get(part.id)!.visible, false); assert.deepEqual(parts, before);
  updateVehicleRigKinematics(nodes, parts, rig, part.id, false, 1 / 60, true);
  assert.equal(nodes.partGroups.get(part.id)!.visible, true); assert.equal(nodes.partMeshes.get(part.id)![0].geometry, geometry);
  part.visible = false;
  updateVehicleRigKinematics(nodes, parts, rig, part.id, false, 1 / 60, true);
  assert.equal(nodes.partGroups.get(part.id)!.visible, false);
  Object.assign(part, original[0], { boneName: 'steeringwheel' });
  updateVehicleRigKinematics(nodes, parts, rig, part.id, false, 1 / 60, false);
  assert.equal(nodes.partGroups.get(part.id)!.visible, true, 'Steering wheel must remain visible');
  disposeVehicleScene(nodes); texture.dispose();
});

test('replacing a model releases mesh materials and geometry without disposing shared dictionary textures', () => {
  const texture = new THREE.Texture();
  const material = new THREE.MeshPhysicalMaterial({ map: texture });
  const geometry = new THREE.BoxGeometry();
  const rootGroup = new THREE.Group();
  rootGroup.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  let textureDisposals = 0, materialDisposals = 0, geometryDisposals = 0;
  texture.addEventListener('dispose', () => textureDisposals++);
  material.addEventListener('dispose', () => materialDisposals++);
  geometry.addEventListener('dispose', () => geometryDisposals++);
  disposeVehicleScene({ rootGroup, materialsMap: new Map([['paint', material]]) } as BuiltVehicleSceneNodes);
  assert.equal(materialDisposals, 1);
  assert.equal(geometryDisposals, 1);
  assert.equal(textureDisposals, 0);
});

test('authored decal meshes alpha-blend without hiding paint or writing opaque depth', () => {
  const spec = createInitialMaterials().mat_paint_primary, texture = new THREE.Texture(), base = new THREE.MeshPhysicalMaterial();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), base); mesh.userData.authoredShader = 'vehicle_decal.sps';
  bindImportedTextureMaterial(mesh, base, spec, texture, true, false);
  const actual = mesh.material as THREE.MeshPhysicalMaterial;
  assert.equal(actual.transparent, true); assert.equal(actual.depthWrite, false); assert.equal(actual.polygonOffset, true); assert.equal(actual.opacity, 1);
  mesh.userData.authoredShader = 'vehicle_paint1.sps'; bindImportedTextureMaterial(mesh, base, spec, texture, true, false);
  assert.equal(actual.transparent, false); assert.equal(actual.depthWrite, true); assert.equal(actual.polygonOffset, false);
  actual.dispose(); base.dispose(); mesh.geometry.dispose(); texture.dispose();
});

test('rig motion requests redraws until it settles and an idle scene stops requesting frames', () => {
  const parts = createInitialParts();
  const texture = new THREE.CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement);
  const nodes = buildProceduralVehicleRig('comet_s2', parts, createInitialMaterials(), texture, texture, texture);
  const rig = createInitialRigState();
  assert.equal(updateVehicleRigKinematics(nodes,parts,rig,'Cube',false,1/60),false);
  parts[0].boneName = 'door_dside_f';
  rig.doorLeftAngle = 1;
  assert.equal(updateVehicleRigKinematics(nodes,parts,rig,'Cube',false,1/60),true);
  for (let frame=0;frame<120;frame++) updateVehicleRigKinematics(nodes,parts,rig,'Cube',false,1/60);
  assert.equal(nodes.partGroups.get('Cube')!.rotation.y,1.1);
  assert.equal(updateVehicleRigKinematics(nodes,parts,rig,'Cube',false,1/60),false);
  parts[0].visible = false;
  assert.equal(updateVehicleRigKinematics(nodes,parts,rig,'Cube',false,1/60),true);
  assert.equal(nodes.partGroups.get('Cube')!.visible,false);
  disposeVehicleScene(nodes);
});
