import * as THREE from 'three';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import { isEmergencyEmissiveShader, type EmergencyLight } from '../utils/emergencyLights';
import { emergencyFlashLevel, emergencyPlaybackLights, type EmergencyPlaybackMode } from '../utils/emergencyPlayback';
import { emergencyEmitterRegions, sampleEmergencyEmitterColor } from './emergencyEmitterRegions';
import { effectiveEmergencyPlayback, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from '../utils/emergencyConfiguration';

// Compare linear RGB in the lamp sample and in the emissive texture shader.
const NEUTRAL_EMISSION_RATIO = 0.58;

function tintNeutralEmission(material: THREE.MeshStandardMaterial, tint: THREE.Color) {
  const emissiveMapChunk = THREE.ShaderChunk.emissivemap_fragment.replace(
    'totalEmissiveRadiance *= emissiveColor.rgb;',
    `float high = max(emissiveColor.r, max(emissiveColor.g, emissiveColor.b));
    float low = min(emissiveColor.r, min(emissiveColor.g, emissiveColor.b));
    if (low >= high * ${NEUTRAL_EMISSION_RATIO}) emissiveColor.rgb *= skytoolNeutralSirenTint;
    totalEmissiveRadiance *= emissiveColor.rgb;`
  );
  material.onBeforeCompile = shader => {
    shader.uniforms.skytoolNeutralSirenTint = { value: tint };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 skytoolNeutralSirenTint;')
      .replace('#include <emissivemap_fragment>', emissiveMapChunk);
  };
  material.customProgramCacheKey = () => 'skytool-neutral-siren-emission';
}

function coronaTexture(): THREE.DataTexture {
  const size = 32, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const at = (y * size + x) * 4;
    pixels.set([255, 255, 255, Math.round(255 * Math.exp(-9 * radius * radius) * Math.max(0, 1 - radius) ** 2)], at);
  }
  const texture = new THREE.DataTexture(pixels, size, size); texture.needsUpdate = true;
  return texture;
}

