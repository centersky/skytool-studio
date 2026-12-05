import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Bloom only actual active emitters/coronas; keep body exposure, occlusion and native canvas AA. */
export function createEmergencyBloom(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, options = { strength: 1.25, radius: .45, threshold: .02 }) {
  const size = renderer.getSize(new THREE.Vector2()), composer = new EffectComposer(renderer);
  // Keep composer units physical. Changing its pixel ratio after a 4K capture
  // would first allocate the previous 4K size at the restored 2x desktop ratio.
  composer.setPixelRatio(1);
  composer.setSize(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio());
  composer.renderToScreen = false;
  const renderPass = new RenderPass(scene, camera), bloom = new UnrealBloomPass(size, options.strength, options.radius, options.threshold);
  composer.addPass(renderPass); composer.addPass(bloom);
  const material = new THREE.ShaderMaterial({
    uniforms: { tGlow: { value: null } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
    fragmentShader: `uniform sampler2D tGlow; varying vec2 vUv;
      void main(){ gl_FragColor=vec4(texture2D(tGlow,vUv).rgb,0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false, transparent: true, toneMapped: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const quad = new FullScreenQuad(material), dark = new WeakMap<THREE.Material, THREE.MeshBasicMaterial>(), owned = new Set<THREE.Material>();
  const black = (source: THREE.Material) => {
    let cached = dark.get(source);
    if (!cached) {
      const surface = source as THREE.MeshStandardMaterial;
      cached = new THREE.MeshBasicMaterial({ color: '#000000', map: surface.map || null, alphaMap: surface.alphaMap || null,
        side: source.side, transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest,
        depthWrite: source.depthWrite, polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor, polygonOffsetUnits: source.polygonOffsetUnits });
      dark.set(source, cached); owned.add(cached);
    }
    return cached;
  };
  const render = (emitters: Map<THREE.Material, THREE.Material>, fixtures?: Set<THREE.Material>) => {
    const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>(), hidden: THREE.Object3D[] = [], background = scene.background, fog = scene.fog;
    try {
      scene.background = new THREE.Color('#000000');
      scene.fog = null;
      scene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          saved.set(object, object.material);
          const mask = (source: THREE.Material) => fixtures?.has(source) || emitters.has(source) && (source as THREE.MeshStandardMaterial).emissiveIntensity > 0 ? source : black(source);
          object.material = Array.isArray(object.material) ? object.material.map(mask) : mask(object.material);
        } else if (object instanceof THREE.Line || object instanceof THREE.Points) { if (object.visible) { object.visible = false; hidden.push(object); } }
      });
      composer.render();
    } finally {
      for (const [mesh, original] of saved) mesh.material = original;
      for (const object of hidden) object.visible = true;
      scene.background = background;
      scene.fog = fog;
    }
    renderer.render(scene, camera);
    material.uniforms.tGlow.value = composer.readBuffer.texture;
    const autoClear = renderer.autoClear;
    try { renderer.autoClear = false; quad.render(renderer); } finally { renderer.autoClear = autoClear; }
  };
  return { render, setSize: (width: number, height: number) => {
    composer.setSize(width * renderer.getPixelRatio(), height * renderer.getPixelRatio());
  }, dispose: () => {
    composer.dispose(); renderPass.dispose(); bloom.dispose(); quad.dispose(); material.dispose(); for (const source of owned) source.dispose(); owned.clear();
  } };
}
