import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPhotoStage, fitPhotoCamera, photoSubjectBounds, renderPhotoSnapshot, withoutPhotoHelpers } from './photoStudio.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';
import { updateSollumzCollisionAndSkeletonOverlays } from './vehicleBuilder.ts';
import type { VehiclePartSpec } from '../utils/rageFormats.ts';
import { photoSurfaceMaterial, withPhotoSurfaces, withPhotoLightBudget } from './photoLook.ts';
import { detailingSurfacePixels } from './photoStage.ts';
import { createPhotoFloorReflection, reflectionSize } from './photoFloorReflection.ts';
import { photoOcclusionParticipant, withOcclusionParticipants, occlusionSize } from './photoOcclusion.ts';
import { withPhotoStageView } from './photoStageVisibility.ts';
import type { PhotoView } from '../utils/photoStudio.ts';

test('photo fill-light budget keeps emitter surfaces/glows and restores original lamp state on failure', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), lamps = Array.from({ length: 8 }, (_, index) => {
    const light = new THREE.PointLight('#0000FF', 1); light.position.x = index; light.userData.emergencyDiagnostic = true; scene.add(light); return light;
  });
  const glow = new THREE.Sprite(); glow.userData.emergencyDiagnostic = true; scene.add(glow); lamps[7].visible = false;
  const previous = lamps.map(light => light.visible);
  assert.throws(() => withPhotoLightBudget(scene, camera, () => { assert.equal(lamps.filter(light => light.visible).length, 2); assert.equal(glow.visible, true); throw Error('draw failure'); }), /draw failure/);
  assert.deepEqual(lamps.map(light => light.visible), previous); assert.ok(lamps.every(light => light.intensity === 1));
});

test('luxury stage has exactly three connected diamonds and bevelled cabinets', () => {
  const stage = createPhotoStage('garage'), fixtures: THREE.Object3D[] = [];
  stage.group.traverse(child => { if (child.userData.photoFixture) fixtures.push(child); });
  assert.equal(fixtures.length, 3); assert.ok(fixtures.every(fixture => fixture.children.length === 4));
  const drawer = stage.group.getObjectByName('tool_drawer') as THREE.Mesh;
  assert.ok(drawer.geometry.getAttribute('position').count > 24);
  assert.ok(stage.group.getObjectByName('under_cabinet_diffuser')); stage.dispose();
});

test('AO uses actual opaque surfaces and restores transparent/masked/emitter visibility after failure', () => {
  const opaque = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ transparent: true }));
  const cutout = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ alphaTest: .01 }));
  const light = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ emissive: '#0000FF', emissiveIntensity: 2 }));
  const fixture = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  const scene = new THREE.Scene(); scene.add(opaque, glass, cutout, light, fixture); cutout.visible = false;
  assert.equal(photoOcclusionParticipant(opaque), true); assert.equal(photoOcclusionParticipant(glass), false);
  assert.throws(() => withOcclusionParticipants(scene, () => {
    assert.equal(opaque.visible, true); assert.ok([glass, cutout, light, fixture].every(object => !object.visible)); throw Error('prepass failure');
  }), /prepass failure/);
  assert.ok([opaque, glass, light, fixture].every(object => object.visible)); assert.equal(cutout.visible, false);
  for (const size of [reflectionSize(4800, 2700), occlusionSize(4800, 2700)]) assert.ok(size.width <= 2048 && Math.abs(size.width / size.height - 16 / 9) < .002);
});

