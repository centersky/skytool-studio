import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEmergencyPlayback, stripEmergencyPlaybackFromExport } from './emergencyPlayback.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';
import type { EmergencyLight } from '../utils/emergencyLights.ts';
import { emergencyEmitterRegions, sampleEmergencyEmitterColor } from './emergencyEmitterRegions.ts';

function fixture() {
  const map = new THREE.Texture(), material = new THREE.MeshPhysicalMaterial({ map, transparent: true, opacity: .4, emissiveIntensity: .25, depthWrite: false });
  const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>(new THREE.BoxGeometry(.1, .1, .1), material), body = new THREE.Mesh(new THREE.BoxGeometry(), material);
  mesh.userData.authoredShader = 'vehicle_lightsemissive.sps'; body.userData.authoredShader = 'vehicle_paint1.sps';
  const rootGroup = new THREE.Group(); rootGroup.add(mesh, body);
  const nodes = { rootGroup, partMeshes: new Map([['led', [mesh]], ['body', [body]]]) } as unknown as BuiltVehicleSceneNodes;
  const light: EmergencyLight = { id: 'one', label: 'Siren', kind: 'siren', file: 'carcols.meta', color: '#FF0000', boneNames: ['siren1'], componentIds: [], partIds: ['led', 'body'], confirmed: true, editable: true, mechanisms: [], shared: false, affected: [], playback: { sequencer: 1, bpm: 120, multiples: 1 } };
  return { map, material, mesh, body, nodes, light, cleanup: () => { map.dispose(); material.dispose(); mesh.geometry.dispose(); body.geometry.dispose(); } };
}

test('playback activates only actual emitters, preserves alpha/UV and restores exact materials and resources', () => {
  const f = fixture(), originalUv = f.mesh.geometry.getAttribute('uv').array.slice(), geometry = f.mesh.geometry;
  const playback = createEmergencyPlayback(f.nodes, [f.light], { one: '#0000FF' }, 'flashing');
  try {
    assert.equal(playback.emitterCount, 1); assert.equal(f.body.material, f.material);
    const current = f.mesh.material as THREE.MeshPhysicalMaterial;
    assert.notEqual(current, f.material); assert.equal(current.opacity, .4); assert.equal(current.transparent, true); assert.equal(current.depthWrite, false);
    assert.equal(current.emissive.getHexString(), '0000ff'); assert.equal(current.emissiveIntensity, 3);
    assert.equal(current.map, f.map); assert.equal(playback.originalMaterials.get(current), f.material);
    assert.equal(playback.update(.01), false); assert.equal(playback.update(.5), true); assert.equal(current.emissiveIntensity, 0);
    assert.equal(playback.update(.6), false); assert.equal(f.mesh.geometry, geometry); assert.deepEqual(f.mesh.geometry.getAttribute('uv').array, originalUv);
    f.mesh.visible = false; playback.update(16); assert.equal(playback.update(16.5), false, 'Hidden emitters must not drive identical GPU frames');
    assert.ok(f.mesh.children.every(object => object.userData.emergencyDiagnostic));
    let disposed = 0; current.addEventListener('dispose', () => disposed++);
    playback.dispose(); playback.dispose(); assert.equal(disposed, 1);
    assert.equal(f.mesh.material, f.material); assert.equal(f.mesh.children.length, 0); assert.equal(playback.update(5), false);
  } finally { playback.dispose(); f.cleanup(); }
});

test('steady mode settles without repeated identical frames; unknown configuration retains actual texture colors', () => {
  const f = fixture(), playback = createEmergencyPlayback(f.nodes, [{ ...f.light, kind: 'unsupported', playback: undefined }], {}, 'steady');
  try {
    const current = f.mesh.material as THREE.MeshPhysicalMaterial;
    assert.equal(current.emissiveMap, f.map); assert.equal(current.emissive.getHexString(), 'ffffff');
    assert.equal(playback.update(1), false); assert.equal(playback.update(9), false);
    assert.equal(f.mesh.children.length, 0, 'Unknown colors must not produce invented colored glows');
  } finally { playback.dispose(); f.cleanup(); }
});

test('export clone excludes active glow objects and animated materials without stopping the live vehicle', () => {
  const f = fixture(), playback = createEmergencyPlayback(f.nodes, [f.light], {}, 'steady');
  try {
    const liveMaterial = f.mesh.material, root = f.nodes.rootGroup.clone(true);
    stripEmergencyPlaybackFromExport(root, playback.originalMaterials);
    let diagnostics = 0; root.traverse(object => { if (object.userData.emergencyDiagnostic) diagnostics++; });
    assert.equal(diagnostics, 0); assert.equal((root.children[0] as THREE.Mesh).material, f.material);
    assert.equal(f.mesh.material, liveMaterial); assert.ok(f.mesh.children.length > 0);
    assert.equal((f.mesh.material as THREE.MeshPhysicalMaterial).emissiveIntensity, 3);
  } finally { playback.dispose(); f.cleanup(); }
});

