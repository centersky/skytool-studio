import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export function occlusionSize(width: number, height: number) {
  const scale = Math.min(.65, 1600 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Clear panes, cutouts and glows cannot become solid opaque AO blockers. */
export function photoOcclusionParticipant(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh) || object instanceof THREE.Sprite || object.userData.emergencyDiagnostic) return false;
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  return materials.every(material => material instanceof THREE.MeshStandardMaterial && !material.transparent && !material.alphaTest && !(material.emissiveIntensity > 0 && material.emissive.getHex() !== 0));
}

export function withOcclusionParticipants<T>(scene: THREE.Scene, draw: () => T): T {
  const saved: Array<[THREE.Object3D, boolean]> = [];
  scene.traverse(object => {
    if ((object instanceof THREE.Mesh || object instanceof THREE.Sprite) && !photoOcclusionParticipant(object)) { saved.push([object, object.visible]); object.visible = false; }
  });
  try { return draw(); } finally { for (const [object, visible] of saved) object.visible = visible; }
}

export function createPhotoOcclusion(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const pass = new GTAOPass(scene, camera, 1, 1); pass.output = GTAOPass.OUTPUT.Off;
  pass.updateGtaoMaterial({ radius: .32, distanceExponent: 1.8, thickness: .4, distanceFallOff: 1.2, scale: 1 });
  pass.updatePdMaterial({ radius: 5, samples: 16, depthPhi: 3, normalPhi: 5 });
  const uniforms = { photoAOMap: { value: pass.gtaoMap }, photoAOResolution: { value: new THREE.Vector2() } };
  const clones = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>(), owned = new Set<THREE.Material>();
  let width = 0, height = 0, disposed = false;
  const resize = (w: number, h: number) => {
    uniforms.photoAOResolution.value.set(w, h); const next = occlusionSize(w, h);
    if (next.width !== width || next.height !== height) { width = next.width; height = next.height; pass.setSize(width, height); }
  };
  const update = () => {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()); resize(size.x, size.y);
    const target = renderer.getRenderTarget(), viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4()), scissorTest = renderer.getScissorTest(), override = scene.overrideMaterial;
    const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    try { withOcclusionParticipants(scene, () => pass.render(renderer, pass.gtaoRenderTarget, pass.gtaoRenderTarget, 0, false)); }
    finally {
      scene.overrideMaterial = override; renderer.autoClear = autoClear; renderer.setClearColor(clear, alpha);
      renderer.setRenderTarget(target); renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
    }
  };
  const render = <T>(draw: () => T): T => {
    const saved: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
    try {
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh) || object.userData.emergencyDiagnostic || /light|emissive/.test(String(object.userData.authoredShader || ''))) return;
        const original = object.material;
        const material = (source: THREE.Material): THREE.Material => {
          if (!(source instanceof THREE.MeshStandardMaterial) || source.transparent || source.emissiveIntensity > 0 && source.emissive.getHex() !== 0) return source;
          let clone = clones.get(source);
          if (!clone) {
            clone = source.clone(); clones.set(source, clone); owned.add(clone);
            clone.onBeforeCompile = (shader, graphics) => {
              source.onBeforeCompile(shader, graphics); Object.assign(shader.uniforms, uniforms);
              shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D photoAOMap; uniform vec2 photoAOResolution;')
                .replace('#include <aomap_fragment>', `#include <aomap_fragment>
                  float geometryAO=mix(1.0,texture2D(photoAOMap,gl_FragCoord.xy/photoAOResolution).r,0.8);
                  reflectedLight.indirectDiffuse*=geometryAO;
                  reflectedLight.directDiffuse*=mix(1.0,geometryAO,0.35);
                  reflectedLight.indirectSpecular*=mix(1.0,geometryAO,roughnessFactor);`);
            };
            clone.customProgramCacheKey = () => `${source.customProgramCacheKey()}:skytool-indirect-gtao-v1`;
          }
          clone.copy(source); return clone;
        };
        object.material = Array.isArray(original) ? original.map(material) : material(original); saved.push([object, original]);
      });
      return draw();
    } finally { for (const [mesh, material] of saved) mesh.material = material; }
  };
  return { update, render, resize, target: pass.pdRenderTarget, dispose: () => {
    if (disposed) return; disposed = true; pass.dispose(); pass.gtaoMaterial.dispose();
    for (const material of owned) material.dispose(); owned.clear();
  } };
}