test('floor reflection injects actual projected radiance into PBR and disposes only its targets/hooks', () => {
  const stage = createPhotoStage('garage'), source = stage.floor.material as THREE.MeshPhysicalMaterial;
  const hook = source.onBeforeCompile, key = source.customProgramCacheKey;
  const reflection = createPhotoFloorReflection({} as THREE.WebGLRenderer, new THREE.Scene(), stage.floor);
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <aomap_fragment>' };
  source.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.match(shader.vertexShader, /photoFloorMatrix/); assert.match(shader.fragmentShader, /reflectedLight.indirectSpecular/);
  assert.match(shader.fragmentShader, /textureLod\(photoFloorMap/); assert.ok('photoFloorMap' in shader.uniforms);
  let disposed = 0, sourceDisposed = 0; reflection.target.addEventListener('dispose', () => disposed++); stage.floor.geometry.addEventListener('dispose', () => sourceDisposed++);
  reflection.dispose(); reflection.dispose(); assert.equal(disposed, 1); assert.equal(sourceDisposed, 0);
  assert.equal(source.onBeforeCompile, hook); assert.equal(source.customProgramCacheKey, key); stage.dispose();
});

test('detailing garage provides real ceiling/wall fixtures, furniture and linear relief maps', () => {
  const stage = createPhotoStage('garage');
  const ceiling = stage.group.getObjectByName('honeycomb_ceiling_leds') as THREE.InstancedMesh;
  assert.ok(ceiling.isInstancedMesh && ceiling.count > 80);
  assert.ok(stage.group.getObjectByName('wall_diamond_led'));
  assert.ok(stage.group.getObjectByName('white_service_door')); assert.ok(stage.group.getObjectByName('tool_drawer'));
  const floor = stage.group.getObjectByName('photo_grating_floor') as THREE.Mesh;
  assert.equal((floor.material as THREE.MeshStandardMaterial).map!.colorSpace, THREE.SRGBColorSpace);
  assert.equal((floor.material as THREE.MeshStandardMaterial).bumpMap!.colorSpace, THREE.NoColorSpace);
  assert.deepEqual(detailingSurfacePixels('floor', 32), detailingSurfacePixels('floor', 32));
  assert.notDeepEqual(detailingSurfacePixels('floor', 32).color, detailingSurfacePixels('wall', 32).color);
  stage.dispose();
});

test('photo polish is draw-only, keeps exact maps/alpha and excludes rubber/equipment/emitter materials', () => {
  const map = new THREE.DataTexture(new Uint8Array([230, 30, 40, 128]), 1, 1);
  const paint = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ map, clearcoat: .35, clearcoatRoughness: .1, roughness: .35 }));
  paint.userData.authoredShader = 'vehicle_paint3.sps';
  const glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ map, transparent: true, opacity: .65, roughness: .1, depthWrite: false })); glass.userData.authoredShader = 'vehicle_vehglass.sps';
  const rubber = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ map, roughness: .84 })); rubber.userData.authoredShader = 'vehicle_tire.sps';
  const emitter = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ emissive: '#0000FF' })); emitter.userData.authoredShader = 'vehicle_lightsemissive.sps';
  const originals = [paint.material, glass.material, rubber.material, emitter.material];
  const nodes = { partMeshes: new Map([['body', [paint, glass, rubber, emitter]]]) } as unknown as BuiltVehicleSceneNodes;
  const clones: THREE.Material[] = [];
  assert.throws(() => withPhotoSurfaces(nodes, (mesh, source) => { const photo = photoSurfaceMaterial(mesh, source); if (photo) clones.push(photo); return photo; }, () => {
    assert.notEqual(paint.material, originals[0]); assert.equal(paint.material.map, map); assert.ok(paint.material.clearcoat >= .95);
    assert.equal(glass.material.map, map); assert.equal(glass.material.opacity, .65); assert.equal(glass.material.transmission, 0);
    assert.equal(rubber.material, originals[2]); assert.equal(emitter.material, originals[3]);
    throw new Error('render failure');
  }), /render failure/);
  assert.deepEqual([paint.material, glass.material, rubber.material, emitter.material], originals);
  assert.equal(paint.material.clearcoat, .35); assert.deepEqual(Array.from(map.image.data!), [230, 30, 40, 128]);
  clones.forEach(clone => clone.dispose()); map.dispose();
});