export function createEmergencyPlayback(nodes: BuiltVehicleSceneNodes, lights: EmergencyLight[], edits: Record<string, string>, mode: EmergencyPlaybackMode, strength = 1, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS) {
  const gain = Number.isFinite(strength) ? Math.min(6, Math.max(.5, strength)) : 1;
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const originalTransforms = new Map<THREE.Mesh, { position: THREE.Vector3; scale: THREE.Vector3 }>();
  const originalMaterials = new Map<THREE.Material, THREE.Material>();
  const materials: THREE.Material[] = [], objects: THREE.Object3D[] = [];
  const channels: Array<{ mesh: THREE.Mesh; lights: EmergencyLight[]; materials: THREE.MeshStandardMaterial[];
    neutralTint?: THREE.Color; glows: Array<{ sprite: THREE.Sprite; lamp?: THREE.PointLight; sampled?: THREE.Color }>;
    scaleExpand?: { factor: number; center: THREE.Vector3; origPosition: THREE.Vector3; origScale: THREE.Vector3 };
    previous: string }> = [];
  let lightCount = 0;
  const bindings = new Map<THREE.Mesh, EmergencyLight[]>();
  for (const light of emergencyPlaybackLights(lights)) for (const part of light.partIds || []) for (const mesh of nodes.partMeshes.get(part) || []) {
    if (!isEmergencyEmissiveShader(mesh.userData.authoredShader || '')) continue;
    const group = bindings.get(mesh) || []; group.push(light); bindings.set(mesh, group);
  }
  // Compute union bounding boxes per boneName so multi-mesh sirens (e.g. left + right grill pods on one siren bone)
  // expand around the exact shared bone pivot C rather than each sub-mesh's individual center.
  const boneUnionBoxes = new Map<string, THREE.Box3>();
  for (const [mesh] of bindings) {
    const boneKey = typeof mesh.userData.boneName === 'string' ? mesh.userData.boneName.toLowerCase() : '';
    const posAttr = mesh.geometry.getAttribute('position');
    if (!boneKey || !posAttr || posAttr.count === 0) continue;
    const box = new THREE.Box3().setFromBufferAttribute(posAttr as THREE.BufferAttribute);
    const existing = boneUnionBoxes.get(boneKey);
    if (existing) existing.union(box); else boneUnionBoxes.set(boneKey, box);
  }
  const texture = bindings.size ? coronaTexture() : null;
  for (const [mesh, candidates] of bindings) {
    const configured = candidates.filter(light => light.kind === 'siren');
    const bound = configured.length ? configured : candidates;
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const clones = source.map(base => {
      if (!(base instanceof THREE.MeshStandardMaterial)) return base;
      const material = base.clone(); materials.push(material); originalMaterials.set(material, base); return material;
    });
    const emissive = clones.filter((material): material is THREE.MeshStandardMaterial => material instanceof THREE.MeshStandardMaterial);
    if (!emissive.length) continue;
    originals.set(mesh, mesh.material); mesh.material = Array.isArray(mesh.material) ? clones : clones[0];

    // Detect Non-ELS scale-hidden siren mesh (shrunk to 1/scaleFactor in native YFT, expands to 1:1 around shared bone pivot when ON).
    const maxScaleFactor = Math.max(1, ...bound.map(l => l.playback?.scaleFactor ?? 1));
    let scaleExpand: { factor: number; center: THREE.Vector3; origPosition: THREE.Vector3; origScale: THREE.Vector3 } | undefined;
    const posAttr = mesh.geometry.getAttribute('position');
    if (maxScaleFactor > 1 && posAttr && posAttr.count > 0) {
      const boneKey = typeof mesh.userData.boneName === 'string' ? mesh.userData.boneName.toLowerCase() : '';
      const box = (boneKey && boneUnionBoxes.get(boneKey)) || new THREE.Box3().setFromBufferAttribute(posAttr as THREE.BufferAttribute);
      const span = box.getSize(new THREE.Vector3()).length();
      if (span > 0 && span < 0.15) {
        const origPosition = mesh.position.clone();
        const origScale = mesh.scale.clone();
        originalTransforms.set(mesh, { position: origPosition, scale: origScale });
        scaleExpand = { factor: maxScaleFactor, center: box.getCenter(new THREE.Vector3()), origPosition, origScale };
      }
    }

    // Unknown configuration uses its actual authored texture colors; never invent a red/blue assignment.
    const knownColor = bound.some(light => light.kind !== 'unsupported');
    const neutralTint = configured.length ? new THREE.Color() : undefined;
    for (const material of emissive) {
      const map = material.emissiveMap || material.map;
      material.emissiveMap = map?.image || !knownColor ? map : null;
      if (neutralTint && material.emissiveMap?.image) tintNeutralEmission(material, neutralTint);
      material.needsUpdate = true;
    }
    const glows: Array<{ sprite: THREE.Sprite; lamp?: THREE.PointLight; sampled?: THREE.Color }> = [];
    const glowHost = scaleExpand && mesh.parent ? mesh.parent : mesh;
    if (scaleExpand) mesh.updateMatrix();
    let channelLampAssigned = false;
    for (const region of emergencyEmitterRegions(mesh)) {
      const sampled = sampleEmergencyEmitterColor(mesh, emissive[0].emissiveMap || emissive[0].map, region);
      if (!knownColor && !sampled) continue;
      const effectiveSpan = scaleExpand ? region.span * scaleExpand.factor : region.span;
      const expandedLocalCenter = scaleExpand
        ? scaleExpand.center.clone().addScaledVector(region.center.clone().sub(scaleExpand.center), scaleExpand.factor)
        : region.center;
      const glowPos = glowHost === mesh ? expandedLocalCenter : expandedLocalCenter.clone().applyMatrix4(mesh.matrix);
      const material = new THREE.SpriteMaterial({ map: texture, color: '#FFFFFF', transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, toneMapped: false });
      materials.push(material); const glow = new THREE.Sprite(material); glow.position.copy(glowPos); glow.scale.setScalar(Math.max(.14, Math.min(.45, effectiveSpan * 1.5)) * Math.sqrt(gain));
      glow.userData.emergencyDiagnostic = true; glow.raycast = () => {}; glowHost.add(glow); objects.push(glow);
      let lamp: THREE.PointLight | undefined;
      if (!channelLampAssigned && lightCount < 12) {
        lamp = new THREE.PointLight('#FFFFFF', 0, 2.2, 2); lamp.position.copy(glowPos); lamp.castShadow = false;
        lamp.userData.emergencyDiagnostic = true; glowHost.add(lamp); objects.push(lamp);
        lightCount++;
        channelLampAssigned = true;
      }
      glows.push({ sprite: glow, lamp, sampled: sampled || undefined });
    }
    channels.push({ mesh, lights: bound, materials: emissive, neutralTint, glows, scaleExpand, previous: '' });
  }
  let disposed = false;
  const update = (elapsed: number): boolean => {
    if (disposed) return false;
    let changed = false;
    for (const channel of channels) {
      let visible = true;
      for (let object: THREE.Object3D | null = channel.mesh; object; object = object.parent) if (!object.visible) { visible = false; break; }
      const active = visible ? channel.lights.filter(light => emergencyFlashLevel(light, elapsed, mode, controls)) : [];
      const colored = active.find(light => light.kind !== 'unsupported');
      const color = colored ? edits[colored.id] || colored.color : '#FFFFFF';
      const intensity = active.length ? Math.max(...active.map(light => Math.min(8, effectiveEmergencyPlayback(light, controls)?.intensity ?? 1))) : 0;
      const signature = `${intensity}:${color}`; if (channel.previous === signature) continue;
      channel.previous = signature; changed = true;
      if (channel.scaleExpand) {
        const { factor, center, origPosition, origScale } = channel.scaleExpand;
        if (intensity > 0) {
          channel.mesh.scale.set(origScale.x * factor, origScale.y * factor, origScale.z * factor);
          channel.mesh.position.set(
            origPosition.x + center.x * origScale.x * (1 - factor),
            origPosition.y + center.y * origScale.y * (1 - factor),
            origPosition.z + center.z * origScale.z * (1 - factor)
          );
        } else {
          channel.mesh.scale.copy(origScale);
          channel.mesh.position.copy(origPosition);
        }
      }
      const configColor = (channel.neutralTint || new THREE.Color()).set(color);
      for (const material of channel.materials) {
        material.emissive.set(material.emissiveMap?.image || !colored ? '#FFFFFF' : color);
        material.emissiveIntensity = intensity * 3 * gain;
      }
      for (const { sprite, lamp, sampled } of channel.glows) {
        const tint = sampled ? sampled.clone() : configColor;
        if (sampled && channel.neutralTint &&
          Math.min(sampled.r, sampled.g, sampled.b) >= Math.max(sampled.r, sampled.g, sampled.b) * NEUTRAL_EMISSION_RATIO) {
          tint.multiply(configColor);
        }
        sprite.visible = intensity > 0; sprite.material.color.copy(tint); sprite.material.opacity = Math.min(1, intensity * gain);
        // Keep a stable point-light inventory to avoid shader recompilation on every flash.
        if (lamp) { lamp.color.copy(tint); lamp.intensity = intensity * 2 * gain; }
      }
    }
    return changed;
  };
  const dispose = () => {
    if (disposed) return; disposed = true;
    for (const [mesh, material] of originals) mesh.material = material;
    for (const [mesh, t] of originalTransforms) { mesh.position.copy(t.position); mesh.scale.copy(t.scale); }
    for (const object of objects) object.removeFromParent();
    for (const material of materials) material.dispose();
    texture?.dispose();
  };
  update(0);
  return { update, dispose, originalMaterials, emitterCount: channels.length };
}

export type EmergencyPlaybackController = ReturnType<typeof createEmergencyPlayback>;

/** Operates on an export clone; running preview objects and materials stay intact. */
export function stripEmergencyPlaybackFromExport(root: THREE.Object3D, originals?: Map<THREE.Material, THREE.Material>): void {
  const diagnostics: THREE.Object3D[] = [];
  root.traverse(object => {
    if (object.userData.emergencyMarker || object.userData.emergencyDiagnostic) diagnostics.push(object);
    if (object instanceof THREE.Mesh && originals) {
      const original = (material: THREE.Material) => originals.get(material) || material;
      object.material = Array.isArray(object.material) ? object.material.map(original) : original(object.material);
    }
  });
  for (const object of diagnostics) object.removeFromParent();
}