test('texture-only emitters gain mapped-color glow on actual disconnected LED regions, not empty group centers', () => {
  const f = fixture(), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, -.9,0,0, -1,.1,0, 1,0,0, 1.1,0,0, 1,.1,0], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([.1,.5, .1,.5, .1,.5, .9,.5, .9,.5, .9,.5], 2));
  f.mesh.geometry.dispose(); f.mesh.geometry = geometry;
  const texture = new THREE.DataTexture(new Uint8Array([0,0,255,255, 255,0,0,255]), 2, 1); texture.colorSpace = THREE.SRGBColorSpace; f.material.map = texture;
  const regions = emergencyEmitterRegions(f.mesh); assert.equal(regions.length, 2);
  assert.ok(regions.every(region => Math.abs(region.center.x) > .8));
  assert.equal(sampleEmergencyEmitterColor(f.mesh, texture, regions[0])!.getHexString(), '0000ff');
  const playback = createEmergencyPlayback(f.nodes, [{ ...f.light, kind: 'unsupported', playback: undefined }], {}, 'steady', 2);
  try {
    assert.equal((f.mesh.material as THREE.MeshPhysicalMaterial).emissiveIntensity, 6);
    const glows = f.mesh.children.filter(object => object instanceof THREE.Sprite) as THREE.Sprite[];
    assert.equal(glows.length, 2); assert.deepEqual(glows.map(glow => glow.material.color.getHexString()), ['0000ff', 'ff0000']);
    assert.ok(glows.every(glow => glow.material.depthTest && glow.userData.emergencyDiagnostic));
    assert.equal((f.mesh.material as THREE.MeshPhysicalMaterial).emissiveMap, texture);
  } finally { playback.dispose(); texture.dispose(); f.cleanup(); }
});

test('blue META never conceals red authored lamp pixels during playback', () => {
  const f = fixture(), texture = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  texture.colorSpace = THREE.SRGBColorSpace; f.material.map = texture; f.material.emissiveMap = texture;
  const playback = createEmergencyPlayback(f.nodes, [{ ...f.light, color: '#0000FF' }], { one: '#0000FF' }, 'steady');
  try {
    const material = f.mesh.material as THREE.MeshPhysicalMaterial;
    assert.equal(material.emissiveMap, texture); assert.equal(material.emissive.getHexString(), 'ffffff');
    const sprites = f.mesh.children.filter(object => object instanceof THREE.Sprite) as THREE.Sprite[];
    assert.ok(sprites.length > 0); assert.ok(sprites.every(sprite => sprite.material.color.getHexString() === 'ff0000'));
    assert.equal(material.emissiveIntensity, 3);
  } finally { playback.dispose(); texture.dispose(); f.cleanup(); }
});

test('a configured blue siren tints neutral mapped LEDs and their glow while retaining authored red', () => {
  const f = fixture();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, -.9,0,0, -1,.1,0, 1,0,0, 1.1,0,0, 1,.1,0], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([.1,.5, .1,.5, .1,.5, .9,.5, .9,.5, .9,.5], 2));
  f.mesh.geometry.dispose(); f.mesh.geometry = geometry;
  const texture = new THREE.DataTexture(new Uint8Array([255,255,255,255, 255,0,0,255]), 2, 1);
  texture.colorSpace = THREE.SRGBColorSpace; f.material.emissiveMap = texture;
  const playback = createEmergencyPlayback(f.nodes, [{ ...f.light, color: '#0000FF' }], {}, 'steady');
  try {
    const material = f.mesh.material as THREE.MeshPhysicalMaterial;
    assert.equal(material.emissiveMap, texture);
    const shader = {
      uniforms: {}, fragmentShader: '#include <common>\nvoid main() { #include <emissivemap_fragment> }',
    } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    assert.equal(shader.uniforms.skytoolNeutralSirenTint.value.getHexString(), '0000ff');
    assert.match(shader.fragmentShader, /if \(low >= high \* 0\.58\) emissiveColor\.rgb \*= skytoolNeutralSirenTint/);
    const sprites = f.mesh.children.filter(object => object instanceof THREE.Sprite) as THREE.Sprite[];
    assert.deepEqual(sprites.map(sprite => sprite.material.color.getHexString()), ['0000ff', 'ff0000']);
    const lamp = f.mesh.children.find(object => object instanceof THREE.PointLight) as THREE.PointLight;
    assert.equal(lamp.color.getHexString(), '0000ff');
    assert.equal(f.body.material, f.material);
    assert.equal(playback.update(5), false);
  } finally { playback.dispose(); texture.dispose(); f.cleanup(); }
});

test('per-light disable persists in steady inspection and edited intensity leaves original geometry/materials intact', () => {
  const f = fixture();
  const playback = createEmergencyPlayback(f.nodes, [f.light], {}, 'steady', 1, { edits: [{ id: f.light.id, enabled: false, intensity: 4 }] });
  try {
    assert.equal(f.mesh.material.emissiveIntensity, 0);
    assert.equal(playback.update(1), false); assert.equal(playback.update(2), false);
    assert.ok(f.mesh.children.filter(object => object instanceof THREE.PointLight).every(lamp => lamp.intensity === 0));
    playback.dispose(); assert.equal(f.mesh.material, f.material);
    const bright = createEmergencyPlayback(f.nodes, [f.light], {}, 'steady', 1, { edits: [{ id: f.light.id, intensity: 4 }] });
    assert.equal(f.mesh.material.emissiveIntensity, 12); assert.equal(bright.update(2), false);
    bright.dispose(); assert.equal(f.mesh.material, f.material);
  } finally { playback.dispose(); f.cleanup(); }
});