test('photo framing fits actual offset bounds at every aspect and leaves geometry intact', () => {
  const rootGroup = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 6));
  mesh.position.set(7, 4, -2); rootGroup.add(mesh); rootGroup.rotation.y = .37;
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100)); hidden.visible = false; rootGroup.add(hidden);
  const nodes = { rootGroup, partMeshes: new Map([['body', [mesh]], ['hidden', [hidden]]]) } as unknown as BuiltVehicleSceneNodes;
  const vertices = mesh.geometry.getAttribute('position').array.slice(), bounds = photoSubjectBounds(nodes);
  assert.ok(bounds.getSize(new THREE.Vector3()).length() < 10);
  assert.ok(photoSubjectBounds(nodes, 'missing').isEmpty());
  for (const aspect of [16 / 9, 1, 3 / 4]) for (const view of ['front-quarter', 'rear-quarter', 'front-left-quarter', 'rear-left-quarter', 'front', 'rear', 'side', 'left', 'detail'] as const) {
    const camera = new THREE.PerspectiveCamera(42, aspect, .1, 150);
    const target = fitPhotoCamera(camera, bounds, view); assert.deepEqual(target, bounds.getCenter(new THREE.Vector3()));
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      const ndc = new THREE.Vector3(x, y, z).project(camera);
      assert.ok(Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z > -1 && ndc.z < 1, `${view}/${aspect} crops actual geometry`);
    }
  }
  assert.deepEqual(mesh.geometry.getAttribute('position').array, vertices);
  mesh.geometry.dispose(); hidden.geometry.dispose();
});

test('photo room cutaways clear the full vehicle silhouette at every preset/aspect and 360-degree camera orbit', () => {
  const bounds = new THREE.Box3(new THREE.Vector3(-1, 0, -2.8), new THREE.Vector3(1, 2, 2.8)), center = bounds.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(42, 16 / 9);
  const check = (stage: ReturnType<typeof createPhotoStage>, label: string) => withPhotoStageView(stage.group, camera, center, () => {
    const meshes: THREE.Object3D[] = []; stage.group.traverseVisible(object => { if (object instanceof THREE.Mesh) meshes.push(object); });
    for (const x of [-1, 0, 1]) for (const y of [.2, 1, 1.9]) for (const z of [-2.8, 0, 2.8]) {
      const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(x, y, z).sub(camera.position).normalize());
      const entry = ray.ray.intersectBox(bounds, new THREE.Vector3()); if (!entry) continue;
      const obstruction = ray.intersectObjects(meshes, false).find(hit => hit.distance < camera.position.distanceTo(entry) - .01);
      assert.equal(obstruction?.object.name, undefined, `${label}: ${obstruction?.object.name} hides the actual vehicle envelope`);
    }
  });
  for (const background of ['garage', 'studio'] as const) {
    const stage = createPhotoStage(background); stage.group.updateMatrixWorld(true);
    if (background === 'garage') {
      fitPhotoCamera(camera, bounds, 'rear');
      assert.ok(new THREE.Raycaster(camera.position, center.clone().sub(camera.position).normalize()).intersectObject(stage.group, true).some(hit => hit.distance < camera.position.distanceTo(center)), 'Exercise the original rear-camera obstruction');
    }
    for (const aspect of [16 / 9, 1, 3 / 4]) for (const view of ['front-quarter', 'rear-quarter', 'front-left-quarter', 'rear-left-quarter', 'front', 'rear', 'side', 'left', 'detail'] as PhotoView[]) {
      camera.aspect = aspect; fitPhotoCamera(camera, bounds, view); check(stage, `${background}/${aspect}/${view}`);
      assert.equal(camera.fov, 32);
    }
    for (const radius of [4, 9]) for (const height of [.25, 1.8, 5]) for (let angle = 0; angle < 360; angle += 30) {
      camera.position.set(Math.sin(THREE.MathUtils.degToRad(angle)) * radius, height, Math.cos(THREE.MathUtils.degToRad(angle)) * radius);
      camera.lookAt(center); camera.updateMatrixWorld(); check(stage, `${background}/orbit ${angle}/${radius}/${height}`);
    }
    assert.ok(stage.group.children.every(child => child.visible)); stage.dispose();
  }
});

