import { rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { EMERGENCY_EMISSIVE_SHADERS, isEmergencyBone, type EmergencyShadePalette } from '../src/utils/emergencyLights.ts';

export interface EmergencyShadePeer {
  model?: string; file: string; texture: string; boneNames: string[];
  format: string; width: number; height: number; levels: number; references: EmergencyShadePalette;
}

/** Cross-texture references require exact compatible assets and an actual shared siren binding. */
export function linkEmergencyPeerShades(current: EmergencyShadePeer, peers: EmergencyShadePeer[]): EmergencyShadePalette {
  const result = { ...current.references };
  const compatible = peers.filter(p => p !== current && p.model === current.model && p.format === current.format
    && p.width === current.width && p.height === current.height && p.levels === current.levels
    && p.boneNames.some(b => isEmergencyBone(b) && current.boneNames.some(other => other.toLowerCase() === b.toLowerCase())));
  for (const family of ['Red', 'Blue', 'Amber', 'Green', 'Purple']) {
    if (result[family]) continue;
    const choices = compatible.filter(p => p.references[family] && !p.references[family].peer)
      .sort((a, b) => `${a.file}:${a.texture}`.localeCompare(`${b.file}:${b.texture}`));
    if (choices.length && new Set(choices.map(p => p.references[family].color)).size === 1)
      result[family] = { ...choices[0].references[family], file: choices[0].file, texture: choices[0].texture, peer: true };
  }
  return result;
}

export interface AppearanceBounds { min: number[]; max: number[] }
export interface AppearanceUser { shaderHash: number; boneNames: string[]; bounds: AppearanceBounds | null }
const shaders = new Set([...EMERGENCY_EMISSIVE_SHADERS, 'vehicle_vehglass', 'vehicle_lights', 'vehicle_interior2', 'vehicle_mesh', 'vehicle_badges']
  .flatMap(name => [rageJoaat(name), rageJoaat(name + '.sps')]));
const diffuse = new Set(['DiffuseSampler', 'TextureSampler', 'diffuseTex'].map(rageJoaat));

/** Shared lens/housing edits require exact diffuse ownership and a bounded native light cluster. */
export function validateAppearanceScope(users: AppearanceUser[], anchors: AppearanceBounds[], references: Array<{ shaderHash: number; samplerHash: number; diffuseReuse?: boolean }>): string[] {
  const issues: string[] = [];
  if (!users.length || !anchors.length) issues.push('No independently located emergency emitter supports this appearance target.');
  if (references.some(r => !(diffuse.has(r.samplerHash) || r.samplerHash === rageJoaat('SpecSampler') && r.diffuseReuse)
    || !shaders.has(r.shaderHash))) issues.push('A protected shader or non-diffuse sampler also uses this texture.');
  for (const user of users) {
    if (!shaders.has(user.shaderHash) || user.boneNames.some(b => /^(wheel_|headlight|taillight|brakelight|indicator|reversinglight|engine|exhaust)/i.test(b))) {
      issues.push('An ordinary lamp, paint, mechanical or unsupported material uses this appearance texture.'); continue;
    }
    const bounds = user.bounds;
    if (!bounds || ![...bounds.min, ...bounds.max].every(Number.isFinite) || bounds.min.length !== 3 || bounds.max.length !== 3) {
      issues.push('Native Float3 indexed bounds are unavailable; appearance ownership cannot be proved.'); continue;
    }
    if (bounds.max.some((v, i) => v - bounds.min[i] > 2.2)) issues.push('A texture user is too broad for a bounded emergency-light assembly.');
    // All eight native bounds corners must remain close to an actual emitter's original bounds.
    for (let corner = 0; corner < 8; corner++) {
      const point = bounds.min.map((v, i) => corner & (1 << i) ? bounds.max[i] : v);
      const distance = Math.min(...anchors.map(a => Math.sqrt(point.reduce((sum, v, i) => sum + Math.max(a.min[i] - v, 0, v - a.max[i]) ** 2, 0))));
      if (distance > .85) { issues.push('A user lies outside the validated emergency-light cluster; independent appearance editing is unsupported.'); break; }
    }
  }
  return [...new Set(issues)];
}
