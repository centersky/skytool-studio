import {
  classifyTriangleVehiclePanel,
  computeVehicleGlobalBounds,
  getPanelViewerBasis,
  type UvMappablePart,
  type VehicleGlobalBounds,
  type VehiclePanelId,
  type VehicleUvLayoutAnalysis,
} from './liveryUvMapper.ts';
import type { YtdTextureEntry } from './rageFormats.ts';
import { extractTopologicalUvIslands, type TopologicalUvIsland } from './uvTopology.ts';
import { getUvTiles, mapLiveryAtlas, PROTECTED_TEXEL, rasterizeLiveryUv, trianglePosition, type LiveryAtlasTriangle } from './liveryAtlasCoverage.ts';
import {
  getUvTemplateExportSize,
  normalizeTextureTarget,
} from './uvTemplateRenderer.ts';
import { getTextureUvs, resolveTextureUvChannel } from './vehicleTextureMapping.ts';
import { hasDecalTextureUser } from './vehicleTextureAlpha.ts';
import { encodeRgbaPngDataUrl, readStudioRgbaPng } from './pngEncoding.ts';

export type VehicleBodyType =
  | 'sedan'
  | 'suv'
  | 'wagon'
  | 'coupe'
  | 'hatchback'
  | 'van'
  | 'pickup'
  | 'truck'
  | 'motorcycle'
  | 'unknown';

export const VEHICLE_BODY_TYPES: ReadonlyArray<{ id: VehicleBodyType; label: string }> = [
  { id: 'suv', label: 'SUV / Crossover' },
  { id: 'sedan', label: 'Sedan' },
  { id: 'wagon', label: 'Wagon / Estate' },
  { id: 'coupe', label: 'Coupe / Sports' },
  { id: 'hatchback', label: 'Hatchback' },
  { id: 'van', label: 'Van / Transporter' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'truck', label: 'Truck / Utility' },
  { id: 'motorcycle', label: 'Motorcycle' },
  { id: 'unknown', label: 'Other / Unknown' },
];

export type LiveryStudioPanelId =
  | 'left_side'
  | 'right_side'
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'bumper_front'
  | 'bumper_rear';

export const LIVERY_STUDIO_PANELS: ReadonlyArray<LiveryStudioPanelId> = [
  'left_side',
  'right_side',
  'hood',
  'roof',
  'trunk',
  'bumper_front',
  'bumper_rear',
];

export type LiveryStripePattern = 'solid' | 'double' | 'diagonal_chevron' | 'battenburg';

export interface VehicleIdentity {
  make: string;
  model: string;
  bodyType: VehicleBodyType;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
  source: 'gemini_vision' | 'heuristic' | 'manual';
}

export interface LiveryStudioStripeSpec {
  id: string;
  label: string;
  color: string;
  secondaryColor?: string;
  pattern: LiveryStripePattern;
  panels: LiveryStudioPanelId[];
  /** Normalized body height [0..1] (0 = sill/bottom, 0.44 = beltline, 0.85 = roofline). */
  heightNorm: number;
  /** Stripe band thickness as fraction of body height [0.02..0.38]. */
  thicknessNorm: number;
  /** Longitudinal start along vehicle Z [0..1] (0 = rear, 1 = front). */
  startZNorm?: number;
  /** Longitudinal end along vehicle Z [0..1] (0 = rear, 1 = front). */
  endZNorm?: number;
  /** Optional height at endZNorm for a sloped side band. */
  endHeightNorm?: number;
  /** Optional number of diagonal marks between startZNorm and endZNorm. */
  repeatCount?: number;
  /** Reference reconstruction uses the rear panel as a horizontal band. */
  rearHorizontal?: boolean;
  /** Slant angle in degrees for diagonal_chevron stripes (e.g. 28). */
  angleDeg?: number;
  /** Half-width fraction [0.05..0.8] for longitudinal center stripes on hood/roof/trunk. */
  widthNorm?: number;
}

export interface LiveryStudioTextSpec {
  id: string;
  text: string;
  color: string;
  outlineColor?: string;
  panel: Exclude<LiveryStudioPanelId, 'bumper_front'>;
  /** Position along the panel length [0.1..0.9] (0 = rear edge, 0.5 = center, 1 = front edge). */
  alongNorm: number;
  /** Side panels: height [0.12..0.85]. Top/rear panels: lateral offset [-0.45..0.45] (0 = centered). */
  heightNorm: number;
  /** Text height relative to panel span [0.06..0.32]. */
  sizeNorm: number;
  bold?: boolean;
  artwork?: 'emblem';
}

export interface LiveryStudioConcept {
  id: string;
  title: string;
  subtitle: string;
  rationale: string;
  baseColor: string;
  accentColor: string;
  secondaryColor: string;
  stripes: LiveryStudioStripeSpec[];
  texts: LiveryStudioTextSpec[];
  photoMatch?: boolean;
}

export interface LiveryStudioPanelValidation {
  panel: LiveryStudioPanelId;
  triangleCount: number;
  paintableTexels: number;
  canBakeStripes: boolean;
  canPlaceIndependentText: boolean;
  reason?: string;
}

export interface LiveryStudioTargetValidation {
  canBake: boolean;
  targetTextureName: string | null;
  width: number;
  height: number;
  preserveSourceAlpha: boolean;
  availablePanels: LiveryStudioPanelId[];
  textEligiblePanels: Array<Exclude<LiveryStudioPanelId, 'bumper_front'>>;
  rejectedPanels: Array<{ panel: LiveryStudioPanelId; reason: string }>;
  panels: Record<LiveryStudioPanelId, LiveryStudioPanelValidation>;
  blockers: string[];
  warnings: string[];
}