test('cutaway includes furnishings/ceiling, preserves full-room probes and restores transformed/pre-hidden room state on failure', () => {
  const stage = createPhotoStage('garage'), camera = new THREE.PerspectiveCamera();
  const left = stage.group.getObjectByName('photo_left_wall_set')!; left.visible = false;
  stage.group.position.set(4, 2, -7); stage.group.rotation.y = .6; stage.group.updateMatrixWorld(true);
  const subject = stage.group.localToWorld(new THREE.Vector3(0, 1, 0));
  camera.position.copy(stage.group.localToWorld(new THREE.Vector3(6, 5, -9))); camera.lookAt(subject);
  assert.throws(() => withPhotoStageView(stage.group, camera, subject, () => {
    const visible: string[] = []; stage.group.traverseVisible(object => visible.push(object.name));
    assert.ok(!visible.includes('tool_drawer') && !visible.includes('tall_tool_cabinet') && !visible.includes('honeycomb_ceiling_leds') && !visible.includes('tool_trolley'));
    assert.ok(visible.includes('photo_grating_floor')); throw new Error('capture failed');
  }), /capture failed/);
  assert.equal(left.visible, false);
  assert.ok(['photo_back_wall_set', 'photo_right_wall_set', 'photo_ceiling_set'].every(name => stage.group.getObjectByName(name)!.visible));
  assert.ok(stage.group.clone(true).getObjectByName('tool_drawer')!.parent!.visible, 'Environment probe keeps the original complete rear set');
  stage.dispose();
});

test('rear wall and furnishings switch together at the camera boundary without persisting a hidden room', () => {
  const stage = createPhotoStage('garage'), camera = new THREE.PerspectiveCamera(), subject = new THREE.Vector3(0, 1, 0);
  const back = stage.group.getObjectByName('photo_back_wall_set')!;
  for (const [z, visible] of [[-4.799, true], [-4.801, false], [-4.799, true]] as const) {
    camera.position.set(0, 1.5, z); camera.lookAt(subject);
    withPhotoStageView(stage.group, camera, subject, () => assert.equal(back.visible, visible));
    assert.equal(back.visible, true);
  }
  const rear = stage.group.getObjectByName('rear_photo_softbox') as THREE.RectAreaLight;
  assert.ok(rear.isRectAreaLight && rear.intensity > 0);
  const floor = stage.floor.material as THREE.MeshPhysicalMaterial;
  assert.equal(floor.roughnessMap!.colorSpace, THREE.NoColorSpace);
  stage.dispose();
});

test('photo stages own their resources and disposing never touches a vehicle sibling', () => {
  for (const background of ['garage', 'studio'] as const) {
    const scene = new THREE.Scene(), vehicle = new THREE.Mesh(new THREE.BoxGeometry()); scene.add(vehicle);
    const stage = createPhotoStage(background); scene.add(stage.group); stage.setLight(1.5);
    let disposed = 0, vehicleDisposals = 0; const geometries = new Set<THREE.BufferGeometry>();
    stage.group.traverse(object => { if (object instanceof THREE.Mesh) geometries.add(object.geometry); });
    for (const geometry of geometries) geometry.addEventListener('dispose', () => disposed++);
    vehicle.geometry.addEventListener('dispose', () => vehicleDisposals++);
    assert.ok(geometries.size >= 3); stage.dispose(); stage.dispose();
    assert.equal(disposed, geometries.size); assert.equal(vehicleDisposals, 0); assert.equal(vehicle.parent, scene);
    assert.equal(stage.group.parent, null); vehicle.geometry.dispose();
  }
});

test('photo helper exclusion is reversible on render failure and retains real emergency glows', () => {
  const scene = new THREE.Scene(), selection = new THREE.Mesh(), line = new THREE.Line(), glow = new THREE.Sprite(), overlay = new THREE.Mesh();
  overlay.userData.editorOverlay = true; glow.userData.emergencyDiagnostic = true;
  scene.add(selection, line, glow, overlay); line.visible = false;
  assert.throws(() => withoutPhotoHelpers(scene, [selection], () => {
    assert.equal(selection.visible, false); assert.equal(overlay.visible, false); assert.equal(glow.visible, true);
    throw new Error('GPU failure');
  }), /GPU failure/);
  assert.equal(selection.visible, true); assert.equal(overlay.visible, true); assert.equal(line.visible, false);
});

