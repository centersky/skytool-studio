import * as THREE from 'three';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import { decodeEmergencyTexture, mergeEmergencyTextureEdits, type EmergencyLight } from '../utils/emergencyLights';

/** Local clones keep light color drafts separate from authored materials and body paint. */
export function applyEmergencyLightPreview(nodes: BuiltVehicleSceneNodes, lights: EmergencyLight[], edits: Record<string, string>, selected: string[], _showMarkers = false, matchShade = false) {
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const clones: THREE.Material[] = [], textures: THREE.Texture[] = [], outlines: THREE.BoxHelper[] = [];
  const groups = new Map<string, { light: EmergencyLight; parts: Set<string>; edits: Array<{ color: string; sourceColor?: string }> }>();
  for (const light of lights) if (light.kind === 'texture' && light.preview && (edits[light.id] || light.storage === 'yft')) {
    const key = `${light.file}:${light.texture}`;
    let group = groups.get(key);
    if (!group) { group = { light, parts: new Set(), edits: [] }; groups.set(key, group); }
    for (const part of light.partIds || []) group.parts.add(part);
    if (edits[light.id]) group.edits.push({ color: edits[light.id], sourceColor: light.sourceColor });
  }
  for (const group of groups.values()) {
    const { data, format, width, height } = group.light.preview!;
    const original = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
    const bytes = mergeEmergencyTextureEdits(original, format, group.edits, undefined, { matchShade, references: group.light.shadeReferences }).bytes;
    const pixels = decodeEmergencyTexture(bytes, format, width, height);
    // Canvas premultiplication can quantize low-alpha neutral pixels into colored fringes.
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = true;
    texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true; texture.needsUpdate = true; textures.push(texture);
    for (const part of group.parts) for (const mesh of nodes.partMeshes.get(part) || []) {
      const base = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!(base instanceof THREE.MeshPhysicalMaterial)) continue;
      originals.set(mesh, mesh.material);
      const target = texture.clone(); textures.push(target);
      if (base.map) {
        target.flipY = base.map.flipY; target.channel = base.map.channel;
        target.wrapS = base.map.wrapS; target.wrapT = base.map.wrapT;
        target.offset.copy(base.map.offset); target.repeat.copy(base.map.repeat);
        target.center.copy(base.map.center); target.rotation = base.map.rotation;
      }
      target.needsUpdate = true;
      const material = base.clone(); clones.push(material); material.map = target;
      // Existing emissive users may consume the new map; housing/lens shaders must not gain emission.
      if (base.emissiveMap) material.emissiveMap = target;
      mesh.material = material;
    }
  }
  for (const light of lights) {
    for (const part of light.partIds || []) for (const mesh of nodes.partMeshes.get(part) || []) {
      if (selected.includes(light.id)) {
        const outline = new THREE.BoxHelper(mesh, '#FF8800'); outline.raycast = () => {};
        outline.userData.emergencyDiagnostic = true;
        nodes.rootGroup.add(outline); outlines.push(outline);
      }
    }
  }
  const restore = () => {
    for (const [mesh, material] of originals) mesh.material = material;
    for (const material of clones) material.dispose();
    for (const texture of textures) texture.dispose();
    for (const outline of outlines) { outline.removeFromParent(); outline.geometry.dispose(); outline.material.dispose(); }
  };
  return restore;
}
