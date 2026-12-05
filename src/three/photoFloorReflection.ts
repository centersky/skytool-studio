import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export function reflectionSize(width: number, height: number) {
  const scale = Math.min(.65, 2048 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Actual mirrored scene capture, used as a linear-radiance input to the floor's PBR shader. */
export function createPhotoFloorReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, floor: THREE.Mesh) {
  const source = floor.material as THREE.MeshPhysicalMaterial, originalHook = source.onBeforeCompile, originalKey = source.customProgramCacheKey;
  const reflector = new Reflector(floor.geometry, { textureWidth: 1, textureHeight: 1, multisample: 0, clipBias: .001 });
  const target = reflector.getRenderTarget(); target.texture.generateMipmaps = true; target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const uniforms = { photoFloorMap: { value: target.texture }, photoFloorMatrix: (reflector.material as THREE.ShaderMaterial).uniforms.textureMatrix, photoFloorEnabled: { value: 1 } };
  source.onBeforeCompile = (shader, graphics) => {
    originalHook.call(source, shader, graphics); Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 photoFloorMatrix; varying vec4 vPhotoFloor;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPhotoFloor=photoFloorMatrix*vec4(position,1.0);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D photoFloorMap; uniform float photoFloorEnabled; varying vec4 vPhotoFloor;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if(photoFloorEnabled>0.5 && vPhotoFloor.w>0.0){
          vec2 photoUV=vPhotoFloor.xy/vPhotoFloor.w;
          photoUV+=normal.xy*0.0015;
          if(all(greaterThan(photoUV,vec2(0.0)))&&all(lessThan(photoUV,vec2(1.0)))){
            vec3 floorRadiance=textureLod(photoFloorMap,photoUV,1.0+roughnessFactor*2.0).rgb;
            float grazing=pow(1.0-clamp(abs(dot(normal,normalize(vViewPosition))),0.0,1.0),5.0);
            float fresnel=mix(0.04,0.65,grazing);
            reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,floorRadiance*fresnel,0.7);
          }
        }`);
  };
  source.customProgramCacheKey = () => 'skytool-physical-floor-reflection-v1'; source.needsUpdate = true;
  let width = 0, height = 0, disposed = false;
  const resize = (w: number, h: number) => {
    const next = reflectionSize(w, h);
    if (next.width !== width || next.height !== height) { width = next.width; height = next.height; target.setSize(width, height); }
  };
  const update = (camera: THREE.PerspectiveCamera) => {
    floor.updateWorldMatrix(true, false); camera.updateMatrixWorld();
    uniforms.photoFloorEnabled.value = camera.position.y > floor.position.y + .002 ? 1 : 0;
    if (!uniforms.photoFloorEnabled.value) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()); resize(size.x, size.y);
    reflector.matrixWorld.copy(floor.matrixWorld);
    const visible = floor.visible, renderTarget = renderer.getRenderTarget(), viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4()), scissorTest = renderer.getScissorTest();
    const xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate;
    try {
      floor.visible = false;
      reflector.onBeforeRender(renderer, scene, camera, reflector.geometry, reflector.material as THREE.Material, floor.parent as THREE.Group);
    } finally {
      floor.visible = visible; renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(renderTarget); renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
    }
  };
  return { update, resize, target, dispose: () => {
    if (disposed) return; disposed = true; reflector.dispose();
    source.onBeforeCompile = originalHook; source.customProgramCacheKey = originalKey; source.needsUpdate = true;
  } };
}