test('mode switching disposes replaced selection/collision/bone helpers, preserving source mesh resources', () => {
  const rootGroup = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4)), group = new THREE.Group();
  rootGroup.add(group); group.add(mesh); mesh.updateMatrixWorld();
  const nodes = { rootGroup, partMeshes: new Map([['body', [mesh]]]), partGroups: new Map([['body', group]]) } as unknown as BuiltVehicleSceneNodes;
  const parts = [{ id: 'body', boneName: 'chassis', visible: true }] as VehiclePartSpec[];
  let sourceDisposals = 0; mesh.geometry.addEventListener('dispose', () => sourceDisposals++);
  (mesh.material as THREE.Material).addEventListener('dispose', () => sourceDisposals++);
  updateSollumzCollisionAndSkeletonOverlays(nodes, parts, 'body', true, true, true);
  const resources = new Set<THREE.BufferGeometry | THREE.Material>();
  rootGroup.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
      if (object === mesh) return;
      resources.add(object.geometry); for (const material of Array.isArray(object.material) ? object.material : [object.material]) resources.add(material);
    }
  });
  let disposed = 0; for (const resource of resources) resource.addEventListener('dispose', () => disposed++);
  updateSollumzCollisionAndSkeletonOverlays(nodes, parts, 'body', false, false, false);
  assert.ok(resources.size > 4); assert.equal(disposed, resources.size); assert.equal(sourceDisposals, 0);
  assert.equal(mesh.parent, group); assert.deepEqual(rootGroup.children, [group]);
});

test('PNG capture restores all live renderer state after success and drawing/snapshot failures', () => {
  for (const failure of ['none', 'draw', 'snapshot', 'lost-on-draw']) {
    let lost = false;
    let size = new THREE.Vector2(800, 450), ratio = 2, viewport = new THREE.Vector4(3, 4, 790, 440), scissor = new THREE.Vector4(5, 6, 780, 430), scissorTest = true;
    const originalTarget = new THREE.WebGLRenderTarget(8, 8); let target: THREE.WebGLRenderTarget | null = originalTarget;
    const renderer = {
      capabilities: { maxTextureSize: 4096 }, getContext: () => ({ MAX_RENDERBUFFER_SIZE: 1, getParameter: () => 4096, isContextLost: () => lost }),
      getSize: (out: THREE.Vector2) => out.copy(size), getPixelRatio: () => ratio,
      getViewport: (out: THREE.Vector4) => out.copy(viewport), getScissor: (out: THREE.Vector4) => out.copy(scissor),
      getScissorTest: () => scissorTest, getRenderTarget: () => target,
      setRenderTarget: (value: THREE.WebGLRenderTarget | null) => { target = value; }, setPixelRatio: (value: number) => { ratio = value; },
      setSize: (w: number, h: number) => { size.set(w, h); },
      setViewport: (x: number | THREE.Vector4, y: number, z: number, w: number) => { viewport = x instanceof THREE.Vector4 ? x.clone() : new THREE.Vector4(x, y, z, w); },
      setScissor: (value: THREE.Vector4) => { scissor = value.clone(); }, setScissorTest: (value: boolean) => { scissorTest = value; },
    } as unknown as THREE.WebGLRenderer;
    const camera = new THREE.PerspectiveCamera(42, 800 / 450), resizes: number[][] = [];
    const capture = () => renderPhotoSnapshot(renderer, camera, 3840, 3840, () => {
      assert.equal(ratio, 1); assert.deepEqual(size.toArray(), [3840, 3840]); assert.equal(camera.aspect, 1);
      if (failure === 'draw') throw new Error('draw failed');
      if (failure === 'lost-on-draw') lost = true;
    }, () => { if (failure === 'snapshot') throw new Error('snapshot failed'); return 'pixels'; }, (w, h) => resizes.push([w, h]));
    if (failure === 'none') assert.equal(capture(), 'pixels'); else assert.throws(capture, /failed|lost/);
    lost = false;
    assert.equal(ratio, 2); assert.deepEqual(size.toArray(), [800, 450]); assert.equal(camera.aspect, 800 / 450);
    assert.equal(target, originalTarget); assert.deepEqual(viewport.toArray(), [3, 4, 790, 440]);
    assert.deepEqual(scissor.toArray(), [5, 6, 780, 430]); assert.equal(scissorTest, true);
    assert.deepEqual(resizes, [[3840, 3840], [800, 450]]);
    assert.throws(() => renderPhotoSnapshot(renderer, camera, 5000, 5000, () => {}, () => {}, () => {}), /GPU limit/);
    assert.deepEqual(size.toArray(), [800, 450]); originalTarget.dispose();
  }
});
