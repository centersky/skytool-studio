import { extractVehicleBoneUvIslands, type PaintableTextureTarget, type UvMappablePart, type VehicleUvLayoutAnalysis } from './liveryUvMapper';
import { normalizeTextureTarget } from './uvTemplateRenderer';

const textureOf = (part: UvMappablePart) => part.liveryTextureName || part.diffuseTextureName || '';
const shaderOf = (part: UvMappablePart) => part.authoredShader || part.shader || '';
export const isSurfaceColor = (color: string) => /^#[0-9a-f]{6}$/i.test(color);

/** Explicit texture-wide color editing, never a change to a material assignment. */
export function getSharedSurfaceTargets(parts: UvMappablePart[]): PaintableTextureTarget[] {
  const groups = new Map<string, UvMappablePart[]>();
  for (const part of parts) {
    const texture = textureOf(part), key = normalizeTextureTarget(texture);
    if (!texture || /^(none|null)$/i.test(texture)) continue;
    groups.set(key, [...(groups.get(key) || []), part]);
  }
  return [...groups].filter(([, uses]) => uses.every((part) =>
    part.isLiveryPaint === false && part.category !== 'wheel' &&
    /^vehicle_(mesh|generic|interior)(?:\.sps)?$/i.test(shaderOf(part)) &&
    ['DiffuseSampler', 'TextureSampler', 'diffuseTex'].includes(part.textureSampler || '')
  )).map(([key, uses]) => ({ targetId: key, textureName: textureOf(uses[0]), shaderName: shaderOf(uses[0]),
    partIds: uses.map((part) => part.id), boneNames: [...new Set(uses.map((part) => part.boneName))],
    triangleCount: uses.reduce((sum, part) => sum + Math.floor((part.indices?.length ?? part.positions.length / 3) / 3), 0), islandCount: 0 }));
}

/** Analysis-only views retain all buffers, indices and authored UV channels by reference.
 * The original non-livery classifications remain unchanged in the model and fingerprint. */
export function withSharedSurfaceTemplates<T extends UvMappablePart>(parts: T[], analysis: VehicleUvLayoutAnalysis, textureNames: string[]) {
  const allowed = getSharedSurfaceTargets(parts).filter((target) => textureNames.some((name) => normalizeTextureTarget(name) === target.targetId));
  const keys = new Set(allowed.map((target) => target.targetId));
  const viewParts = parts.map((part) => keys.has(normalizeTextureTarget(textureOf(part))) ? { ...part, isLiveryPaint: true } : part);
  const islands = extractVehicleBoneUvIslands(viewParts.filter((part) => keys.has(normalizeTextureTarget(textureOf(part)))), analysis.globalBounds);
  return { parts: viewParts, analysis: { ...analysis, boneIslands: [...(analysis.boneIslands || []), ...islands],
    paintableTextureTargets: [...(analysis.paintableTextureTargets || []), ...allowed.map((target) => ({ ...target, islandCount: islands.filter((island) => normalizeTextureTarget(island.textureTarget || '') === target.targetId).length }))] } };
}
