import type { UvMappablePart } from './liveryUvMapper.ts';
import { normalizeTextureTarget } from './uvTemplateRenderer.ts';

/** Authored shader semantics decide transparency; texture names do not. */
export function isVehicleDecalShader(shader?: string): boolean {
  return shader?.toLowerCase().replace(/\.sps$/, '') === 'vehicle_decal';
}

export function isDecalTextureTarget(parts: UvMappablePart[], target?: string | null): boolean {
  if (!target) return false;
  const name = normalizeTextureTarget(target);
  const users = parts.filter(part => normalizeTextureTarget(part.liveryTextureName || part.diffuseTextureName || '') === name);
  return users.length > 0 && users.every(part => isVehicleDecalShader(part.authoredShader));
}

export function hasDecalTextureUser(parts: UvMappablePart[], target: string): boolean {
  const name = normalizeTextureTarget(target);
  return parts.some(part => isVehicleDecalShader(part.authoredShader) && normalizeTextureTarget(part.liveryTextureName || part.diffuseTextureName || '') === name);
}
