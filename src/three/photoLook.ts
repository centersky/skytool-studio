import * as THREE from 'three';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import type { createPhotoStage } from './photoStage';
import { createPhotoFloorReflection } from './photoFloorReflection';
import { createPhotoOcclusion } from './photoOcclusion';
import { withPhotoStageView } from './photoStageVisibility';
import { photoSubjectBounds } from './photoStudio';

/** Reversible photography polish. Exact authored maps, alpha, UVs and geometry survive. */
export function photoSurfaceMaterial(mesh: THREE.Mesh, source: THREE.Material, target?: THREE.MeshPhysicalMaterial) {
  if (!(source instanceof THREE.MeshPhysicalMaterial)) return null;
  const shader = String(mesh.userData.authoredShader || '').toLowerCase();
  const glass = shader === 'vehicle_vehglass.sps';
  const paint = /^vehicle_paint/.test(shader) || mesh.userData.isLiveryPaint === true && !/decal|glass|light|interior|tire|tyre|emissive/.test(shader);
  if (!paint && !glass) return null;
  const photo = target || source.clone(); photo.copy(source);
  if (paint) {
    photo.clearcoat = Math.max(.95, source.clearcoat); photo.clearcoatRoughness = Math.min(.045, source.clearcoatRoughness);
    photo.roughness = THREE.MathUtils.clamp(source.roughness, .16, .38);
  } else {
    // Keep the established thin alpha-glass path: no screen-space refraction.
    photo.roughness = Math.min(source.roughness, .025); photo.transmission = 0; photo.envMapIntensity = 1.35;
  }
  return photo;
}

/** Also used by regression tests: failures cannot leave temporary render state on assets. */
export function withPhotoSurfaces<T>(nodes: BuiltVehicleSceneNodes | null, getMaterial: (mesh: THREE.Mesh, source: THREE.Material) => THREE.Material | null, draw: () => T): T {
  const saved: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
  try {
    for (const meshes of nodes?.partMeshes.values() || []) for (const mesh of meshes) {
      const original = mesh.material;
      const replace = (source: THREE.Material) => getMaterial(mesh, source) || source;
      mesh.material = Array.isArray(original) ? original.map(replace) : replace(original); saved.push([mesh, original]);
    }
    return draw();
  } finally { for (const [mesh, material] of saved) mesh.material = material; }
}

/** Actual emitter meshes/glows all remain visible; bound only their secondary fill lamps.
 * Eight unrolled physical point-light loops cause long ANGLE shader compilation at 4K.
 */
export function withPhotoLightBudget<T>(scene: THREE.Scene, camera: THREE.Camera, draw: () => T): T {
  const lamps: THREE.PointLight[] = [];
  scene.traverse(object => { if (object instanceof THREE.PointLight && object.userData.emergencyDiagnostic) lamps.push(object); });
  const visibility = lamps.map(light => light.visible);
  const score = (light: THREE.PointLight) => light.intensity / (1 + light.getWorldPosition(new THREE.Vector3()).distanceToSquared(camera.position));
  const selected = new Set(lamps.filter(light => light.visible && light.intensity > 0).sort((a, b) => score(b) - score(a)).slice(0, 2));
  try { lamps.forEach(light => { light.visible = selected.has(light); }); return draw(); }
  finally { lamps.forEach((light, index) => { light.visible = visibility[index]; }); }
}

export function createPhotoLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, stage: ReturnType<typeof createPhotoStage>, editorLights: THREE.Light[], camera: THREE.PerspectiveCamera) {
  const cache = new WeakMap<THREE.Material, THREE.MeshPhysicalMaterial>(), owned = new Set<THREE.Material>();
  let environment: THREE.WebGLRenderTarget | null = null, disposed = false;
  const refresh = () => {
    const probeScene = new THREE.Scene(); probeScene.background = new THREE.Color(stage.color);
    const clone = stage.group.clone(true); probeScene.add(clone);
    // Stage resources are shared only for this synchronous capture; the clone owns none.
    clone.traverse(object => { if (object instanceof THREE.Light) object.castShadow = false; });
    const generator = new THREE.PMREMGenerator(renderer);
    const target = renderer.getRenderTarget(), viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4()), scissorTest = renderer.getScissorTest();
    try {
      const next = generator.fromScene(probeScene, 0, .05, 40, { size: renderer.capabilities.maxTextureSize >= 4096 ? 1024 : 512, position: new THREE.Vector3(0, 1.25, 0) });
      environment?.dispose(); environment = next;
    } finally {
      generator.dispose(); clone.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      probeScene.clear(); renderer.setRenderTarget(target);
      renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
    }
  };
  refresh();
  const floorReflection = stage.reflective ? createPhotoFloorReflection(renderer, scene, stage.floor) : null;
  const occlusion = createPhotoOcclusion(renderer, scene, camera);
  const render = <T>(nodes: BuiltVehicleSceneNodes | null, draw: () => T): T => {
    const previous = { environment: scene.environment, intensity: scene.environmentIntensity, shadows: renderer.shadowMap.enabled, exposure: renderer.toneMappingExposure };
    const visibility = editorLights.map(light => light.visible);
    try {
      scene.environment = environment!.texture; scene.environmentIntensity = .85; renderer.shadowMap.enabled = true; renderer.toneMappingExposure = .98;
      editorLights.forEach(light => { light.visible = false; });
      return withPhotoLightBudget(scene, camera, () => withPhotoSurfaces(nodes, (mesh, source) => {
        const photo = photoSurfaceMaterial(mesh, source, cache.get(source));
        if (photo && !cache.has(source)) { cache.set(source, photo); owned.add(photo); }
        return photo;
      }, () => {
        const subject = nodes ? photoSubjectBounds(nodes).getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 1, 0);
        return withPhotoStageView(stage.group, camera, subject, () => {
          occlusion.update(); floorReflection?.update(camera);
          return occlusion.render(draw);
        });
      }));
    } finally {
      scene.environment = previous.environment; scene.environmentIntensity = previous.intensity; renderer.shadowMap.enabled = previous.shadows; renderer.toneMappingExposure = previous.exposure;
      editorLights.forEach((light, index) => { light.visible = visibility[index]; });
    }
  };
  return { render, refresh, resize: (width: number, height: number) => {
    const ratio = renderer.getPixelRatio(); occlusion.resize(width * ratio, height * ratio); floorReflection?.resize(width * ratio, height * ratio);
  }, dispose: () => {
    if (disposed) return; disposed = true; environment?.dispose(); environment = null;
    occlusion.dispose(); floorReflection?.dispose();
    for (const material of owned) material.dispose(); owned.clear();
  } };
}
