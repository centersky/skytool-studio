import * as THREE from 'three';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import { isEmergencyEmissiveShader, type EmergencyLight } from '../utils/emergencyLights';
import { emergencyFlashLevel, emergencyPlaybackLights, type EmergencyPlaybackMode } from '../utils/emergencyPlayback';
import { emergencyEmitterRegions, sampleEmergencyEmitterColor } from './emergencyEmitterRegions';
import { effectiveEmergencyPlayback, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from '../utils/emergencyConfiguration';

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
  const originalMaterials = new Map<THREE.Material, THREE.Material>();
  const materials: THREE.Material[] = [], objects: THREE.Object3D[] = [];
  const channels: Array<{ mesh: THREE.Mesh; lights: EmergencyLight[]; materials: THREE.MeshStandardMaterial[];
    mappedSurface: boolean; glows: Array<{ sprite: THREE.Sprite; lamp?: THREE.PointLight; sampled?: THREE.Color }>; previous: string }> = [];
  let lightCount = 0;
  const bindings = new Map<THREE.Mesh, EmergencyLight[]>();
  for (const light of emergencyPlaybackLights(lights)) for (const part of light.partIds || []) for (const mesh of nodes.partMeshes.get(part) || []) {
    if (!isEmergencyEmissiveShader(mesh.userData.authoredShader || '')) continue;
    const group = bindings.get(mesh) || []; group.push(light); bindings.set(mesh, group);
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
    // Unknown configuration uses its actual authored texture colors; never invent a red/blue assignment.
    const knownColor = bound.some(light => light.kind !== 'unsupported');
    const mappedSurface = emissive.some(material => !!(material.emissiveMap || material.map)?.image);
    for (const material of emissive) { material.emissiveMap = mappedSurface || !knownColor ? material.emissiveMap || material.map : null; material.needsUpdate = true; }
    const glows: Array<{ sprite: THREE.Sprite; lamp?: THREE.PointLight; sampled?: THREE.Color }> = [];
    for (const region of emergencyEmitterRegions(mesh)) {
      const sampled = sampleEmergencyEmitterColor(mesh, emissive[0].emissiveMap || emissive[0].map, region);
      if (!knownColor && !sampled) continue;
      const material = new THREE.SpriteMaterial({ map: texture, color: '#FFFFFF', transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, toneMapped: false });
      materials.push(material); const glow = new THREE.Sprite(material); glow.position.copy(region.center); glow.scale.setScalar(Math.max(.14, Math.min(.45, region.span * 1.5)) * Math.sqrt(gain));
      glow.userData.emergencyDiagnostic = true; glow.raycast = () => {}; mesh.add(glow); objects.push(glow);
      let lamp: THREE.PointLight | undefined;
      if (lightCount < 8) {
        lamp = new THREE.PointLight('#FFFFFF', 0, 2.2, 2); lamp.position.copy(region.center); lamp.castShadow = false;
        lamp.userData.emergencyDiagnostic = true; mesh.add(lamp); objects.push(lamp);
        lightCount++;
      }
      glows.push({ sprite: glow, lamp, sampled: sampled || undefined });
    }
    channels.push({ mesh, lights: bound, materials: emissive, mappedSurface, glows, previous: '' });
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
      for (const material of channel.materials) {
        material.emissive.set(channel.mappedSurface ? '#FFFFFF' : color);
        material.emissiveIntensity = intensity * 3 * gain;
      }
      for (const { sprite, lamp, sampled } of channel.glows) {
        const tint = sampled || new THREE.Color(color);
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