export interface TextBitmap {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type TextBitmapRenderer = (spec: {
  text: string;
  color: string;
  outlineColor?: string;
  bold: boolean;
}) => TextBitmap | null;

export interface LiveryStudioBakeResult {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  targetTextureName: string;
  preserveSourceAlpha: boolean;
  validation: LiveryStudioTargetValidation;
  placedTexts: Array<{ id: string; text: string; panel: LiveryStudioPanelId }>;
  skippedTexts: Array<{ id: string; text: string; panel: LiveryStudioPanelId; reason: string }>;
  appliedStripes: number;
}

interface Panel3DBounds {
  minRight: number; maxRight: number;
  minUp: number; maxUp: number;
}

const PANEL_BITS = new Map<VehiclePanelId, number>(LIVERY_STUDIO_PANELS.map((panel, index) => [panel, 1 << index]));

const VALID_HEX_RE = /^#([0-9a-f]{6})$/i;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (VALID_HEX_RE.test(trimmed)) return trimmed.toUpperCase();
    const shortMatch = /^#([0-9a-f]{3})$/i.exec(trimmed);
    if (shortMatch) {
      const [r, g, b] = shortMatch[1].split('');
      return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
  }
  return fallback.toUpperCase();
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = sanitizeHexColor(hex, '#FFFFFF').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function isLiveryStudioPanel(panel: VehiclePanelId): panel is LiveryStudioPanelId {
  return panel !== 'other';
}

export function resolveLiveryStudioTargetTexture(
  parts: UvMappablePart[],
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  preferredTarget?: string | null
): string | null {
  if (preferredTarget && preferredTarget !== 'all') {
    const norm = normalizeTextureTarget(preferredTarget);
    const matches = parts.some((part) => part.isLiveryPaint !== false &&
      normalizeTextureTarget(part.liveryTextureName || part.diffuseTextureName || '') === norm);
    return matches ? preferredTarget : null;
  }
  const primaryFromAnalysis = uvAnalysis?.paintableTextureTargets?.[0]?.textureName;
  if (primaryFromAnalysis) return primaryFromAnalysis;
  const firstPart = parts.find((part) => part.isLiveryPaint && (part.liveryTextureName || part.diffuseTextureName));
  return firstPart ? (firstPart.liveryTextureName || firstPart.diffuseTextureName || null) : null;
}

function filterTargetParts(
  parts: UvMappablePart[],
  targetTextureName: string | null,
  uvAnalysis?: VehicleUvLayoutAnalysis | null
): UvMappablePart[] {
  if (!targetTextureName) return [];
  const norm = normalizeTextureTarget(targetTextureName);
  const directMatches = parts.filter((part) => {
    if (part.isLiveryPaint === false) return false;
    const tex = part.liveryTextureName || part.diffuseTextureName || '';
    if (!tex) return false;
    return normalizeTextureTarget(tex) === norm;
  });
  if (directMatches.length > 0) return directMatches;

  const analyzedTarget = uvAnalysis?.paintableTextureTargets?.find(
    (item) => normalizeTextureTarget(item.textureName) === norm
  );
  if (analyzedTarget && analyzedTarget.partIds.length > 0) {
    const allowedIds = new Set(analyzedTarget.partIds);
    return parts.filter((part) => part.isLiveryPaint !== false && allowedIds.has(part.id));
  }
  return [];
}

/**
 * Some imports bake registration artwork directly into the body atlas and attach the plate mesh
 * to a bumper or door. Protect compact end-facing details with a disproportionately large UV patch.
 */
function isProtectedAtlasDetail(island: TopologicalUvIsland, part: UvMappablePart, bounds: VehicleGlobalBounds): boolean {
  if (/^(?:number_?plate|license_?plate|plate)(?:_|$)/i.test(part.boneName)) return true;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let uvArea = 0;
  for (let k = 0; k < island.triangleIndices.length; k++) {
    const t = island.triangleIndices[k] * 3;
    for (let corner = 0; corner < 3; corner++) {
      const index = (part.indices?.[t + corner] ?? t + corner) * 3;
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], part.positions[index + axis]);
        max[axis] = Math.max(max[axis], part.positions[index + axis]);
      }
    }
    const [u0, v0, u1, v1, u2, v2] = island.uvTriangles.subarray(k * 6, k * 6 + 6);
    uvArea += Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) * 0.5;
  }
  const spanX = bounds.maxX - bounds.minX, spanY = bounds.maxY - bounds.minY, spanZ = bounds.maxZ - bounds.minZ;
  const [width, height, depth] = max.map((value, axis) => value - min[axis]);
  const nearEnd = min[2] >= bounds.maxZ - spanZ * 0.12 || max[2] <= bounds.minZ + spanZ * 0.12;
  return nearEnd && uvArea >= 0.008 && width >= spanX * 0.075 && width <= spanX * 0.45 &&
    height >= spanY * 0.015 && height <= spanY * 0.10 &&
    width >= height * 2.2 && width <= height * 7.5 && depth <= height * 0.6;
}

function classifyLiveryFace(
  point: number[], normal: number[], boneName: string, bounds: VehicleGlobalBounds
): VehiclePanelId {
  const [x, y, z] = point;
  const [nx, ny, nz] = normal;
  const rear = z <= bounds.minZ + (bounds.maxZ - bounds.minZ) * 0.13;
  // Some vans bind the rear cargo doors to side-door bones.
  if (rear && nz < -0.65 && /^(?:door|boot|tailgate)/i.test(boneName)) {
    return y > bounds.minY + (bounds.maxY - bounds.minY) * 0.24 ? 'trunk' : 'bumper_rear';
  }
  return classifyTriangleVehiclePanel(x, y, z, nx, ny, nz, boneName, bounds);
}

function getLiveryPlacementBasis(panel: VehiclePanelId, photoMatch: boolean) {
  return getPanelViewerBasis(photoMatch && panel === 'trunk' ? 'bumper_rear' : panel);
}

