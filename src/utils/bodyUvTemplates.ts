import { extractVehicleBoneUvIslands, type UvMappablePart, type VehicleBoneUvIsland, type VehicleUvLayoutAnalysis } from './liveryUvMapper.ts';
import { isExplicitExteriorPaintedBoneName, isExplicitNonLiveryTextureName, isGenericUtilityTextureName } from './rsc7BinaryParser.ts';
import { getTextureUvs, resolveTextureUvChannel, type TextureUvChannel } from './vehicleTextureMapping.ts';
import { normalizeTextureTarget } from './uvTemplateRenderer.ts';

export interface UvTemplateTarget {
  id: string;
  label: string;
  textureName?: string;
}

export interface BodyUvTemplates {
  targets: UvTemplateTarget[];
  islands: VehicleBoneUvIsland[];
  needsProjection?: boolean;
}

const bodyPaint = /^vehicle_paint[1-9](?:_(?:enveff|livery|lvr))?(?:\.sps)?$/i;
const bodySurface = /^vehicle_(?:mesh|generic)(?:_enveff)?(?:\.sps)?$/i;
const textureOf = (part: UvMappablePart) => part.liveryTextureName || part.diffuseTextureName || part.textureName;
const usableTexture = (name?: string): name is string =>
  Boolean(name && !/^(?:none|null)$/i.test(name) && !isGenericUtilityTextureName(name));

function isBodyPart(part: UvMappablePart): boolean {
  if (part.category === 'wheel' || /^(plate_|spz(?:_|$))/i.test(part.boneName)) return false;
  const shader = part.authoredShader || part.shader || '';
  return bodyPaint.test(shader) || (bodySurface.test(shader) && isExplicitExteriorPaintedBoneName(part.boneName) &&
    !isExplicitNonLiveryTextureName(textureOf(part) || ''));
}

export function bodyProjectionParts(parts: UvMappablePart[]): UvMappablePart[] {
  const surfaces = parts.filter(isBodyPart);
  const painted = surfaces.filter(part => bodyPaint.test(part.authoredShader || part.shader || ''));
  return painted.length ? painted : surfaces;
}

function mappedUvFaces(part: UvMappablePart, channel: TextureUvChannel): number {
  if ((channel === 0 ? part.hasAuthoredUvs : part.hasAuthoredSecondaryUvs) !== true) return 0;
  const uv = getTextureUvs(part, channel);
  if (!uv || uv.length !== part.positions.length / 3 * 2) return 0;
  const count = part.indices?.length ?? part.positions.length / 3;
  let mapped = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = (part.indices?.[i] ?? i) * 2;
    const b = (part.indices?.[i + 1] ?? i + 1) * 2;
    const c = (part.indices?.[i + 2] ?? i + 2) * 2;
    const u = uv[a], v = uv[a + 1];
    if (![u, v, uv[b], uv[b + 1], uv[c], uv[c + 1]].every(Number.isFinite)) continue;
    if ((uv[b] - u) * (uv[c + 1] - v) === (uv[c] - u) * (uv[b + 1] - v)) continue;
    if (Math.max(u, uv[b], uv[c]) > 0 && Math.min(u, uv[b], uv[c]) < 1 &&
        Math.max(v, uv[b + 1], uv[c + 1]) > 0 && Math.min(v, uv[b + 1], uv[c + 1]) < 1) mapped++;
  }
  return mapped;
}

function hasOutline(island: VehicleBoneUvIsland): boolean {
  const { minU, minV, maxU, maxV } = island.uvBounds;
  return Boolean(island.boundaryEdges.length && maxU > 0 && maxV > 0 && minU < 1 && minV < 1);
}

/** Builds view-only template domains from authored body UVs when no usable livery target exists. */
export function buildBodyUvTemplates(parts: UvMappablePart[], analysis: VehicleUvLayoutAnalysis): BodyUvTemplates | undefined {
  const boundTargets = new Set(parts.filter(part => part.isLiveryPaint !== false).map(textureOf).filter(usableTexture).map(normalizeTextureTarget));
  if (analysis.boneIslands?.some(island => boundTargets.has(normalizeTextureTarget(island.textureTarget || '')) && hasOutline(island))) return;
  const core = new Set(bodyProjectionParts(parts));
  const targets = new Map<string, UvTemplateTarget>();
  const viewParts: UvMappablePart[] = [];
  let bodyFaces = 0, mappedBodyFaces = 0;
  for (const part of parts.filter(isBodyPart)) {
    const texture = textureOf(part);
    let channel = resolveTextureUvChannel(part);
    let mapped = mappedUvFaces(part, channel);
    if (!usableTexture(texture)) {
      const alternate = channel === 0 ? 1 : 0;
      const alternateMapped = mappedUvFaces(part, alternate);
      if (alternateMapped > mapped) { channel = alternate; mapped = alternateMapped; }
    }
    if (core.has(part)) {
      bodyFaces += Math.floor((part.indices?.length ?? part.positions.length / 3) / 3);
      mappedBodyFaces += mapped;
    }
    if (!mapped) continue;
    const target = usableTexture(texture)
      ? { id: `body-texture:${normalizeTextureTarget(texture)}`, label: texture, textureName: texture }
      : { id: `body-uv${channel}`, label: `Body UV${channel}` };
    targets.set(target.id, target);
    // The target key and paint flag belong to this isolated renderer view, never the imported mesh.
    viewParts.push({ ...part, liveryTextureName: target.id, textureUvChannel: channel, isLiveryPaint: true });
  }
  // A stray group of mapped faces cannot serve as the template for the rest of the painted body.
  if (bodyFaces && mappedBodyFaces / bodyFaces < .15) return { targets: [], islands: [], needsProjection: true };
  if (!viewParts.length) return;
  const islands = extractVehicleBoneUvIslands(viewParts, analysis.globalBounds);
  const withOutline = new Set(islands.filter(hasOutline).map(island => island.textureTarget));
  const available = [...targets.values()].filter(target => withOutline.has(target.id));
  if (available.length) return { targets: available, islands };
}

export function bodyUvTemplateView(analysis: VehicleUvLayoutAnalysis | null): VehicleUvLayoutAnalysis | null {
  return analysis?.bodyUvTemplates ? { ...analysis, boneIslands: analysis.bodyUvTemplates.islands } : analysis;
}

export function getUvTemplateTargets(analysis: VehicleUvLayoutAnalysis | null): UvTemplateTarget[] {
  if (analysis?.bodyUvTemplates) return analysis.bodyUvTemplates.targets;
  const present = new Set(analysis?.boneIslands?.filter(hasOutline).map(island => normalizeTextureTarget(island.textureTarget || '')));
  return (analysis?.paintableTextureTargets || [])
    .filter(({ textureName }) => present.has(normalizeTextureTarget(textureName)))
    .map(({ textureName }) => ({ id: textureName, label: textureName, textureName }));
}