function collectVerifiedGeometry(
  parts: UvMappablePart[],
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  preferredTarget: string | null | undefined,
  ytdEntries: YtdTextureEntry[],
  photoMatch = false
) {
  const targetTextureName = resolveLiveryStudioTargetTexture(parts, uvAnalysis, preferredTarget);
  const size = getUvTemplateExportSize('original', ytdEntries, targetTextureName);
  const targetParts = filterTargetParts(parts, targetTextureName, uvAnalysis);
  const preserveSourceAlpha = Boolean(targetTextureName && (hasDecalTextureUser(parts, targetTextureName) ||
    uvAnalysis?.paintableTextureTargets?.some((item) => item.preserveSourceAlpha &&
      normalizeTextureTarget(item.textureName) === normalizeTextureTarget(targetTextureName))));
  const globalBounds = uvAnalysis?.globalBounds ?? computeVehicleGlobalBounds(parts);
  const blockers: string[] = [];
  const warnings: string[] = [];
  if (!parts.length) blockers.push('Import a native vehicle (.yft/.ytd) before generating liveries.');
  else if (!targetTextureName || !targetParts.length) blockers.push('No verified paintable livery texture target was found on this vehicle.');

  const authoredTargetParts = targetParts.filter((part) => {
    const channel = resolveTextureUvChannel(part, 'material');
    const uvs = getTextureUvs(part, 'material');
    return uvs?.length === part.positions.length / 3 * 2 &&
      (channel === 1 ? part.hasAuthoredSecondaryUvs !== false : part.hasAuthoredUvs !== false);
  });
  const paintBounds = photoMatch && authoredTargetParts.length ? computeVehicleGlobalBounds(authoredTargetParts) : globalBounds;
  const projectionBounds = { ...globalBounds, minY: paintBounds.minY, maxY: paintBounds.maxY };
  if (targetParts.length > authoredTargetParts.length) {
    blockers.push('One or more surfaces using this texture are missing the authored UV channel required by their material.');
  }
  if (targetTextureName && parts.some((part) => part.isLiveryPaint === false &&
    normalizeTextureTarget(part.liveryTextureName || part.diffuseTextureName || '') === normalizeTextureTarget(targetTextureName))) {
    blockers.push('The selected livery texture is also used by a non-paintable surface.');
  }

  const partById = new Map(authoredTargetParts.map((part) => [part.id, part]));
  const triangles: Array<LiveryAtlasTriangle & { partId:string }> = [];
  let tooManyTiles = false;
  let protectedDetails = 0;
  for (const island of extractTopologicalUvIslands(authoredTargetParts, 'material')) {
    const part = partById.get(island.partId)!;
    const protect = isProtectedAtlasDetail(island, part, globalBounds);
    if (protect) protectedDetails++;
    for (let k = 0; k < island.triangleIndices.length; k++) {
      const uv = Array.from(island.uvTriangles.subarray(k * 6, k * 6 + 6)) as LiveryAtlasTriangle['uv'];
      const [u0, v0, u1, v1, u2, v2] = uv;
      if (Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) <= 1e-14) continue;
      const tiles = getUvTiles(uv);
      if (!Object.values(tiles).every(Number.isSafeInteger) || tiles.maxU - tiles.minU > 3 || tiles.maxV - tiles.minV > 3) {
        tooManyTiles = true;
        continue;
      }
      const t = island.triangleIndices[k] * 3;
      const positions = [0, 1, 2].flatMap((corner) => {
        const vertex = (part.indices?.[t + corner] ?? t + corner) * 3;
        return Array.from(part.positions.subarray(vertex, vertex + 3));
      }) as LiveryAtlasTriangle['positions'];
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions;
      const dx = bx - ax, dy = by - ay, dz = bz - az, ex = cx - ax, ey = cy - ay, ez = cz - az;
      const normal = [dy * ez - dz * ey, dz * ex - dx * ez, dx * ey - dy * ex];
      const length = Math.hypot(...normal);
      if (length > 1e-10) for (let i = 0; i < 3; i++) normal[i] /= length;
      const panel = classifyLiveryFace([(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3], normal, part.boneName, globalBounds);
      const basis = getLiveryPlacementBasis(panel, photoMatch);
      const facing = normal[0] * basis.normal[0] + normal[1] * basis.normal[1] + normal[2] * basis.normal[2];
      const panelBit = PANEL_BITS.get(panel) ?? 0;
      triangles.push({ panel, panelBit, partId:part.id, protected: protect || !panelBit || length <= 1e-10, facing, positions, uv });
    }
  }
  if (tooManyTiles) blockers.push('This texture has UVs spanning too many tiles to verify independent placement.');

  const sampleSize = 512;
  const atlas = mapLiveryAtlas(triangles, sampleSize, sampleSize, globalBounds);
  const panels = {} as Record<LiveryStudioPanelId, LiveryStudioPanelValidation>;
  const availablePanels: LiveryStudioPanelId[] = [];
  const textEligiblePanels: LiveryStudioTargetValidation['textEligiblePanels'] = [];
  const rejectedPanels: LiveryStudioTargetValidation['rejectedPanels'] = [];
  const panelBounds: Partial<Record<LiveryStudioPanelId, Panel3DBounds>> = {};
  const texels = new Uint32Array(128);
  const outwardTexels = new Uint32Array(128);
  let shared = false;
  for (let i = 0; i < atlas.regions.length; i++) {
    const bits = atlas.regions[i];
    if (!bits) continue;
    if (bits & PROTECTED_TEXEL || bits & (bits - 1)) {
      if (!(bits & PROTECTED_TEXEL) || bits !== PROTECTED_TEXEL) shared = true;
      continue;
    }
    texels[bits]++;
    if (atlas.owners[i] > 0 && triangles[atlas.owners[i] - 1].facing > 0.25) outwardTexels[bits]++;
  }
  for (const panel of LIVERY_STUDIO_PANELS) {
    const panelTriangles = triangles.filter((triangle) => triangle.panel === panel);
    const bit = PANEL_BITS.get(panel)!;
    const canBakeStripes = texels[bit] > 0;
    const canPlaceIndependentText = panel !== 'bumper_front' && outwardTexels[bit] >= 32;
    panels[panel] = { panel, triangleCount: panelTriangles.length, paintableTexels: texels[bit], canBakeStripes, canPlaceIndependentText };
    if (canBakeStripes) availablePanels.push(panel);
    else if (panelTriangles.length) rejectedPanels.push({ panel, reason: 'No independently paintable UV area at this target.' });
    if (!canPlaceIndependentText) continue;
    textEligiblePanels.push(panel);
    const basis = getLiveryPlacementBasis(panel, photoMatch);
    // Keep outlier details, backfaces and tiled triangles out of the lettering bounds.
    const pb = { minRight: Infinity, maxRight: -Infinity, minUp: Infinity, maxUp: -Infinity };
    for (const triangle of panelTriangles) {
      if (triangle.protected || triangle.facing <= 0.25 || Object.values(getUvTiles(triangle.uv)).some((tile) => tile !== 0)) continue;
      for (let i = 0; i < 9; i += 3) {
        const [x, y, z] = triangle.positions.slice(i, i + 3);
        const right = x * basis.right[0] + y * basis.right[1] + z * basis.right[2];
        const up = x * basis.up[0] + y * basis.up[1] + z * basis.up[2];
        pb.minRight = Math.min(pb.minRight, right);
        pb.maxRight = Math.max(pb.maxRight, right);
        pb.minUp = Math.min(pb.minUp, up);
        pb.maxUp = Math.max(pb.maxUp, up);
      }
    }
    if (pb.maxRight > pb.minRight && pb.maxUp > pb.minUp) panelBounds[panel] = pb;
  }
  if (shared) warnings.push('Reused UV texels are kept where the mapped panels disagree.');
  if (protectedDetails) warnings.push('Original registration and other compact end details are protected.');
  if (!blockers.length && !availablePanels.length) blockers.push('No independently paintable regions were found on this texture.');
  const validation: LiveryStudioTargetValidation = {
    canBake: !blockers.length, targetTextureName, width: size.width, height: size.height, preserveSourceAlpha,
    availablePanels, textEligiblePanels, rejectedPanels, panels, blockers, warnings,
  };
  return { validation, triangles, globalBounds, projectionBounds, panelBounds, atlas };
}

export function validateLiveryStudioTarget(
  parts: UvMappablePart[],
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  preferredTarget: string | null | undefined,
  ytdEntries: YtdTextureEntry[]
): LiveryStudioTargetValidation {
  return collectVerifiedGeometry(parts, uvAnalysis, preferredTarget, ytdEntries).validation;
}

/**
 * Evaluates a 3D world-space stripe at surface point (wx, wy, wz) for the given panel.
 * Because evaluation uses real 3D coordinates rather than UV coordinates, stripes align
 * continuously across door/fender/quarter-panel/bumper seams regardless of UV layout.
 */
function evaluateStripeAt3DPoint(
  stripe: LiveryStudioStripeSpec & { primaryRgb: [number, number, number]; secondaryRgb: [number, number, number] },
  panel: LiveryStudioPanelId,
  wx: number,
  wy: number,
  wz: number,
  bounds: VehicleGlobalBounds
): [number, number, number] | null {
  const spanY = Math.max(0.2, bounds.maxY - bounds.minY);
  const spanZ = Math.max(0.4, bounds.maxZ - bounds.minZ);
  const halfW = Math.max(0.25, bounds.halfW);

  const normY = (wy - bounds.minY) / spanY;
  const normZ = (wz - bounds.minZ) / spanZ; // 0 = rear, 1 = front
  const startZ = clamp(stripe.startZNorm ?? 0, 0, 1);
  const endZ = clamp(stripe.endZNorm ?? 1, 0, 1);
  if (normZ < Math.min(startZ, endZ) || normZ > Math.max(startZ, endZ)) {
    return null;
  }

  const { primaryRgb, secondaryRgb } = stripe;

  // Top horizontal surfaces (hood, roof, trunk): longitudinal racing/center stripes OR front/rear accent bands
  if (panel === 'hood' || panel === 'roof' || (panel === 'trunk' && !stripe.rearHorizontal)) {
    const absNormX = Math.abs(wx) / halfW;
    const widthNorm = clamp(stripe.widthNorm ?? 0.24, 0.04, 0.92);
    if (stripe.pattern === 'double') {
      const gap = widthNorm * 0.22;
      const band = widthNorm * 0.45;
      if (absNormX >= gap && absNormX <= gap + band) return primaryRgb;
      if (absNormX > gap + band + widthNorm * 0.08 && absNormX <= gap + band + widthNorm * 0.16) return secondaryRgb;
      return null;
    }
    if (stripe.pattern === 'diagonal_chevron') {
      if (absNormX > widthNorm) return null;
      const slope = Math.tan(((stripe.angleDeg ?? 28) * Math.PI) / 180);
      const chevronCoord = (wz + Math.abs(wx) * slope) * 4.2;
      const cell = ((Math.floor(chevronCoord) % 2) + 2) % 2;
      return cell === 0 ? primaryRgb : secondaryRgb;
    }
    if (stripe.pattern === 'battenburg') {
      if (absNormX > widthNorm) return null;
      const col = ((Math.floor(wz * 3.2) % 2) + 2) % 2;
      const row = absNormX < widthNorm * 0.5 ? 0 : 1;
      return (col + row) % 2 === 0 ? primaryRgb : secondaryRgb;
    }
    if (absNormX <= widthNorm) return primaryRgb;
    return null;
  }

  // Side & bumper vertical/wrap surfaces: continuous height-based band across entire body length
  if (stripe.rearHorizontal && (panel === 'trunk' || panel === 'bumper_rear') &&
      Math.abs(wx) / halfW > (stripe.widthNorm ?? 1)) return null;
  const progress = clamp((normZ - startZ) / (endZ - startZ), 0, 1);
  const centerHeight = stripe.heightNorm + ((stripe.endHeightNorm ?? stripe.heightNorm) - stripe.heightNorm) * progress;
  const halfThick = clamp(stripe.thicknessNorm, 0.012, 0.42) * 0.5;
  const dy = normY - clamp(centerHeight, 0.05, 0.95);
  if (Math.abs(dy) > halfThick) {
    if (stripe.pattern === 'double') {
      const pinOffset = halfThick + Math.max(0.014, halfThick * 0.25);
      const pinHalf = Math.max(0.008, halfThick * 0.18);
      if (Math.abs(Math.abs(dy) - pinOffset) <= pinHalf) {
        return secondaryRgb;
      }
    }
    return null;
  }

  if (stripe.pattern === 'solid' || stripe.pattern === 'double') {
    return primaryRgb;
  }

  // Wrap coordinate around vehicle perimeter so side -> front/rear bumper stays continuous!
  const perimeterCoord =
    panel === 'bumper_front'
      ? bounds.maxZ + (halfW - Math.abs(wx))
      : panel === 'bumper_rear'
      ? bounds.minZ - (halfW - Math.abs(wx))
      : wz;

  if (stripe.pattern === 'diagonal_chevron') {
    const angleRad = (clamp(stripe.angleDeg ?? 28, -65, 65) * Math.PI) / 180;
    const slant = Math.tan(angleRad);
    // Symmetric rearward slant on both left and right flanks
    const coord = stripe.repeatCount
      ? (progress - dy * spanY * slant / Math.max(0.01, Math.abs(endZ - startZ) * spanZ)) * stripe.repeatCount * 2
      : (perimeterCoord - (wy - bounds.minY) * slant) * 3.6;
    const cell = ((Math.floor(coord) % 2) + 2) % 2;
    return cell === 0 ? primaryRgb : secondaryRgb;
  }

  if (stripe.pattern === 'battenburg') {
    const row = dy >= 0 ? 1 : 0;
    const col = ((Math.floor(perimeterCoord * 3.0) % 2) + 2) % 2;
    return (row + col) % 2 === 0 ? primaryRgb : secondaryRgb;
  }

  return primaryRgb;
}

/** Crisp 5x7 fallback bitmap font for pure Node.js unit testing when Canvas2D is not provided. */
const FALLBACK_GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10001', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function renderFallbackTextBitmap(spec: {
  text: string;
  color: string;
  outlineColor?: string;
  bold: boolean;
}): TextBitmap | null {
  const normalized = spec.text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!normalized) return null;
  const scale = 8;
  const charW = 6 * scale;
  const charH = 7 * scale;
  const pad = scale;
  const width = Math.max(charW, normalized.length * charW + pad * 2);
  const height = charH + pad * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  const [r, g, b] = hexToRgb(spec.color);
  for (let ci = 0; ci < normalized.length; ci++) {
    const ch = normalized[ci];
    const glyph = FALLBACK_GLYPHS[ch] || FALLBACK_GLYPHS[' '];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== '1') continue;
        const bx = pad + ci * charW + gx * scale;
        const by = pad + gy * scale;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = bx + dx;
            const py = by + dy;
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            const idx = (py * width + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = 255;
          }
        }
      }
    }
  }
  return { width, height, data };
}

export function renderBrowserTextBitmap(spec: {
  text: string;
  color: string;
  outlineColor?: string;
  bold: boolean;
}): TextBitmap | null {
  const text = spec.text.trim();
  if (!text) return null;
  if (typeof document === 'undefined') {
    return renderFallbackTextBitmap(spec);
  }
  const fontSize = 144;
  const font = `${spec.bold ? '800' : '700'} ${fontSize}px "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return renderFallbackTextBitmap(spec);
  mCtx.font = font;
  const metrics = mCtx.measureText(text);
  const padX = 36;
  const padY = 32;
  const width = Math.min(2048, Math.max(96, Math.ceil(metrics.width) + padX * 2));
  const height = fontSize + padY * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return renderFallbackTextBitmap(spec);
  ctx.clearRect(0, 0, width, height);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (spec.outlineColor) {
    ctx.strokeStyle = sanitizeHexColor(spec.outlineColor, '#0F172A');
    ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.08));
    ctx.strokeText(text, width / 2, height / 2, width - padX);
  }
  ctx.fillStyle = sanitizeHexColor(spec.color, '#FFFFFF');
  ctx.fillText(text, width / 2, height / 2, width - padX);
  const imageData = ctx.getImageData(0, 0, width, height);
  return { width, height, data: imageData.data };
}

interface PreparedTextProjection {
  spec: LiveryStudioTextSpec;
  bitmap: TextBitmap;
  right: [number, number, number];
  up: [number, number, number];
  normal: [number, number, number];
  centerRight: number;
  centerUp: number;
  halfWidthWorld: number;
  halfHeightWorld: number;
}

const LETTERING_GRID_WIDTH = 112;
const LETTERING_GRID_HEIGHT = 72;

function measureLetteringCoverage(
  panel: LiveryStudioPanelId,
  bounds: Panel3DBounds,
  basis: ReturnType<typeof getLiveryPlacementBasis>,
  triangles: LiveryAtlasTriangle[],
  atlas: ReturnType<typeof mapLiveryAtlas>
): Uint8Array {
  const width = bounds.maxRight - bounds.minRight;
  const height = bounds.maxUp - bounds.minUp;
  const covered = new Uint8Array(LETTERING_GRID_WIDTH * LETTERING_GRID_HEIGHT);
  for (const triangle of triangles) {
    if (triangle.panel !== panel || triangle.protected || triangle.facing <= 0.25) continue;
    const projected: number[] = [];
    for (let i = 0; i < 9; i += 3) {
      const [x, y, z] = triangle.positions.slice(i, i + 3);
      projected.push(
        clamp((x * basis.right[0] + y * basis.right[1] + z * basis.right[2] - bounds.minRight) / width, 0, 1),
        clamp((x * basis.up[0] + y * basis.up[1] + z * basis.up[2] - bounds.minUp) / height, 0, 1)
      );
    }
    const [u0, v0, u1, v1, u2, v2] = triangle.uv;
    rasterizeLiveryUv(projected as LiveryAtlasTriangle['uv'], LETTERING_GRID_WIDTH, LETTERING_GRID_HEIGHT, (pixel, a, b, c) => {
      if (covered[pixel]) return;
      const u = a * u0 + b * u1 + c * u2, v = a * v0 + b * v1 + c * v2;
      if (u < 0 || u >= 1 || v <= 0 || v > 1) return;
      const texel = Math.floor((1 - v) * atlas.height) * atlas.width + Math.floor(u * atlas.width);
      if (atlas.regions[texel] === triangle.panelBit && atlas.owners[texel] > 0) covered[pixel] = 1;
    });
  }
  return covered;
}

function fitLetteringToCoverage(
  coverage: Uint8Array,
  bounds: Panel3DBounds,
  centerRight: number,
  centerUp: number,
  halfWidth: number,
  halfHeight: number,
  occupied: PreparedTextProjection[]
): { right: number; up: number; scale: number } | null {
  const width = bounds.maxRight - bounds.minRight;
  const height = bounds.maxUp - bounds.minUp;
  const offsets = [0, -0.035, 0.035, -0.075, 0.075, -0.13, 0.13, -0.21, 0.21];
  for (const scale of [1, 0.9, 0.78, 0.66]) {
    const rx = halfWidth * scale, ry = halfHeight * scale;
    let best: { right: number; up: number; scale: number; cost: number } | null = null;
    for (const dy of offsets) for (const dx of offsets) {
      const right = centerRight + dx * width, up = centerUp + dy * height;
      if (right - rx < bounds.minRight || right + rx > bounds.maxRight ||
          up - ry < bounds.minUp || up + ry > bounds.maxUp) continue;
      if (occupied.some((placement) =>
        Math.abs(right - placement.centerRight) < rx + placement.halfWidthWorld &&
        Math.abs(up - placement.centerUp) < ry + placement.halfHeightWorld
      )) continue;
      const cost = Math.hypot(dx, dy);
      if (best && cost >= best.cost) continue;

      let hits = 0;
      for (let row = 0; row < 7; row++) for (let col = 0; col < 13; col++) {
        const sampleRight = right + (col / 6 - 1) * rx * 0.94;
        const sampleUp = up + (row / 3 - 1) * ry * 0.90;
        const gx = Math.floor((sampleRight - bounds.minRight) / width * LETTERING_GRID_WIDTH);
        const gy = Math.floor((bounds.maxUp - sampleUp) / height * LETTERING_GRID_HEIGHT);
        hits += coverage[gy * LETTERING_GRID_WIDTH + gx] || 0;
      }
      if (hits >= 89) best = { right, up, scale, cost };
    }
    if (best) return best;
  }
  return null;
}

function prepareTextProjections(
  texts: LiveryStudioTextSpec[],
  validation: LiveryStudioTargetValidation,
  globalBounds: VehicleGlobalBounds,
  panelBounds: Partial<Record<LiveryStudioPanelId, Panel3DBounds>>,
  renderTextBitmap: TextBitmapRenderer,
  emblem: TextBitmap | undefined,
  photoMatch: boolean,
  triangles: LiveryAtlasTriangle[],
  atlas: ReturnType<typeof mapLiveryAtlas>
): {
  prepared: PreparedTextProjection[];
  skipped: Array<{ id: string; text: string; panel: LiveryStudioPanelId; reason: string }>;
} {
  const prepared: PreparedTextProjection[] = [];
  const coverageByPanel = new Map<LiveryStudioPanelId, Uint8Array>();
  const skipped: Array<{ id: string; text: string; panel: LiveryStudioPanelId; reason: string }> = [];

  const spanY = Math.max(0.2, globalBounds.maxY - globalBounds.minY);
  const spanZ = Math.max(0.4, globalBounds.maxZ - globalBounds.minZ);

  for (const spec of texts) {
    const cleanText = spec.text.trim();
    if (!cleanText) continue;
    const pv = validation.panels[spec.panel];
    if (!pv || !pv.canPlaceIndependentText) {
      skipped.push({
        id: spec.id,
        text: cleanText,
        panel: spec.panel,
        reason: pv?.reason || `Panel ${spec.panel} has no verified independent UV mapping.`,
      });
      continue;
    }
    const pb = panelBounds[spec.panel];
    if (!pb) {
      skipped.push({
        id: spec.id,
        text: cleanText,
        panel: spec.panel,
        reason: `No 3D geometry bounds found for ${spec.panel}.`,
      });
      continue;
    }

    const bitmap = spec.artwork === 'emblem' ? emblem : renderTextBitmap({
      text: cleanText,
      color: sanitizeHexColor(spec.color, '#111827'),
      outlineColor: spec.outlineColor ? sanitizeHexColor(spec.outlineColor, '#FFFFFF') : undefined,
      bold: spec.bold !== false,
    });
    if (!bitmap || bitmap.width === 0 || bitmap.height === 0) {
      if (spec.artwork) skipped.push({ id: spec.id, text: cleanText, panel: spec.panel, reason: 'No emblem image is available.' });
      continue;
    }

    const basis = getLiveryPlacementBasis(spec.panel, photoMatch);
    const panelRightSpan = Math.max(0.15, pb.maxRight - pb.minRight);
    const panelUpSpan = Math.max(0.12, pb.maxUp - pb.minUp);
    const bitmapAspect = bitmap.width / bitmap.height;

    let centerRight: number;
    let centerUp: number;
    let halfHeightWorld: number;
    let halfWidthWorld: number;

    if (spec.panel === 'left_side' || spec.panel === 'right_side') {
      // Semantic alongNorm: 0 = rear (minZ), 1 = front (maxZ), so 0.5 = mid doors on BOTH sides.
      const targetZ = globalBounds.minZ + clamp(spec.alongNorm, 0.12, 0.88) * spanZ;
      const targetY = globalBounds.minY + clamp(spec.heightNorm, 0.14, 0.82) * spanY;
      // Convert (targetY, targetZ) into panel viewer basis (right, up)
      centerRight = targetZ * basis.right[2];
      centerUp = targetY * basis.up[1];
      const maxWidth = Math.min(panelRightSpan * 0.72, spanZ * 0.42);
      const desiredHeight = clamp(spec.sizeNorm, 0.03, 0.30) * spanY;
      halfHeightWorld = Math.min(desiredHeight * 0.5, panelUpSpan * 0.32);
      halfWidthWorld = halfHeightWorld * bitmapAspect;
      if (halfWidthWorld * 2 > maxWidth) {
        halfWidthWorld = maxWidth * 0.5;
        halfHeightWorld = halfWidthWorld / bitmapAspect;
      }
    } else {
      // Hood, roof, trunk, rear bumper: center across vehicle centerline with alongNorm along panel Up axis
      const lateralFrac = clamp(spec.heightNorm, -0.35, 0.35);
      centerRight = (pb.minRight + pb.maxRight) * 0.5 + lateralFrac * panelRightSpan;
      // alongNorm: 0 = rear edge (maxUp on hood/roof where up=-Z), 1 = front edge (minUp on hood/roof)
      const upT = spec.panel === 'hood' || spec.panel === 'roof' ? 1 - clamp(spec.alongNorm, 0.18, 0.82) : clamp(spec.alongNorm, 0.18, 0.82);
      centerUp = pb.minUp + upT * panelUpSpan;
      const maxWidth = panelRightSpan * 0.76;
      const desiredHeight = clamp(spec.sizeNorm, 0.03, 0.32) * Math.min(panelRightSpan, panelUpSpan * 1.4);
      halfHeightWorld = Math.min(desiredHeight * 0.5, panelUpSpan * 0.36);
      halfWidthWorld = halfHeightWorld * bitmapAspect;
      if (halfWidthWorld * 2 > maxWidth) {
        halfWidthWorld = maxWidth * 0.5;
        halfHeightWorld = halfWidthWorld / bitmapAspect;
      }
    }

    let coverage = coverageByPanel.get(spec.panel);
    if (!coverage) {
      coverage = measureLetteringCoverage(spec.panel, pb, basis, triangles, atlas);
      coverageByPanel.set(spec.panel, coverage);
    }
    const occupied = photoMatch ? prepared.filter((placement) => placement.spec.panel === spec.panel) : [];
    const fit = fitLetteringToCoverage(coverage, pb, centerRight, centerUp, halfWidthWorld, halfHeightWorld, occupied);
    if (!fit) {
      skipped.push({
        id: spec.id, text: cleanText, panel: spec.panel,
        reason: occupied.length
          ? 'No continuous UV region fits this placement clear of earlier artwork.'
          : 'No continuous UV region fits the full lettering.',
      });
      continue;
    }
    prepared.push({
      spec,
      bitmap,
      right: basis.right,
      up: basis.up,
      normal: basis.normal,
      centerRight: fit.right,
      centerUp: fit.up,
      halfWidthWorld: halfWidthWorld * fit.scale,
      halfHeightWorld: halfHeightWorld * fit.scale,
    });
  }

  return { prepared, skipped };
}

function sampleBitmapBilinear(
  bitmap: TextBitmap,
  tu: number,
  tv: number
): [number, number, number, number] | null {
  if (tu < 0 || tu > 1 || tv < 0 || tv > 1) return null;
  const fx = tu * (bitmap.width - 1);
  const fy = tv * (bitmap.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(bitmap.width - 1, x0 + 1);
  const y1 = Math.min(bitmap.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const d = bitmap.data;
  const i00 = (y0 * bitmap.width + x0) * 4;
  const i10 = (y0 * bitmap.width + x1) * 4;
  const i01 = (y1 * bitmap.width + x0) * 4;
  const i11 = (y1 * bitmap.width + x1) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const a = d[i00 + 3] * w00 + d[i10 + 3] * w10 + d[i01 + 3] * w01 + d[i11 + 3] * w11;
  if (a < 4) return null;
  const r = d[i00] * w00 + d[i10] * w10 + d[i01] * w01 + d[i11] * w11;
  const g = d[i00 + 1] * w00 + d[i10 + 1] * w10 + d[i01 + 1] * w01 + d[i11 + 1] * w11;
  const b = d[i00 + 2] * w00 + d[i10 + 2] * w10 + d[i01 + 2] * w01 + d[i11 + 2] * w11;
  return [r, g, b, a / 255];
}

function assertBakeDimensions(width: number, height: number): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
    width > 8192 || height > 8192 || width * height > 33_554_432) {
    throw new Error('The atlas exceeds Livery Studio’s supported bake dimensions.');
  }
}

function dilateUvSeams(pixels: Uint8ClampedArray, mask: Uint8Array, width: number, height: number, passes = 2): void {
  let currentMask = mask;
  for (let pass = 0; pass < passes; pass++) {
    const nextMask = new Uint8Array(currentMask);
    const nextPixels = new Uint8ClampedArray(pixels);
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x;
        if (currentMask[idx]) continue;
        let rSum = 0, gSum = 0, bSum = 0, aSum = 0, count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          const nRow = ny * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = nRow + nx;
            if (!currentMask[nIdx]) continue;
            const pOff = nIdx * 4;
            rSum += pixels[pOff];
            gSum += pixels[pOff + 1];
            bSum += pixels[pOff + 2];
            aSum += pixels[pOff + 3];
            count++;
          }
        }
        if (count > 0) {
          const outOff = idx * 4;
          nextPixels[outOff] = Math.round(rSum / count);
          nextPixels[outOff + 1] = Math.round(gSum / count);
          nextPixels[outOff + 2] = Math.round(bSum / count);
          nextPixels[outOff + 3] = Math.round(aSum / count);
          nextMask[idx] = 1;
        }
      }
    }
    pixels.set(nextPixels);
    currentMask = nextMask;
  }
}

/**
 * Deterministically projects a Livery Studio V1 concept (base coat, 3D-continuous stripes,
 * and upright viewer-aligned panel text) directly onto verified authored UV triangles at
 * the original texture's exact dimensions. Never invents UV rectangles or mutates geometry.
 */
export function bakeLiveryStudioConcept(
  concept: LiveryStudioConcept,
  parts: UvMappablePart[],
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  preferredTarget: string | null | undefined,
  ytdEntries: YtdTextureEntry[],
  options: {
    renderTextBitmap?: TextBitmapRenderer;
    targetDimensions?: { width: number; height: number };
    sourcePixels?: Uint8ClampedArray;
    emblem?: TextBitmap;
    samplePhoto?: (partId:string, point:[number,number,number]) => [number,number,number,number] | undefined;
  } = {}
): LiveryStudioBakeResult {
  const { validation, triangles, globalBounds, projectionBounds, panelBounds, atlas: reducedAtlas } = collectVerifiedGeometry(
    parts,
    uvAnalysis,
    preferredTarget,
    ytdEntries,
    concept.photoMatch
  );
  if (!validation.canBake || !validation.targetTextureName) {
    throw new Error(validation.blockers[0] || 'This vehicle does not have a verified non-overlapping livery UV layout.');
  }

  const width = options.targetDimensions?.width ?? validation.width;
  const height = options.targetDimensions?.height ?? validation.height;
  assertBakeDimensions(width, height);
  const pixelCount = width * height;
  const { sourcePixels } = options;
  if (sourcePixels && sourcePixels.length !== pixelCount * 4) {
    throw new Error('Source texture pixels do not match the bake dimensions.');
  }
  const pixels = new Uint8ClampedArray(pixelCount * 4);
  const paintedMask = new Uint8Array(pixelCount);
  const [baseR, baseG, baseB] = hexToRgb(concept.baseColor);

  if (sourcePixels) {
    pixels.set(sourcePixels);
  } else if (!validation.preserveSourceAlpha) {
    // When no original exists, neutral paint is the fallback outside verified geometry.
    pixels.fill(255);
  }

  const textRenderer = options.renderTextBitmap ?? renderBrowserTextBitmap;
  const { prepared: preparedTexts, skipped: skippedTexts } = prepareTextProjections(
    concept.texts || [],
    validation,
    projectionBounds,
    panelBounds,
    textRenderer,
    options.emblem,
    concept.photoMatch === true,
    triangles,
    reducedAtlas
  );

  // Filter stripes to verified panels only
  const activeStripes = (concept.stripes || [])
    .filter((stripe) => stripe.panels.some((panel) => validation.panels[panel]?.canBakeStripes))
    .map((stripe) => ({ ...stripe, primaryRgb: hexToRgb(stripe.color), secondaryRgb: hexToRgb(stripe.secondaryColor || stripe.color) }));

  const stripesByPanel = new Map<LiveryStudioPanelId, typeof activeStripes>();
  const textsByPanel = new Map<LiveryStudioPanelId, PreparedTextProjection[]>();
  for (const panelId of LIVERY_STUDIO_PANELS) {
    stripesByPanel.set(
      panelId,
      activeStripes.filter((stripe) => stripe.panels.includes(panelId) && validation.panels[panelId].canBakeStripes)
    );
    textsByPanel.set(
      panelId,
      preparedTexts.filter((proj) => proj.spec.panel === panelId)
    );
  }

  const atlas = width === reducedAtlas.width && height === reducedAtlas.height
    ? reducedAtlas : mapLiveryAtlas(triangles, width, height, globalBounds);
  const printedTexts = new Set<PreparedTextProjection>();
  for (let tIdx = 0; tIdx < triangles.length; tIdx++) {
    const tri = triangles[tIdx];
    const { panel } = tri;
    if (tri.protected || !isLiveryStudioPanel(panel) || !validation.panels[panel].canBakeStripes) continue;
    const panelStripes = concept.photoMatch && panel === 'trunk' && tri.facing <= 0.25
      ? [] : stripesByPanel.get(panel) ?? [];
    const panelTexts = tri.facing > 0.25 ? textsByPanel.get(panel) ?? [] : [];
    rasterizeLiveryUv(tri.uv, width, height, (pixelIdx, w0, w1, w2, _u, _v, tiled) => {
      const owner = atlas.owners[pixelIdx];
      if (tiled || atlas.regions[pixelIdx] !== tri.panelBit || Math.abs(owner) !== tIdx + 1) return;
      paintedMask[pixelIdx] = 1;

      const outOff = pixelIdx * 4;
      let outAlpha = validation.preserveSourceAlpha ? (sourcePixels?.[outOff + 3] ?? 0) : 255;
      let outR = baseR;
      let outG = baseG;
      let outB = baseB;

      const [wx, wy, wz] = trianglePosition(tri, w0, w1, w2);
      if (owner > 0 && options.samplePhoto) {
        const sampled = options.samplePhoto(tri.partId,[wx,wy,wz]);
        if (sampled) {
          const [red,green,blue,alpha]=sampled;
          const remainder=outAlpha/255*(1-alpha), combined=alpha+remainder;
          outR=(red*alpha+outR*remainder)/combined;
          outG=(green*alpha+outG*remainder)/combined;
          outB=(blue*alpha+outB*remainder)/combined;
          outAlpha=combined*255;
        }
      }

      for (let s = 0; owner > 0 && s < panelStripes.length; s++) {
        const rgb = evaluateStripeAt3DPoint(panelStripes[s], panel, wx, wy, wz, projectionBounds);
        if (rgb) {
          outAlpha = 255;
          outR = rgb[0];
          outG = rgb[1];
          outB = rgb[2];
        }
      }

      for (let ti = 0; owner > 0 && ti < panelTexts.length; ti++) {
        const proj = panelTexts[ti];
        const rCoord = wx * proj.right[0] + wy * proj.right[1] + wz * proj.right[2];
        const uCoord = wx * proj.up[0] + wy * proj.up[1] + wz * proj.up[2];
        const tu = (rCoord - proj.centerRight) / (proj.halfWidthWorld * 2) + 0.5;
        const tv = 0.5 - (uCoord - proj.centerUp) / (proj.halfHeightWorld * 2);
        const sampled = sampleBitmapBilinear(proj.bitmap, tu, tv);
        if (sampled) {
          printedTexts.add(proj);
          const alpha = sampled[3];
          const remaining = (outAlpha / 255) * (1 - alpha);
          const combined = alpha + remaining;
          outR = Math.round((sampled[0] * alpha + outR * remaining) / combined);
          outG = Math.round((sampled[1] * alpha + outG * remaining) / combined);
          outB = Math.round((sampled[2] * alpha + outB * remaining) / combined);
          outAlpha = Math.round(combined * 255);
        }
      }

      pixels[outOff] = outR;
      pixels[outOff + 1] = outG;
      pixels[outOff + 2] = outB;
      pixels[outOff + 3] = outAlpha;
    });
  }

  if (!sourcePixels && !atlas.regions.some((region) => region & (region - 1) || region & PROTECTED_TEXEL)) {
    dilateUvSeams(pixels, paintedMask, width, height, 2);
  }

  const placedTexts: LiveryStudioBakeResult['placedTexts'] = [];
  for (const projection of preparedTexts) {
    const { id, text, panel } = projection.spec;
    if (printedTexts.has(projection)) placedTexts.push({ id, text, panel });
    else skippedTexts.push({ id, text, panel, reason: 'Lettering did not intersect any forward-facing UV triangles.' });
  }
  return {
    width,
    height,
    pixels,
    targetTextureName: validation.targetTextureName,
    preserveSourceAlpha: validation.preserveSourceAlpha,
    validation,
    placedTexts,
    skippedTexts,
    appliedStripes: activeStripes.length,
  };
}

export function bakeLiveryStudioConceptToDataUrl(
  concept: LiveryStudioConcept,
  parts: UvMappablePart[],
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  preferredTarget: string | null | undefined,
  ytdEntries: YtdTextureEntry[],
  sourceImage?: HTMLImageElement | null,
  emblem?: TextBitmap
): LiveryStudioBakeResult & { dataUrl: string } {
  const target = resolveLiveryStudioTargetTexture(parts, uvAnalysis, preferredTarget);
  const { width, height } = getUvTemplateExportSize('original', ytdEntries, target);
  assertBakeDimensions(width, height);
  let sourcePixels = sourceImage ? readStudioRgbaPng(sourceImage.src, width, height) : undefined;
  if (sourceImage && !sourcePixels) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas context is unavailable for livery baking.');
    ctx.drawImage(sourceImage, 0, 0, width, height);
    sourcePixels = ctx.getImageData(0, 0, width, height).data;
  }
  const result = bakeLiveryStudioConcept(concept, parts, uvAnalysis, preferredTarget, ytdEntries, { sourcePixels, emblem });
  return { ...result, dataUrl: encodeRgbaPngDataUrl(result.pixels, result.width, result.height) };
}

/** Sanitizes and normalizes an AI- or fallback-generated concept against verified panels. */
export function sanitizeLiveryStudioConcept(
  raw: Partial<LiveryStudioConcept>,
  index: number,
  availablePanels: LiveryStudioPanelId[],
  textEligiblePanels: Array<Exclude<LiveryStudioPanelId, 'bumper_front'>>,
  { photoMatch = false, hasEmblem = false }: { photoMatch?: boolean; hasEmblem?: boolean } = {}
): LiveryStudioConcept {
  const allowedPanelSet = new Set(availablePanels);
  const allowedTextPanelSet = new Set(textEligiblePanels);
  const baseColor = sanitizeHexColor(raw.baseColor, '#E5E7EB');
  const accentColor = sanitizeHexColor(raw.accentColor, '#0052CC');
  const secondaryColor = sanitizeHexColor(raw.secondaryColor, '#D8FF00');

  const validPatterns: LiveryStripePattern[] = ['solid', 'double', 'diagonal_chevron', 'battenburg'];
  const stripes: LiveryStudioStripeSpec[] = (Array.isArray(raw.stripes) ? raw.stripes : [])
    .slice(0, 6)
    .map((s, sIdx) => {
      const panels = (Array.isArray(s?.panels) ? s.panels : [])
        .filter((p): p is LiveryStudioPanelId => typeof p === 'string' && allowedPanelSet.has(p as LiveryStudioPanelId));
      const pattern = validPatterns.includes(s?.pattern as LiveryStripePattern)
        ? (s!.pattern as LiveryStripePattern)
        : 'solid';
      return {
        id: typeof s?.id === 'string' && s.id.trim() ? s.id.trim() : `stripe_${index}_${sIdx}`,
        label: typeof s?.label === 'string' && s.label.trim() ? s.label.trim().slice(0, 60) : 'Body Stripe',
        color: sanitizeHexColor(s?.color, accentColor),
        secondaryColor: s?.secondaryColor ? sanitizeHexColor(s.secondaryColor, secondaryColor) : undefined,
        pattern,
        panels,
        heightNorm: clamp(Number(s?.heightNorm ?? 0.44), 0.1, 0.88),
        thicknessNorm: clamp(Number(s?.thicknessNorm ?? 0.16), photoMatch ? 0.012 : 0.03, 0.36),
        startZNorm: s?.startZNorm !== undefined ? clamp(Number(s.startZNorm), 0, 1) : 0,
        endZNorm: s?.endZNorm !== undefined ? clamp(Number(s.endZNorm), 0, 1) : 1,
        angleDeg: s?.angleDeg !== undefined ? clamp(Number(s.angleDeg), -55, 55) : 26,
        widthNorm: s?.widthNorm !== undefined ? clamp(Number(s.widthNorm), 0.06, photoMatch ? 1 : 0.72) : photoMatch ? 1 : 0.24,
        ...(photoMatch && {
          rearHorizontal: true,
          endHeightNorm: s?.endHeightNorm === undefined ? undefined : clamp(Number(s.endHeightNorm), 0.1, 0.88),
          repeatCount: s?.repeatCount === undefined ? undefined : Math.round(clamp(Number(s.repeatCount), 1, 24)),
        }),
      };
    })
    .filter((s) => s.panels.length > 0);

  const texts: LiveryStudioTextSpec[] = (Array.isArray(raw.texts) ? raw.texts : [])
    .slice(0, photoMatch ? 14 : 8)
    .map((t, tIdx) => {
      const panel = t?.panel as Exclude<LiveryStudioPanelId, 'bumper_front'>;
      const text = typeof t?.text === 'string' ? t.text.trim().slice(0, 28) : '';
      return {
        id: typeof t?.id === 'string' && t.id.trim() ? t.id.trim() : `text_${index}_${tIdx}`,
        text,
        color: sanitizeHexColor(t?.color, '#111827'),
        outlineColor: t?.outlineColor ? sanitizeHexColor(t.outlineColor, '#FFFFFF') : undefined,
        panel,
        alongNorm: clamp(Number(t?.alongNorm ?? 0.5), 0.15, 0.85),
        heightNorm:
          panel === 'left_side' || panel === 'right_side'
            ? clamp(Number(t?.heightNorm ?? 0.34), 0.16, 0.78)
            : clamp(Number(t?.heightNorm ?? 0), -0.35, 0.35),
        sizeNorm: clamp(Number(t?.sizeNorm ?? 0.14), photoMatch ? 0.03 : 0.08, 0.28),
        bold: t?.bold !== false,
        ...(hasEmblem && t?.artwork === 'emblem' ? { artwork: 'emblem' as const } : {}),
      };
    })
    .filter((t) => Boolean(t.text) && allowedTextPanelSet.has(t.panel));

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `livery_v1_${index + 1}`,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 64) : `Concept ${index + 1}`,
    subtitle: typeof raw.subtitle === 'string' && raw.subtitle.trim() ? raw.subtitle.trim().slice(0, 80) : 'Custom body stripe & lettering',
    rationale: typeof raw.rationale === 'string' && raw.rationale.trim() ? raw.rationale.trim().slice(0, 240) : 'Projected onto verified body panels using 3D geometry.',
    baseColor,
    accentColor,
    secondaryColor,
    stripes,
    texts,
    ...(photoMatch && { photoMatch: true }),
  };
}
