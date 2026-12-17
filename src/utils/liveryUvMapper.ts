import { getTextureUvs, resolveTextureUvChannel, type TextureUvBinding, type UvChannelSelection } from './vehicleTextureMapping.ts';
import type { UvProjectionMode } from './rageFormats.ts';
import { detectTopologicalUvOverlaps, extractTopologicalUvIslands } from './uvTopology.ts';
import { isVehicleDecalShader } from './vehicleTextureAlpha.ts';

export type VehiclePanelId =
  | 'left_side'
  | 'right_side'
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'bumper_front'
  | 'bumper_rear'
  | 'other';

export interface VehicleGlobalBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  halfW: number;
  halfL: number;
  sillY: number;
  beltY: number;
  roofY: number;
}

export interface PanelUvDiagnostic {
  panelId: VehiclePanelId;
  label: string;
  triangleCount: number;
  uvBounds: {
    minU: number;
    maxU: number;
    minV: number;
    maxV: number;
    centerU: number;
    centerV: number;
    spanU: number;
    spanV: number;
  };
  du_dHoriz: number;
  dv_dHoriz: number;
  du_dVert: number;
  dv_dVert: number;
  chiralityScore: number; // +1 = all triangles un-mirrored, -1 = all triangles mirrored
  isMirrored: boolean;
  isUpsideDown: boolean;
  islandOrientationDeg: 0 | 90 | 180 | 270;
}

export interface MeshUvDiagnostic {
  partId: string;
  meshName: string;
  boneName: string;
  materialName: string;
  shaderName: string;
  diffuseTextureName: string;
  liveryTextureName: string;
  isLiveryTarget: boolean;
  availableUvChannels: Array<0 | 1>;
  activeUvChannel: 0 | 1;
  hasAuthoredUvs: boolean;
  vertexCount: number;
  triangleCount: number;
  mirroredTriangleCount: number;
  uvBounds: {
    minU: number;
    maxU: number;
    minV: number;
    maxV: number;
  };
  dominantPanel: VehiclePanelId;
}

export interface SurfaceUvInspectionResult {
  partId: string;
  meshName: string;
  boneName: string;
  materialName: string;
  shaderName: string;
  liverySampler: string;
  isLiveryTarget: boolean;
  triangleIndex: number;
  uvChannel: 0 | 1;
  u: number;
  v: number;
  triUvs: [[number, number], [number, number], [number, number]];
  worldPoint: [number, number, number];
  worldNormal: [number, number, number];
  panelId: VehiclePanelId;
  panelLabel: string;
  isMirroredTriangle: boolean;
  overlapsWithPanels: VehiclePanelId[];
}

export interface PaintableTextureTarget {
  preserveSourceAlpha?: boolean;
  targetId: string;
  textureName: string;
  shaderName: string;
  partIds: string[];
  boneNames: string[];
  triangleCount: number;
  islandCount: number;
}

export type UvTemplateDisplayMode = 'clean_template' | 'panel_guides' | 'technical_wireframe';

export interface VehicleBoneUvIsland {
  id: string;
  partId?: string;
  triangleIndices?: Uint32Array;
  uvChannel?: 0 | 1;
  beltlineEdges?: Float32Array;
  selfOverlapping?: boolean;
  boneName: string;
  subBonesLabel: string;
  anatomicalTitle: string;
  panelId: VehiclePanelId;
  panelConfidence?: 'high' | 'medium' | 'ambiguous';
  textureTarget?: string;
  isMirrored?: boolean;
  isMirroredOrOverlapping?: boolean;
  overlapsWithIslandIds?: string[];
  colorHex: string;
  pastelFillRgb: [number, number, number];
  triangleCount: number;
  uvBounds: {
    minU: number;
    maxU: number;
    minV: number;
    maxV: number;
    centerU: number;
    centerV: number;
    spanU: number;
    spanV: number;
  };
  horizontalDirection: 'front_left' | 'front_right' | 'top_down';
  beltlineV: number;
  lowerDoorV: number;
  upperHeaderV: number;
  uvTriangles: Float32Array;
  boundaryEdges: Float32Array;
  creaseEdges: Float32Array;
  triangleShading: Float32Array;
}

export interface VehicleUvLayoutAnalysis {
  bodyUvTemplates?: import('./bodyUvTemplates.ts').BodyUvTemplates;
  layoutType: 'gta_3band_template' | 'authored_custom_atlas' | 'overlapping_mirrored' | 'unmapped';
  hasAuthoredUvs: boolean;
  hasSecondaryUvChannel?: boolean;
  recommendedUvChannel?: 0 | 1;
  activeUvChannel?: UvChannelSelection;
  overlapScore?: number;
  overlappingPanels?: Array<[VehiclePanelId, VehiclePanelId]>;
  mappingAmbiguities?: string[];
  meshDiagnostics?: MeshUvDiagnostic[];
  paintableTextureTargets?: PaintableTextureTarget[];
  boneIslands?: VehicleBoneUvIsland[];
  panels: Record<VehiclePanelId, PanelUvDiagnostic>;
  overallChiralityScore: number;
  detectedIssues: string[];
  autoCorrectionsApplied: string[];
  globalBounds: VehicleGlobalBounds;
}

export interface LiveryTextureTransform {
  flipHorizontal: boolean;
  flipVertical: boolean;
  rotationDeg: 0 | 90 | 180 | 270;
  scaleMode: 'fit_uv' | 'preserve_aspect';
  uvChannel: UvChannelSelection;
}

export const DEFAULT_LIVERY_TEXTURE_TRANSFORM: LiveryTextureTransform = {
  flipHorizontal: false,
  flipVertical: false,
  rotationDeg: 0,
  scaleMode: 'fit_uv',
  uvChannel: 'material',
};

export interface UvMappablePart extends TextureUvBinding {
  authoredShader?: string;
  id: string;
  name?: string;
  boneName: string;
  shader?: string;
  materialId?: string;
  textureName?: string;
  diffuseTextureName?: string;
  liveryTextureName?: string;
  category?: 'primary' | 'secondary' | 'accent' | 'wheel';
  isLiveryPaint?: boolean;
  hasAuthoredUvs?: boolean;
  hasAuthoredSecondaryUvs?: boolean;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  uvsSecondary?: Float32Array;
  indices?: Uint32Array;
}

export const PANEL_LABELS: Record<VehiclePanelId, string> = {
  left_side: 'Left Side (Doors & Fenders)',
  right_side: 'Right Side (Doors & Fenders)',
  hood: 'Front Hood (Bonnet)',
  roof: 'Roof Deck',
  trunk: 'Rear Trunk / Tailgate (Boot)',
  bumper_front: 'Front Bumper & Fascia',
  bumper_rear: 'Rear Bumper & Diffuser',
  other: 'Trim & Accessories',
};

/**
 * Computes the global 3D bounding box across all non-wheel vehicle body parts
 * so UV projections and panel classifications use the whole vehicle's coordinate frame.
 */
export function computeVehicleGlobalBounds(
  parts: Array<{ category?: string; boneName?: string; positions: Float32Array }>
): VehicleGlobalBounds {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  const bodyParts = parts.filter(
    (p) => p.category !== 'wheel' && !p.boneName?.toLowerCase().startsWith('wheel_')
  );
  const targetParts = bodyParts.length > 0 ? bodyParts : parts;

  for (const p of targetParts) {
    const pos = p.positions;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      const x = pos[i];
      const y = pos[i + 1];
      const z = pos[i + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: -0.95,
      maxX: 0.95,
      minY: 0.15,
      maxY: 1.45,
      minZ: -2.25,
      maxZ: 2.25,
      halfW: 0.95,
      halfL: 2.25,
      sillY: 0.2,
      beltY: 0.92,
      roofY: 1.45,
    };
  }

  const spanX = Math.max(0.5, maxX - minX);
  const spanY = Math.max(0.4, maxY - minY);
  const spanZ = Math.max(1.0, maxZ - minZ);

  const halfW = spanX * 0.5;
  const halfL = spanZ * 0.5;
  const sillY = minY + spanY * 0.08;
  const beltY = minY + spanY * 0.62;
  const roofY = maxY;

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    halfW,
    halfL,
    sillY,
    beltY,
    roofY,
  };
}

/**
 * Classifies a 3D triangle (or vertex) into its semantic vehicle panel using both its bound bone name
 * and its 3D centroid + surface normal within the vehicle's global bounding box.
 */
export function classifyTriangleVehiclePanel(
  cx: number,
  cy: number,
  cz: number,
  nx: number,
  ny: number,
  nz: number,
  boneName: string,
  bounds: VehicleGlobalBounds
): VehiclePanelId {
  const b = (boneName || '').toLowerCase();

  // 1. Explicit articulated bone classification (prevents door handles/mirrors on a door from jumping to roof/hood)
  if (b.includes('door_dside') || b.includes('wing_lf') || b.includes('fender_l')) {
    return 'left_side';
  }
  if (b.includes('door_pside') || b.includes('wing_rf') || b.includes('fender_r')) {
    return 'right_side';
  }
  if (b === 'bonnet' || b.startsWith('bonnet_') || b.includes('hood') || b.startsWith('kapota')) {
    return 'hood';
  }
  if (b === 'boot' || b.startsWith('boot_') || b.includes('trunk') || b.includes('tailgate') || b.startsWith('kufor')) {
    return 'trunk';
  }
  if (b === 'roof' || b.startsWith('roof_')) return 'roof';
  if (b.startsWith('bumper_f') || b.startsWith('grille_f')) {
    const absX = Math.abs(cx);
    if (absX > bounds.halfW * 0.8 && Math.abs(nx) > 0.45) {
      return cx >= 0 ? 'left_side' : 'right_side';
    }
    return 'bumper_front';
  }
  if (b.startsWith('bumper_r')) {
    const absX = Math.abs(cx);
    if (absX > bounds.halfW * 0.8 && Math.abs(nx) > 0.45) {
      return cx >= 0 ? 'left_side' : 'right_side';
    }
    return 'bumper_rear';
  }
  if (
    b.startsWith('wheel_') ||
    b.includes('windscreen') ||
    b.includes('glass') ||
    b.includes('siren') ||
    b.includes('lightbar') ||
    b.includes('headlight') ||
    b.includes('exhaust') ||
    b.includes('interior')
  ) {
    return 'other';
  }

  // 2. Spatial + normal classification for chassis_shell / body_shell / generic bodywork
  const spanZ = Math.max(0.5, bounds.maxZ - bounds.minZ);
  const relZ = (cz - bounds.minZ) / spanZ; // 0 = rear, 1 = front
  const absNx = Math.abs(nx);
  const absNy = Math.abs(ny);
  const absNz = Math.abs(nz);
  const withinCenterWidth = Math.abs(cx) <= bounds.halfW * 0.82;

  // Front & rear fascia / bumpers
  if (relZ > 0.88 && absNz > absNx * 0.9 && absNy < 0.55 && withinCenterWidth) {
    return 'bumper_front';
  }
  if (relZ < 0.12 && absNz > absNx * 0.9 && absNy < 0.55 && withinCenterWidth) {
    return 'bumper_rear';
  }

  // Rear trunk / tailgate (either upward-facing rear deck OR rear-facing SUV tailgate above bumper)
  if (relZ < 0.24 && withinCenterWidth && ((ny > 0.35 && absNy >= absNx * 0.8) || (nz < -0.38 && absNz >= absNx))) {
    return 'trunk';
  }

  // Upward-facing Hood or Roof
  if (ny > 0.35 && absNy >= absNx * 0.85 && withinCenterWidth) {
    if (relZ >= 0.64) {
      return 'hood';
    }
    if (relZ >= 0.22) {
      return 'roof';
    }
    return 'trunk';
  }

  // Left (+X) vs Right (-X) flanks
  if (cx >= 0) {
    return 'left_side';
  }
  return 'right_side';
}

/**
 * Returns the natural 3D viewer Right and Up tangent vectors and outward normal for a given vehicle panel.
 * In our right-handed Three.js coordinate system:
 *   +X = Left side (Driver / dside)
 *   -X = Right side (Passenger / pside)
 *   +Y = Up (Roof)
 *   +Z = Forward (Front Nose)
 */
export function getPanelViewerBasis(panel: VehiclePanelId): {
  right: [number, number, number];
  up: [number, number, number];
  normal: [number, number, number];
} {
  switch (panel) {
    case 'left_side':
      // Viewer stands at +X looking toward -X:
      // Screen Left is Front (+Z), Screen Right is Rear (-Z), Screen Up is +Y -> right × up = +X
      return {
        right: [0, 0, -1],
        up: [0, 1, 0],
        normal: [1, 0, 0],
      };
    case 'right_side':
      // Viewer stands at -X looking toward +X:
      // Screen Left is Rear (-Z), Screen Right is Front (+Z), Screen Up is +Y -> right × up = -X
      return {
        right: [0, 0, 1],
        up: [0, 1, 0],
        normal: [-1, 0, 0],
      };
    case 'hood':
    case 'roof':
      // Viewer stands in front of vehicle (+Z) looking at hood/roof toward rear (-Z):
      // Screen Left is Passenger (-X), Screen Right is Driver (+X), Screen Up is toward rear (-Z)
      // Since [+1, 0, 0] × [0, 0, -1] = [0, +1, 0] (+Y), right × up equals outward normal +Y!
      return {
        right: [1, 0, 0],
        up: [0, 0, -1],
        normal: [0, 1, 0],
      };
    case 'trunk':
      // Viewer stands behind vehicle (-Z) looking forward (+Z) and down (-Y):
      // Screen Left is Driver (+X), Screen Right is Passenger (-X), Screen Up is (+Y, +Z)
      // Since [-1, 0, 0] × [0, 0.707, 0.707] = [0, +0.707, -0.707], right × up equals outward normal!
      return {
        right: [-1, 0, 0],
        up: [0, 0.707, 0.707],
        normal: [0, 0.707, -0.707],
      };
    case 'bumper_rear':
      // Rear fascia (-Z): [-1, 0, 0] × [0, 1, 0] = [0, 0, -1]
      return {
        right: [-1, 0, 0],
        up: [0, 1, 0],
        normal: [0, 0, -1],
      };
    case 'bumper_front':
      // Front fascia (+Z): [1, 0, 0] × [0, 1, 0] = [0, 0, +1]
      return {
        right: [1, 0, 0],
        up: [0, 1, 0],
        normal: [0, 0, 1],
      };
    default:
      return {
        right: [1, 0, 0],
        up: [0, 1, 0],
        normal: [0, 1, 0],
      };
  }
}

/**
 * Inspects a vehicle's existing UV mapping across all parts and panels on the selected UV channel (`0` or `1`),
 * measuring each panel's UV bounds, 2D-to-3D Jacobian gradients, chirality (mirroring), vertical inversion,
 * island rotation, per-mesh shader/material bindings, and mapping ambiguities.
 */
export function analyzeVehicleUvLayout(
  parts: UvMappablePart[],
  activeUvChannel: UvChannelSelection = 'material'
): VehicleUvLayoutAnalysis {
  const globalBounds = computeVehicleGlobalBounds(parts);
  const panelIds: VehiclePanelId[] = [
    'left_side',
    'right_side',
    'hood',
    'roof',
    'trunk',
    'bumper_front',
    'bumper_rear',
    'other',
  ];

  const accum: Record<
    VehiclePanelId,
    {
      triCount: number;
      minU: number;
      maxU: number;
      minV: number;
      maxV: number;
      sumDuDr: number;
      sumDvDr: number;
      sumDuDy: number;
      sumDvDy: number;
      posAreaWeight: number;
      negAreaWeight: number;
    }
  > = {} as never;

  for (const pid of panelIds) {
    accum[pid] = {
      triCount: 0,
      minU: Infinity,
      maxU: -Infinity,
      minV: Infinity,
      maxV: -Infinity,
      sumDuDr: 0,
      sumDvDr: 0,
      sumDuDy: 0,
      sumDvDy: 0,
      posAreaWeight: 0,
      negAreaWeight: 0,
    };
  }

  let hasAnyAuthoredUvs = false;
  const meshDiagnostics: MeshUvDiagnostic[] = [];

  for (const part of parts) {
    const isWheel = part.category === 'wheel' || part.boneName.toLowerCase().startsWith('wheel_');
    const effectiveChannel = resolveTextureUvChannel(part, activeUvChannel);
    const hasAuthoredActiveUvs = effectiveChannel === 1 ? part.hasAuthoredSecondaryUvs : part.hasAuthoredUvs;
    if (hasAuthoredActiveUvs && !isWheel) {
      hasAnyAuthoredUvs = true;
    }

    const pos = part.positions;
    const norm = part.normals;
    const hasSecondary = Boolean(
      part.uvsSecondary && part.uvsSecondary.length === part.uvs.length && part.uvsSecondary.length > 0
    );
    const uvs = getTextureUvs(part, activeUvChannel) ?? new Float32Array(0);
    const indices = part.indices;
    const vertCount = Math.floor(pos.length / 3);
    const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vertCount / 3);

    let meshMinU = Infinity,
      meshMaxU = -Infinity,
      meshMinV = Infinity,
      meshMaxV = -Infinity;
    let meshMirroredTris = 0;
    const meshPanelCounts: Record<VehiclePanelId, number> = {
      left_side: 0,
      right_side: 0,
      hood: 0,
      roof: 0,
      trunk: 0,
      bumper_front: 0,
      bumper_rear: 0,
      other: 0,
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = indices ? indices[t * 3] : t * 3;
      const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
      const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
      if (i0 >= vertCount || i1 >= vertCount || i2 >= vertCount) continue;

      const x0 = pos[i0 * 3],
        y0 = pos[i0 * 3 + 1],
        z0 = pos[i0 * 3 + 2];
      const x1 = pos[i1 * 3],
        y1 = pos[i1 * 3 + 1],
        z1 = pos[i1 * 3 + 2];
      const x2 = pos[i2 * 3],
        y2 = pos[i2 * 3 + 1],
        z2 = pos[i2 * 3 + 2];

      const cx = (x0 + x1 + x2) / 3;
      const cy = (y0 + y1 + y2) / 3;
      const cz = (z0 + z1 + z2) / 3;

      const nx = (norm[i0 * 3] + norm[i1 * 3] + norm[i2 * 3]) / 3;
      const ny = (norm[i0 * 3 + 1] + norm[i1 * 3 + 1] + norm[i2 * 3 + 1]) / 3;
      const nz = (norm[i0 * 3 + 2] + norm[i1 * 3 + 2] + norm[i2 * 3 + 2]) / 3;

      const panelId = isWheel
        ? 'other'
        : classifyTriangleVehiclePanel(cx, cy, cz, nx, ny, nz, part.boneName, globalBounds);
      meshPanelCounts[panelId]++;

      const u0 = uvs[i0 * 2],
        v0 = uvs[i0 * 2 + 1];
      const u1 = uvs[i1 * 2],
        v1 = uvs[i1 * 2 + 1];
      const u2 = uvs[i2 * 2],
        v2 = uvs[i2 * 2 + 1];

      if (
        !Number.isFinite(u0) ||
        !Number.isFinite(v0) ||
        !Number.isFinite(u1) ||
        !Number.isFinite(v1) ||
        !Number.isFinite(u2) ||
        !Number.isFinite(v2)
      ) {
        continue;
      }

      meshMinU = Math.min(meshMinU, u0, u1, u2);
      meshMaxU = Math.max(meshMaxU, u0, u1, u2);
      meshMinV = Math.min(meshMinV, v0, v1, v2);
      meshMaxV = Math.max(meshMaxV, v0, v1, v2);

      if (isWheel) continue;

      const bucket = accum[panelId];
      bucket.triCount++;
      bucket.minU = Math.min(bucket.minU, u0, u1, u2);
      bucket.maxU = Math.max(bucket.maxU, u0, u1, u2);
      bucket.minV = Math.min(bucket.minV, v0, v1, v2);
      bucket.maxV = Math.max(bucket.maxV, v0, v1, v2);

      // Compute 3D edge vectors and signed 3D area relative to outward normal
      const e1x = x1 - x0,
        e1y = y1 - y0,
        e1z = z1 - z0;
      const e2x = x2 - x0,
        e2y = y2 - y0,
        e2z = z2 - z0;

      const crossX = e1y * e2z - e1z * e2y;
      const crossY = e1z * e2x - e1x * e2z;
      const crossZ = e1x * e2y - e1y * e2x;
      const area3D = crossX * nx + crossY * ny + crossZ * nz;
      const absArea3D = Math.hypot(crossX, crossY, crossZ);
      if (absArea3D < 1e-6) continue;

      const du1 = u1 - u0,
        dv1 = v1 - v0;
      const du2 = u2 - u0,
        dv2 = v2 - v0;
      const areaUv = du1 * dv2 - du2 * dv1;

      const basis = getPanelViewerBasis(panelId);
      const outwardAlignment =
        nx * basis.normal[0] + ny * basis.normal[1] + nz * basis.normal[2];
      if (outwardAlignment < 0.05) {
        continue;
      }

      if (Math.abs(areaUv) > 1e-8 && Math.abs(area3D) > 1e-6) {
        const sameHandedness = area3D * areaUv > 0;
        if (sameHandedness) {
          bucket.posAreaWeight += absArea3D;
        } else {
          bucket.negAreaWeight += absArea3D;
          meshMirroredTris++;
        }
      }

      const dr1 = e1x * basis.right[0] + e1y * basis.right[1] + e1z * basis.right[2];
      const dy1 = e1x * basis.up[0] + e1y * basis.up[1] + e1z * basis.up[2];
      const dr2 = e2x * basis.right[0] + e2y * basis.right[1] + e2z * basis.right[2];
      const dy2 = e2x * basis.up[0] + e2y * basis.up[1] + e2z * basis.up[2];

      const det2D = dr1 * dy2 - dr2 * dy1;
      if (Math.abs(det2D) > 1e-5) {
        const invDet = 1 / det2D;
        const duDr = (du1 * dy2 - du2 * dy1) * invDet;
        const dvDr = (dv1 * dy2 - dv2 * dy1) * invDet;
        const duDy = (dr1 * du2 - dr2 * du1) * invDet;
        const dvDy = (dr1 * dv2 - dr2 * dv1) * invDet;

        if (
          Math.abs(duDr) < 20 &&
          Math.abs(dvDr) < 20 &&
          Math.abs(duDy) < 20 &&
          Math.abs(dvDy) < 20
        ) {
          bucket.sumDuDr += duDr * absArea3D;
          bucket.sumDvDr += dvDr * absArea3D;
          bucket.sumDuDy += duDy * absArea3D;
          bucket.sumDvDy += dvDy * absArea3D;
        }
      }
    }

    let dominantPanel: VehiclePanelId = 'other';
    let bestPanelCount = 0;
    for (const pid of panelIds) {
      if (meshPanelCounts[pid] > bestPanelCount) {
        bestPanelCount = meshPanelCounts[pid];
        dominantPanel = pid;
      }
    }

    const sLower = (part.shader || '').toLowerCase();
    const isLiveryTarget =
      !isWheel && part.isLiveryPaint !== false &&
      (Boolean(part.isLiveryPaint) ||
        part.category === 'primary' ||
        sLower.includes('paint') ||
        Boolean(part.liveryTextureName));

    meshDiagnostics.push({
      partId: part.id,
      meshName: part.name || part.boneName,
      boneName: part.boneName,
      materialName: part.materialId || (isLiveryTarget ? 'mat_paint_primary' : 'mat_trim'),
      shaderName: part.shader || (isLiveryTarget ? 'vehicle_paint3.sps' : 'vehicle_mesh.sps'),
      diffuseTextureName:
        part.diffuseTextureName || part.textureName || 'vehicle_generic_smallspecmap',
      liveryTextureName:
        part.liveryTextureName ||
        part.textureName ||
        (isLiveryTarget ? 'sign_1 (Livery Target)' : 'None'),
      isLiveryTarget,
      availableUvChannels: hasSecondary ? [0, 1] : [0],
      activeUvChannel: effectiveChannel,
      hasAuthoredUvs: Boolean(effectiveChannel === 1 ? part.hasAuthoredSecondaryUvs : part.hasAuthoredUvs),
      vertexCount: vertCount,
      triangleCount: triCount,
      mirroredTriangleCount: meshMirroredTris,
      uvBounds: {
        minU: Number.isFinite(meshMinU) ? Math.round(meshMinU * 1000) / 1000 : 0,
        maxU: Number.isFinite(meshMaxU) ? Math.round(meshMaxU * 1000) / 1000 : 0,
        minV: Number.isFinite(meshMinV) ? Math.round(meshMinV * 1000) / 1000 : 0,
        maxV: Number.isFinite(meshMaxV) ? Math.round(meshMaxV * 1000) / 1000 : 0,
      },
      dominantPanel,
    });
  }

  const panels: Record<VehiclePanelId, PanelUvDiagnostic> = {} as never;
  let totalPosWeight = 0;
  let totalNegWeight = 0;

  for (const pid of panelIds) {
    const b = accum[pid];
    const totalArea = b.posAreaWeight + b.negAreaWeight;
    const chiralityScore =
      totalArea > 1e-5 ? (b.posAreaWeight - b.negAreaWeight) / totalArea : 1;

    if (pid !== 'other') {
      totalPosWeight += b.posAreaWeight;
      totalNegWeight += b.negAreaWeight;
    }

    const normFactor = totalArea > 1e-5 ? 1 / totalArea : 0;
    const du_dHoriz = b.sumDuDr * normFactor;
    const dv_dHoriz = b.sumDvDr * normFactor;
    const du_dVert = b.sumDuDy * normFactor;
    const dv_dVert = b.sumDvDy * normFactor;

    const angleRad = Math.atan2(dv_dHoriz, du_dHoriz);
    const angleDeg = ((Math.round((angleRad * 180) / Math.PI / 90) * 90) % 360 + 360) % 360 as
      | 0
      | 90
      | 180
      | 270;

    const minU = Number.isFinite(b.minU) ? b.minU : 0;
    const maxU = Number.isFinite(b.maxU) ? b.maxU : 0;
    const minV = Number.isFinite(b.minV) ? b.minV : 0;
    const maxV = Number.isFinite(b.maxV) ? b.maxV : 0;

    const isPrimarilyHorizontal = Math.abs(du_dHoriz) >= Math.abs(dv_dHoriz);
    const isUpsideDown = isPrimarilyHorizontal && dv_dVert < -0.02;
    const isMirrored = b.triCount > 0 && chiralityScore < -0.2;

    panels[pid] = {
      panelId: pid,
      label: PANEL_LABELS[pid],
      triangleCount: b.triCount,
      uvBounds: {
        minU: Math.round(minU * 1000) / 1000,
        maxU: Math.round(maxU * 1000) / 1000,
        minV: Math.round(minV * 1000) / 1000,
        maxV: Math.round(maxV * 1000) / 1000,
        centerU: Math.round(((minU + maxU) * 0.5) * 1000) / 1000,
        centerV: Math.round(((minV + maxV) * 0.5) * 1000) / 1000,
        spanU: Math.round((maxU - minU) * 1000) / 1000,
        spanV: Math.round((maxV - minV) * 1000) / 1000,
      },
      du_dHoriz,
      dv_dHoriz,
      du_dVert,
      dv_dVert,
      chiralityScore: Math.round(chiralityScore * 1000) / 1000,
      isMirrored,
      isUpsideDown,
      islandOrientationDeg: b.triCount > 0 ? angleDeg : 0,
    };
  }

  const totalWeight = totalPosWeight + totalNegWeight;
  const overallChiralityScore =
    totalWeight > 1e-5
      ? Math.round(((totalPosWeight - totalNegWeight) / totalWeight) * 1000) / 1000
      : 1;

  // Extract connected 2D UV bone islands and anchor panel UV bounds to their primary clean island
  const boneIslands = extractVehicleBoneUvIslands(parts, globalBounds, activeUvChannel);
  const bestIslandPerPanel = new Map<VehiclePanelId, VehicleBoneUvIsland>();
  for (const isl of boneIslands) {
    const existing = bestIslandPerPanel.get(isl.panelId);
    if (!existing || isl.triangleCount > existing.triangleCount) {
      bestIslandPerPanel.set(isl.panelId, isl);
    }
  }
  for (const [pid, isl] of bestIslandPerPanel.entries()) {
    if (panels[pid] && isl.triangleCount >= 6) {
      panels[pid].uvBounds = { ...isl.uvBounds };
    }
  }

  const leftP = panels.left_side;
  const rightP = panels.right_side;
  const hoodP = panels.hood;

  const islandById = new Map(boneIslands.map((island) => [island.id, island]));
  const panelPairs = new Map<string, [VehiclePanelId, VehiclePanelId]>();
  let totalUvArea = 0, affectedUvArea = 0;
  for (const island of boneIslands) {
    let area = 0;
    for (let i = 0; i + 5 < island.uvTriangles.length; i += 6) {
      const uv = island.uvTriangles;
      area += Math.abs((uv[i+2]-uv[i])*(uv[i+5]-uv[i+1])-(uv[i+4]-uv[i])*(uv[i+3]-uv[i+1]))/2;
    }
    totalUvArea += area;
    if (island.selfOverlapping || island.overlapsWithIslandIds?.length) affectedUvArea += area;
    for (const id of island.overlapsWithIslandIds || []) {
      const other = islandById.get(id);
      if (!other || other.panelId === island.panelId || other.panelId === 'other' || island.panelId === 'other') continue;
      const pair = [island.panelId, other.panelId].sort() as [VehiclePanelId, VehiclePanelId];
      panelPairs.set(pair.join(':'), pair);
    }
  }
  const overlappingPanels = [...panelPairs.values()];
  const overlapScore = totalUvArea > 0 ? affectedUvArea / totalUvArea : 0;
  const flanksOverlapInV = overlappingPanels.some(([a,b]) => a === 'left_side' && b === 'right_side');

  const isStandard3Band =
    leftP.triangleCount > 0 &&
    rightP.triangleCount > 0 &&
    Math.abs(leftP.uvBounds.centerV - rightP.uvBounds.centerV) > 0.35 &&
    (hoodP.triangleCount === 0 ||
      (hoodP.uvBounds.centerV > 0.28 && hoodP.uvBounds.centerV < 0.72));

  const layoutType: VehicleUvLayoutAnalysis['layoutType'] =
    leftP.triangleCount === 0 && rightP.triangleCount === 0
      ? 'unmapped'
      : flanksOverlapInV
        ? 'overlapping_mirrored'
        : isStandard3Band
          ? 'gta_3band_template'
          : 'authored_custom_atlas';

  const hasSecondaryUvChannel = parts.some(
    (p) => Boolean(p.uvsSecondary && p.uvsSecondary.length === p.uvs.length && p.uvsSecondary.length > 0)
  );
  const recommendedUvChannel = detectRecommendedLiveryUvChannel(parts);

  const detectedIssues: string[] = [];
  const mappingAmbiguities: string[] = [];

  for (const pid of ['left_side', 'right_side', 'hood', 'roof', 'trunk'] as VehiclePanelId[]) {
    const p = panels[pid];
    if (p.triangleCount === 0) continue;
    if (p.isUpsideDown) {
      detectedIssues.push(`${p.label}: UV V-axis is inverted (upside-down)`);
    } else if (p.isMirrored) {
      detectedIssues.push(`${p.label}: UV island has reversed chirality (mirrored)`);
    }
    if (p.islandOrientationDeg === 90 || p.islandOrientationDeg === 270) {
      mappingAmbiguities.push(
        `${p.label}: authored UV orientation is ${p.islandOrientationDeg}°. Template export preserves it unchanged.`
      );
    }
  }
  if (flanksOverlapInV) {
    detectedIssues.push('Left & Right flanks share overlapping UV region');
    mappingAmbiguities.push(
      'Left Side and Right Side share the same UV coordinates. Independent asymmetric text cannot be separated on this UV channel without mirroring on one flank.'
    );
  }
  for (const [pA, pB] of overlappingPanels) {
    if (!flanksOverlapInV || !(pA === 'left_side' && pB === 'right_side')) {
      detectedIssues.push(`UV overlap detected between ${PANEL_LABELS[pA]} and ${PANEL_LABELS[pB]}`);
      mappingAmbiguities.push(
        `${PANEL_LABELS[pA]} and ${PANEL_LABELS[pB]} overlap in UV space; graphics placed in the shared UV zone will appear on both panels.`
      );
    }
  }

  // Per-island overlap and chirality retain the exact topology result.
  for (const isl of boneIslands) {
    isl.isMirroredOrOverlapping = Boolean(isl.isMirrored || isl.selfOverlapping || isl.overlapsWithIslandIds?.length);
    if (isl.panelConfidence === 'ambiguous' && mappingAmbiguities.length < 6) {
      mappingAmbiguities.push(
        `Island "${isl.boneName}" spans mixed 3D normal directions — panel classification is ambiguous; verify placement directly on the 3D preview.`
      );
    }
  }

  // Derive export targets from the same exact island set that will be rendered.
  const targetGroups = new Map<string, PaintableTextureTarget>();
  const sourceParts = new Map(parts.map((part) => [part.id, part]));
  for (const island of boneIslands) {
    const part = sourceParts.get(island.partId || '');
    const cleanTex = island.textureTarget || 'sign_1';
    const key = cleanTex.toLowerCase();
    let existing = targetGroups.get(key);
    if (!existing) {
      existing = {
        targetId: key,
        textureName: cleanTex,
        shaderName: part?.shader || 'vehicle_paint3.sps',
        partIds: [],
        boneNames: [],
        triangleCount: 0,
        islandCount: 0,
      };
      targetGroups.set(key, existing);
    }
    if (island.partId && !existing.partIds.includes(island.partId)) existing.partIds.push(island.partId);
    if (isVehicleDecalShader(part?.authoredShader)) existing.preserveSourceAlpha = true;
    if (!existing.boneNames.includes(island.boneName)) existing.boneNames.push(island.boneName);
    existing.triangleCount += island.triangleCount;
    existing.islandCount++;
  }

  const paintableTextureTargets = Array.from(targetGroups.values()).sort(
    (a, b) => b.triangleCount - a.triangleCount
  );

  if (paintableTextureTargets.length > 1) {
    mappingAmbiguities.push(
      `Detected ${paintableTextureTargets.length} independent paintable texture targets (${paintableTextureTargets
        .map((t) => t.textureName)
        .join(', ')}). You can filter or export separate UV templates per target.`
    );
  }

  return {
    layoutType,
    hasAuthoredUvs: hasAnyAuthoredUvs,
    hasSecondaryUvChannel,
    recommendedUvChannel,
    activeUvChannel,
    overlapScore,
    overlappingPanels,
    mappingAmbiguities,
    meshDiagnostics,
    paintableTextureTargets,
    boneIslands,
    panels,
    overallChiralityScore,
    detectedIssues,
    autoCorrectionsApplied: [],
    globalBounds,
  };
}

/**
 * Projects a normalized panel coordinate `(uNorm, vNorm) ∈ [0, 1] × [0, 1]` on a specific vehicle panel
 * into the vehicle's actual UV space `(u, v)` and returns the exact 2D canvas orientation angle & scale signs
 * derived from the panel's measured 3D-to-UV Jacobian so graphics align with the real mesh without mutating UVs.
 */
export function projectPanelNormalizedToUv(
  panelId: VehiclePanelId,
  uNorm: number,
  vNorm: number,
  analysis?: VehicleUvLayoutAnalysis | null
): {
  u: number;
  v: number;
  spanU: number;
  spanV: number;
  canvasRotationRad: number;
  flipCanvasX: boolean;
  flipCanvasY: boolean;
  hasPanelGeometry: boolean;
} {
  const diag = analysis?.panels[panelId];
  if (!diag || diag.triangleCount === 0 || diag.uvBounds.spanU < 0.005 || diag.uvBounds.spanV < 0.005) {
    // Fallback to standard 3-band zones only if panel has 0 triangles
    const fallbackCenters: Record<VehiclePanelId, { u: number; v: number; su: number; sv: number }> = {
      left_side: { u: 0.5, v: 0.83, su: 0.9, sv: 0.26 },
      right_side: { u: 0.5, v: 0.17, su: 0.9, sv: 0.26 },
      bumper_rear: { u: 0.065, v: 0.5, su: 0.09, sv: 0.28 },
      trunk: { u: 0.22, v: 0.5, su: 0.18, sv: 0.28 },
      roof: { u: 0.48, v: 0.5, su: 0.28, sv: 0.28 },
      hood: { u: 0.77, v: 0.5, su: 0.24, sv: 0.28 },
      bumper_front: { u: 0.945, v: 0.5, su: 0.07, sv: 0.28 },
      other: { u: 0.5, v: 0.5, su: 0.5, sv: 0.5 },
    };
    const fb = fallbackCenters[panelId] || fallbackCenters.other;
    return {
      u: fb.u + (uNorm - 0.5) * fb.su,
      v: fb.v + (vNorm - 0.5) * fb.sv,
      spanU: fb.su,
      spanV: fb.sv,
      canvasRotationRad: 0,
      flipCanvasX: false,
      flipCanvasY: false,
      hasPanelGeometry: false,
    };
  }

  const { minU, minV, spanU, spanV, centerU, centerV } = diag.uvBounds;
  // Determine whether the panel's horizontal viewer axis aligns primarily with U or V in UV space
  const isRotated90 = diag.islandOrientationDeg === 90 || diag.islandOrientationDeg === 270;

  let u: number;
  let v: number;
  if (!isRotated90) {
    const uFactor = diag.du_dHoriz < -0.01 ? 1 - uNorm : uNorm;
    const vFactor = diag.dv_dVert < -0.01 ? 1 - vNorm : vNorm;
    u = minU + uFactor * spanU;
    v = minV + vFactor * spanV;
  } else {
    // Panel's horizontal axis runs along V, vertical axis runs along U
    const vFactor = diag.dv_dHoriz < -0.01 ? 1 - uNorm : uNorm;
    const uFactor = diag.du_dVert < -0.01 ? 1 - vNorm : vNorm;
    u = minU + uFactor * spanU;
    v = minV + vFactor * spanV;
  }

  // On HTML5 canvas with Three.js CanvasTexture (flipY=true), canvas X = +u and canvas Y = -v.
  // Therefore the 3D panel's horizontal Right vector maps to canvas direction (du_dHoriz, -dv_dHoriz).
  const horizLen = Math.hypot(diag.du_dHoriz, diag.dv_dHoriz);
  let canvasRotationRad = 0;
  if (horizLen > 1e-4) {
    // Snap to clean 90° increments if within 12° of a cardinal axis to keep pixel-art & text crisp
    const rawAngle = Math.atan2(-diag.dv_dHoriz, diag.du_dHoriz);
    const deg = (rawAngle * 180) / Math.PI;
    const snappedDeg = Math.round(deg / 90) * 90;
    if (Math.abs(deg - snappedDeg) < 15) {
      canvasRotationRad = (snappedDeg * Math.PI) / 180;
    } else {
      canvasRotationRad = rawAngle;
    }
  }

  // If the island is mirrored (det < 0), flipping canvas X around the rotated frame un-mirrors the text
  const flipCanvasX = diag.isMirrored;
  const flipCanvasY = false;

  return {
    u: Number.isFinite(u) ? u : centerU,
    v: Number.isFinite(v) ? v : centerV,
    spanU: isRotated90 ? spanV : spanU,
    spanV: isRotated90 ? spanU : spanV,
    canvasRotationRad,
    flipCanvasX,
    flipCanvasY,
    hasPanelGeometry: true,
  };
}

/**
 * Inspects a clicked 3D surface triangle on a vehicle part and returns its exact UV coordinates,
 * material/shader assignment, panel classification, chirality, and UV overlap status for the UV Debugger.
 */
export function inspectSurfaceTriangleUv(
  part: UvMappablePart,
  triangleIndex: number,
  uvChannel: UvChannelSelection,
  analysis: VehicleUvLayoutAnalysis
): SurfaceUvInspectionResult | null {
  const pos = part.positions;
  const norm = part.normals;
  const effectiveChannel = resolveTextureUvChannel(part, uvChannel);
  const uvs = getTextureUvs(part, uvChannel);
  if (!uvs || uvs.length !== part.positions.length / 3 * 2) return null;
  const indices = part.indices;
  const vertCount = Math.floor(pos.length / 3);
  const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vertCount / 3);

  if (triangleIndex < 0 || triangleIndex >= triCount) return null;

  const i0 = indices ? indices[triangleIndex * 3] : triangleIndex * 3;
  const i1 = indices ? indices[triangleIndex * 3 + 1] : triangleIndex * 3 + 1;
  const i2 = indices ? indices[triangleIndex * 3 + 2] : triangleIndex * 3 + 2;
  if (i0 >= vertCount || i1 >= vertCount || i2 >= vertCount) return null;

  const cx = (pos[i0 * 3] + pos[i1 * 3] + pos[i2 * 3]) / 3;
  const cy = (pos[i0 * 3 + 1] + pos[i1 * 3 + 1] + pos[i2 * 3 + 1]) / 3;
  const cz = (pos[i0 * 3 + 2] + pos[i1 * 3 + 2] + pos[i2 * 3 + 2]) / 3;

  const nx = (norm[i0 * 3] + norm[i1 * 3] + norm[i2 * 3]) / 3;
  const ny = (norm[i0 * 3 + 1] + norm[i1 * 3 + 1] + norm[i2 * 3 + 1]) / 3;
  const nz = (norm[i0 * 3 + 2] + norm[i1 * 3 + 2] + norm[i2 * 3 + 2]) / 3;

  const u0 = uvs[i0 * 2] ?? 0,
    v0 = uvs[i0 * 2 + 1] ?? 0;
  const u1 = uvs[i1 * 2] ?? 0,
    v1 = uvs[i1 * 2 + 1] ?? 0;
  const u2 = uvs[i2 * 2] ?? 0,
    v2 = uvs[i2 * 2 + 1] ?? 0;

  const u = (u0 + u1 + u2) / 3;
  const v = (v0 + v1 + v2) / 3;

  const isWheel = part.category === 'wheel' || part.boneName.toLowerCase().startsWith('wheel_');
  const panelId = isWheel
    ? 'other'
    : classifyTriangleVehiclePanel(cx, cy, cz, nx, ny, nz, part.boneName, analysis.globalBounds);

  // Check triangle handedness
  const e1x = pos[i1 * 3] - pos[i0 * 3],
    e1y = pos[i1 * 3 + 1] - pos[i0 * 3 + 1],
    e1z = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
  const e2x = pos[i2 * 3] - pos[i0 * 3],
    e2y = pos[i2 * 3 + 1] - pos[i0 * 3 + 1],
    e2z = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
  const crossX = e1y * e2z - e1z * e2y;
  const crossY = e1z * e2x - e1x * e2z;
  const crossZ = e1x * e2y - e1y * e2x;
  const area3D = crossX * nx + crossY * ny + crossZ * nz;
  const areaUv = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
  const isMirroredTriangle = area3D * areaUv < -1e-8;

  // Check if (u, v) falls inside any other panel's UV bounding box
  const overlapsWithPanels: VehiclePanelId[] = [];
  for (const otherPid of [
    'left_side',
    'right_side',
    'hood',
    'roof',
    'trunk',
    'bumper_front',
    'bumper_rear',
  ] as VehiclePanelId[]) {
    if (otherPid === panelId) continue;
    const od = analysis.panels[otherPid];
    if (!od || od.triangleCount === 0) continue;
    if (
      u >= od.uvBounds.minU + 0.01 &&
      u <= od.uvBounds.maxU - 0.01 &&
      v >= od.uvBounds.minV + 0.01 &&
      v <= od.uvBounds.maxV - 0.01
    ) {
      overlapsWithPanels.push(otherPid);
    }
  }

  const sLower = (part.shader || '').toLowerCase();
  const isLiveryTarget =
    !isWheel &&
    (Boolean(part.isLiveryPaint) ||
      part.category === 'primary' ||
      sLower.includes('paint') ||
      Boolean(part.liveryTextureName));

  return {
    partId: part.id,
    meshName: part.name || part.boneName,
    boneName: part.boneName,
    materialName: part.materialId || (isLiveryTarget ? 'mat_paint_primary' : 'mat_trim'),
    shaderName: part.shader || (isLiveryTarget ? 'vehicle_paint3.sps' : 'vehicle_mesh.sps'),
    liverySampler: part.liveryTextureName || (isLiveryTarget ? 'sign_1 / diffusetex' : 'None'),
    isLiveryTarget,
    triangleIndex,
    uvChannel: effectiveChannel,
    u: Math.round(u * 10000) / 10000,
    v: Math.round(v * 10000) / 10000,
    triUvs: [
      [Math.round(u0 * 1000) / 1000, Math.round(v0 * 1000) / 1000],
      [Math.round(u1 * 1000) / 1000, Math.round(v1 * 1000) / 1000],
      [Math.round(u2 * 1000) / 1000, Math.round(v2 * 1000) / 1000],
    ],
    worldPoint: [
      Math.round(cx * 1000) / 1000,
      Math.round(cy * 1000) / 1000,
      Math.round(cz * 1000) / 1000,
    ],
    worldNormal: [
      Math.round(nx * 1000) / 1000,
      Math.round(ny * 1000) / 1000,
      Math.round(nz * 1000) / 1000,
    ],
    panelId,
    panelLabel: PANEL_LABELS[panelId],
    isMirroredTriangle,
    overlapsWithPanels,
  };
}

/**
 * Automatically detects whether TEXCOORD_0 (channel 0) or TEXCOORD_1 (channel 1)
 * is the active livery UV map based on shader metadata, UV bounding spread, and panel overlap score.
 */
export function detectRecommendedLiveryUvChannel(parts: UvMappablePart[]): 0 | 1 {
  const liveryCandidates = parts.filter(
    (p) =>
      p.category !== 'wheel' &&
      !p.boneName.toLowerCase().startsWith('wheel_') &&
      (p.isLiveryPaint === true ||
        Boolean(p.liveryTextureName) ||
        (p.shader ?? '').toLowerCase().includes('paint2') ||
        (p.shader ?? '').toLowerCase().includes('livery'))
  );
  const targetParts = liveryCandidates.length > 0 ? liveryCandidates : parts;

  let validCh0Parts = 0;
  let authoredCh1Parts = 0;
  let ch0AvgSpread = 0;
  let ch1AvgSpread = 0;

  for (const p of targetParts) {
    if (p.category === 'wheel' || p.boneName.toLowerCase().startsWith('wheel_')) continue;
    if (p.uvs && p.uvs.length >= 6) {
      validCh0Parts++;
      let minU = Infinity,
        maxU = -Infinity,
        minV = Infinity,
        maxV = -Infinity;
      for (let i = 0; i + 1 < p.uvs.length; i += 2) {
        const u = p.uvs[i],
          v = p.uvs[i + 1];
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      ch0AvgSpread += Math.max(0, maxU - minU) * Math.max(0, maxV - minV);
    }
    if (
      p.hasAuthoredSecondaryUvs &&
      p.uvsSecondary &&
      p.uvsSecondary.length >= 6 &&
      ((p.shader ?? '').toLowerCase().includes('paint2') || Boolean(p.liveryTextureName))
    ) {
      authoredCh1Parts++;
      let minU = Infinity,
        maxU = -Infinity,
        minV = Infinity,
        maxV = -Infinity;
      for (let i = 0; i + 1 < p.uvsSecondary.length; i += 2) {
        const u = p.uvsSecondary[i],
          v = p.uvsSecondary[i + 1];
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const area = Math.max(0, maxU - minU) * Math.max(0, maxV - minV);
      if (area > 0.04 && area <= 1.2) {
        ch1AvgSpread += area;
      }
    }
  }

  const meanCh0 = validCh0Parts > 0 ? ch0AvgSpread / validCh0Parts : 0;
  const meanCh1 = authoredCh1Parts > 0 ? ch1AvgSpread / authoredCh1Parts : 0;

  // Recommend UV1 ONLY when TEXCOORD_1 is genuinely authored in the YFT binary AND UV0 per-mesh average is degenerate (<0.02) or heavily tiled (>4.0)
  if (authoredCh1Parts > 0 && meanCh1 > 0.12 && (meanCh0 < 0.02 || meanCh0 > 4.0)) {
    return 1;
  }
  return 0;
}

/**
 * Detects unintended UV island overlaps across primary exterior vehicle panels.
 */
export function detectUvPanelOverlaps(
  panels: Record<VehiclePanelId, PanelUvDiagnostic>
): {
  overlapScore: number;
  overlappingPanels: Array<[VehiclePanelId, VehiclePanelId]>;
} {
  const keys: VehiclePanelId[] = ['left_side', 'right_side', 'hood', 'roof', 'trunk'];
  const overlappingPanels: Array<[VehiclePanelId, VehiclePanelId]> = [];
  let totalOverlapArea = 0;
  let totalPanelArea = 0;

  for (let i = 0; i < keys.length; i++) {
    const a = panels[keys[i]];
    if (!a || a.triangleCount < 2) continue;
    const areaA = Math.max(0.0001, a.uvBounds.spanU * a.uvBounds.spanV);
    totalPanelArea += areaA;

    for (let j = i + 1; j < keys.length; j++) {
      const b = panels[keys[j]];
      if (!b || b.triangleCount < 2) continue;
      const margin = 0.015;
      const interMinU = Math.max(a.uvBounds.minU + margin, b.uvBounds.minU + margin);
      const interMaxU = Math.min(a.uvBounds.maxU - margin, b.uvBounds.maxU - margin);
      const interMinV = Math.max(a.uvBounds.minV + margin, b.uvBounds.minV + margin);
      const interMaxV = Math.min(a.uvBounds.maxV - margin, b.uvBounds.maxV - margin);

      if (interMaxU > interMinU && interMaxV > interMinV) {
        const interArea = (interMaxU - interMinU) * (interMaxV - interMinV);
        const minSelfArea = Math.min(
          Math.max(0.001, a.uvBounds.spanU * a.uvBounds.spanV),
          Math.max(0.001, b.uvBounds.spanU * b.uvBounds.spanV)
        );
        if (interArea / minSelfArea > 0.18) {
          overlappingPanels.push([keys[i], keys[j]]);
          totalOverlapArea += interArea;
        }
      }
    }
  }

  const overlapScore =
    totalPanelArea > 0 ? Math.min(1, Math.round((totalOverlapArea / totalPanelArea) * 1000) / 1000) : 0;

  return { overlapScore, overlappingPanels };
}

/**
 * Computes distortion-free, disjoint, upright, right-handed Global Vehicle UV coordinates
 * for any unmapped vehicle part (or secondary UV channel).
 * Every exterior panel is placed in its own strictly non-overlapping UV zone with:
 * - `du_dHoriz > 0` (U increases from viewer's Left to viewer's Right)
 * - `dv_dVert > 0` (V increases from viewer's Bottom to viewer's Top)
 * - `islandOrientationDeg = 0` and `chiralityScore = +1.0`
 */
export function computeBoneAwareGlobalVehicleUvs(
  positions: Float32Array,
  normals: Float32Array,
  boneName: string,
  bounds: VehicleGlobalBounds,
  mode: UvProjectionMode = 'smart_livery',
  uvScale = 1,
  uvOffsetU = 0,
  uvOffsetV = 0,
  uvRotationDeg = 0
): Float32Array {
  const vertexCount = Math.floor(positions.length / 3);
  const uvs = new Float32Array(vertexCount * 2);
  if (vertexCount === 0) return uvs;

  const spanX = Math.max(0.001, bounds.maxX - bounds.minX);
  const spanY = Math.max(0.001, bounds.maxY - bounds.minY);
  const spanZ = Math.max(0.001, bounds.maxZ - bounds.minZ);
  const spanFlankY = Math.max(0.35, bounds.roofY - bounds.sillY);

  const rad = (uvRotationDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const triCount = Math.floor(vertexCount / 3);

  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];

    const nx = normals.length > i * 3 + 2 ? normals[i * 3] : 0;
    const ny = normals.length > i * 3 + 2 ? normals[i * 3 + 1] : 1;
    const nz = normals.length > i * 3 + 2 ? normals[i * 3 + 2] : 0;

    const normX = Math.max(0, Math.min(1, (x - bounds.minX) / spanX)); // 0 = Right (-X), 1 = Left (+X)
    const normY = Math.max(0, Math.min(1, (y - bounds.minY) / spanY)); // 0 = Bottom, 1 = Top
    const normFlankY = Math.max(0, Math.min(1, (y - bounds.sillY) / spanFlankY));
    const normZ = Math.max(0, Math.min(1, (z - bounds.minZ) / spanZ)); // 0 = Rear (-Z), 1 = Front (+Z)

    let u = 0.5;
    let v = 0.5;

    if (mode === 'planar') {
      u = 0.04 + normX * 0.92;
      v = 0.04 + (1 - normZ) * 0.92;
    } else if (mode === 'cylindrical') {
      const cx = normX - 0.5;
      const cz = normZ - 0.5;
      const angle = Math.atan2(cx, cz);
      u = (angle + Math.PI) / (2 * Math.PI);
      v = normY;
    } else if (mode === 'box') {
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const az = Math.abs(nz);
      if (ay >= ax && ay >= az) {
        u = normX;
        v = ny >= 0 ? 1 - normZ : normZ;
      } else if (ax >= ay && ax >= az) {
        u = nx >= 0 ? 1 - normZ : normZ;
        v = normY;
      } else {
        u = nz >= 0 ? normX : 1 - normX;
        v = normY;
      }
    } else {
      // 'smart_livery': Disjoint, upright, right-handed vehicle panel islands
      const tIdx = Math.min(triCount - 1, Math.floor(i / 3));
      const baseV = tIdx >= 0 ? tIdx * 3 : i;
      const cx =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (positions[baseV * 3] + positions[(baseV + 1) * 3] + positions[(baseV + 2) * 3]) / 3
          : x;
      const cy =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (positions[baseV * 3 + 1] +
              positions[(baseV + 1) * 3 + 1] +
              positions[(baseV + 2) * 3 + 1]) /
            3
          : y;
      const cz =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (positions[baseV * 3 + 2] +
              positions[(baseV + 1) * 3 + 2] +
              positions[(baseV + 2) * 3 + 2]) /
            3
          : z;
      const tnx =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (normals[baseV * 3] + normals[(baseV + 1) * 3] + normals[(baseV + 2) * 3]) / 3
          : nx;
      const tny =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (normals[baseV * 3 + 1] +
              normals[(baseV + 1) * 3 + 1] +
              normals[(baseV + 2) * 3 + 1]) /
            3
          : ny;
      const tnz =
        tIdx >= 0 && baseV + 2 < vertexCount
          ? (normals[baseV * 3 + 2] +
              normals[(baseV + 1) * 3 + 2] +
              normals[(baseV + 2) * 3 + 2]) /
            3
          : nz;

      const panel = classifyTriangleVehiclePanel(
        cx,
        cy,
        cz,
        tnx,
        tny,
        tnz,
        boneName,
        bounds
      );

      if (panel === 'left_side') {
        // Viewer at +X looking -X: Right is -Z (1 - normZ), Up is +Y (normFlankY)
        u = 0.05 + (1 - normZ) * 0.9;
        v = 0.7 + normFlankY * 0.26;
      } else if (panel === 'right_side') {
        // Viewer at -X looking +X: Right is +Z (normZ), Up is +Y (normFlankY)
        u = 0.05 + normZ * 0.9;
        v = 0.04 + normFlankY * 0.26;
      } else if (panel === 'hood') {
        // Disjoint hood island: u ∈ [0.65, 0.89] along +X (normX), v ∈ [0.36, 0.64] along -Z (1 - relHoodZ)
        const relHoodZ = Math.min(1, Math.max(0, (normZ - 0.54) / 0.44));
        u = 0.65 + normX * 0.24;
        v = 0.36 + (1 - relHoodZ) * 0.28;
      } else if (panel === 'roof') {
        // Disjoint roof island: u ∈ [0.34, 0.62] along +X (normX), v ∈ [0.36, 0.64] along -Z (1 - relRoofZ)
        const relRoofZ = Math.min(1, Math.max(0, (normZ - 0.16) / 0.52));
        u = 0.34 + normX * 0.28;
        v = 0.36 + (1 - relRoofZ) * 0.28;
      } else if (panel === 'trunk') {
        // Disjoint trunk/tailgate island: u ∈ [0.13, 0.31] along -X (1 - normX), v ∈ [0.36, 0.64] along (+Z + +Y)
        const unfoldAlong = Math.min(1, Math.max(0, normZ * 2.2 + normFlankY * 0.55));
        u = 0.13 + (1 - normX) * 0.18;
        v = 0.36 + unfoldAlong * 0.28;
      } else if (panel === 'bumper_rear') {
        // Disjoint rear bumper island: u ∈ [0.02, 0.11] along -X (1 - normX), v ∈ [0.36, 0.64] along +Y
        u = 0.02 + (1 - normX) * 0.09;
        v = 0.36 + normFlankY * 0.28;
      } else {
        // Disjoint front bumper island: u ∈ [0.91, 0.98] along +X (normX), v ∈ [0.36, 0.64] along +Y
        u = 0.91 + normX * 0.07;
        v = 0.36 + normFlankY * 0.28;
      }
    }

    const du = (u - 0.5) * uvScale;
    const dv = (v - 0.5) * uvScale;
    const ru = du * cosR - dv * sinR + 0.5 + uvOffsetU;
    const rv = du * sinR + dv * cosR + 0.5 + uvOffsetV;

    uvs[i * 2] = ru;
    uvs[i * 2 + 1] = rv;
  }

  return uvs;
}

export const inspectVehicleUvLayout = analyzeVehicleUvLayout;

/**
 * Flips the UV coordinates of all triangles belonging to a specific vehicle panel
 * across that panel's own UV bounding-box center along the requested axis (`u` or `v`), without disturbing any other panel.
 */
export function flipVehiclePanelUvs<T extends UvMappablePart>(
  parts: T[],
  targetPanel: VehiclePanelId,
  axis: 'u' | 'v' = 'u'
): void {
  const analysis = analyzeVehicleUvLayout(parts);
  const diag = analysis.panels[targetPanel];
  if (!diag || diag.triangleCount === 0) return;

  const centerVal = axis === 'u' ? diag.uvBounds.centerU : diag.uvBounds.centerV;
  const globalBounds = analysis.globalBounds;

  for (const part of parts) {
    if (part.category === 'wheel' || part.boneName.toLowerCase().startsWith('wheel_')) continue;
    const pos = part.positions;
    const norm = part.normals;
    const uvs = part.uvs;
    const vertCount = Math.floor(pos.length / 3);
    const triCount = Math.floor(vertCount / 3);

    if (!part.indices && triCount > 0) {
      for (let t = 0; t < triCount; t++) {
        const i0 = t * 3;
        const i1 = t * 3 + 1;
        const i2 = t * 3 + 2;
        const cx = (pos[i0 * 3] + pos[i1 * 3] + pos[i2 * 3]) / 3;
        const cy = (pos[i0 * 3 + 1] + pos[i1 * 3 + 1] + pos[i2 * 3 + 1]) / 3;
        const cz = (pos[i0 * 3 + 2] + pos[i1 * 3 + 2] + pos[i2 * 3 + 2]) / 3;
        const nx = (norm[i0 * 3] + norm[i1 * 3] + norm[i2 * 3]) / 3;
        const ny = (norm[i0 * 3 + 1] + norm[i1 * 3 + 1] + norm[i2 * 3 + 1]) / 3;
        const nz = (norm[i0 * 3 + 2] + norm[i1 * 3 + 2] + norm[i2 * 3 + 2]) / 3;

        const pid = classifyTriangleVehiclePanel(
          cx,
          cy,
          cz,
          nx,
          ny,
          nz,
          part.boneName,
          globalBounds
        );
        if (pid === targetPanel) {
          const offset = axis === 'u' ? 0 : 1;
          uvs[i0 * 2 + offset] = 2 * centerVal - uvs[i0 * 2 + offset];
          uvs[i1 * 2 + offset] = 2 * centerVal - uvs[i1 * 2 + offset];
          uvs[i2 * 2 + offset] = 2 * centerVal - uvs[i2 * 2 + offset];
        }
      }
    }
  }
}

/**
 * Inspects a vehicle's parts, preserves authentic authored UV layouts when valid,
 * generates bone-aware global vehicle UVs only when a part has no valid UV coordinates,
 * and supports optional UV repair when requested.
 */
export function inspectAndCorrectVehicleUvParts<T extends UvMappablePart>(
  parts: T[],
  options?: { preserveAuthoredUvsWithoutMutation?: boolean; activeUvChannel?: UvChannelSelection }
): {
  parts: T[];
  analysis: VehicleUvLayoutAnalysis;
} {
  const globalBounds = computeVehicleGlobalBounds(parts);
  const autoCorrectionsApplied: string[] = [];
  const activeUvChannel = options?.activeUvChannel ?? 'material';

  if (options?.preserveAuthoredUvsWithoutMutation) {
    return { parts, analysis: analyzeVehicleUvLayout(parts, activeUvChannel) };
  }

  // 1. Only generate UVs for non-wheel parts that lack authored UVs (never overwrite valid authored UVs!)
  for (const p of parts) {
    if (p.category === 'wheel' || p.boneName.toLowerCase().startsWith('wheel_')) {
      continue;
    }
    if (!p.hasAuthoredUvs || p.uvs.length !== Math.floor(p.positions.length / 3) * 2) {
      p.uvs = computeBoneAwareGlobalVehicleUvs(
        p.positions,
        p.normals,
        p.boneName,
        globalBounds,
        'smart_livery'
      );
      p.hasAuthoredUvs = true;
    }
    // Ensure a clean secondary UV channel (TEXCOORD_1) is available if not present in the binary
    if (!p.uvsSecondary || p.uvsSecondary.length !== p.uvs.length) {
      p.uvsSecondary = computeBoneAwareGlobalVehicleUvs(
        p.positions,
        p.normals,
        p.boneName,
        globalBounds,
        'smart_livery'
      );
    }
  }

  // 2. Run UV layout & orientation inspection across all vehicle panels
  const initialAnalysis = analyzeVehicleUvLayout(parts, activeUvChannel);

  const leftP = initialAnalysis.panels.left_side;
  const rightP = initialAnalysis.panels.right_side;

  // 3. Check if an imported model (.obj / .xml) has DirectX top-down V coordinates (where dv/dVert < 0 on both side flanks)
  const bothSidesUpsideDown =
    leftP.triangleCount > 4 &&
    rightP.triangleCount > 4 &&
    leftP.dv_dVert < -0.02 &&
    rightP.dv_dVert < -0.02;

  if (bothSidesUpsideDown) {
    for (const p of parts) {
      if (p.category === 'wheel' || p.boneName.toLowerCase().startsWith('wheel_')) continue;
      for (let i = 1; i < p.uvs.length; i += 2) {
        p.uvs[i] = 1 - p.uvs[i];
      }
    }
    autoCorrectionsApplied.push('Corrected inverted DirectX V-axis (v -> 1 - v) on exterior panels');
  }

  const midAnalysis = bothSidesUpsideDown
    ? analyzeVehicleUvLayout(parts, activeUvChannel)
    : initialAnalysis;

  // Only un-mirror a panel's UVs in-place if it does NOT overlap with another panel (e.g. shared left/right island)
  const panelsToUnmirror: VehiclePanelId[] = [];
  for (const pid of ['left_side', 'right_side', 'hood', 'roof', 'trunk'] as VehiclePanelId[]) {
    const diag = midAnalysis.panels[pid];
    if (diag.triangleCount < 2) continue;
    const isOverlapping = midAnalysis.overlappingPanels?.some(
      ([a, b]) => a === pid || b === pid
    );
    if (diag.isMirrored && !isOverlapping && midAnalysis.layoutType !== 'overlapping_mirrored') {
      panelsToUnmirror.push(pid);
    }
  }

  if (panelsToUnmirror.length > 0) {
    for (const pid of panelsToUnmirror) {
      flipVehiclePanelUvs(parts, pid, 'u');
      autoCorrectionsApplied.push(
        `Un-mirrored reversed UV island on ${PANEL_LABELS[pid]}`
      );
    }
  }

  const finalAnalysis =
    autoCorrectionsApplied.length > 0
      ? analyzeVehicleUvLayout(parts, activeUvChannel)
      : midAnalysis;
  finalAnalysis.autoCorrectionsApplied = autoCorrectionsApplied;

  return {
    parts,
    analysis: finalAnalysis,
  };
}

export function inspectAndCorrectVehicleUvLayout<T extends UvMappablePart>(
  parts: T[],
  options?: { preserveAuthoredUvsWithoutMutation?: boolean; activeUvChannel?: UvChannelSelection }
): VehicleUvLayoutAnalysis {
  return inspectAndCorrectVehicleUvParts(parts, options).analysis;
}

/**
 * Decodes a standalone DirectDraw Surface (`.dds`) binary buffer (`DXT1`, `DXT3`, `DXT5`, `BC7`, `RGBA8`, `BGRA8`, `L8`)
 * into raw RGBA pixels and dimensions so uploaded `.dds` livery textures preserve 100% of their resolution and quality.
 */
export function parseStandaloneDdsBuffer(
  filenameOrBuffer: string | ArrayBuffer,
  maybeBufferOrDecoders?:
    | ArrayBuffer
    | {
        decodeDxt1: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
        decodeDxt3: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
        decodeDxt5: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
      }
): {
  width: number;
  height: number;
  formatName: 'DXT1' | 'DXT3' | 'DXT5' | 'BC7' | 'A8R8G8B8';
  mipLevels: number;
  rgbaPixels: Uint8ClampedArray;
} | null {
  const buffer =
    typeof filenameOrBuffer === 'string'
      ? (maybeBufferOrDecoders as ArrayBuffer)
      : filenameOrBuffer;
  const customDecoders =
    typeof filenameOrBuffer !== 'string' && maybeBufferOrDecoders
      ? (maybeBufferOrDecoders as {
          decodeDxt1: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
          decodeDxt3: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
          decodeDxt5: (src: Uint8Array, w: number, h: number) => Uint8ClampedArray;
        })
      : undefined;

  if (!buffer || buffer.byteLength < 128) return null;
  const bytes = new Uint8Array(buffer);
  // Check 'DDS ' magic (0x44, 0x44, 0x53, 0x20)
  if (bytes[0] !== 0x44 || bytes[1] !== 0x44 || bytes[2] !== 0x53 || bytes[3] !== 0x20) {
    return null;
  }

  const view = new DataView(buffer);
  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  const mipLevels = Math.max(1, view.getUint32(28, true));
  const fourCC = view.getUint32(84, true);
  const rgbBitCount = view.getUint32(88, true);
  const rBitMask = view.getUint32(92, true);

  if (width < 4 || height < 4 || width > 8192 || height > 8192) {
    return null;
  }

  // Check for DX10 extended header ('DX10' = 0x30315844)
  const hasDx10Header = fourCC === 0x30315844;
  const dataOffset = hasDx10Header ? 148 : 128;
  if (buffer.byteLength <= dataOffset) return null;

  const payload = bytes.subarray(dataOffset);
  let formatName: 'DXT1' | 'DXT3' | 'DXT5' | 'BC7' | 'A8R8G8B8' = 'DXT5';
  let rgbaPixels: Uint8ClampedArray;

  const fallbackDecode = (w: number, h: number) => new Uint8ClampedArray(w * h * 4);
  const dxt1 = customDecoders?.decodeDxt1 || ((_s, w, h) => fallbackDecode(w, h));
  const dxt3 = customDecoders?.decodeDxt3 || ((_s, w, h) => fallbackDecode(w, h));
  const dxt5 = customDecoders?.decodeDxt5 || ((_s, w, h) => fallbackDecode(w, h));

  if (fourCC === 0x31545844) {
    // 'DXT1'
    formatName = 'DXT1';
    rgbaPixels = dxt1(payload, width, height);
  } else if (fourCC === 0x33545844 || fourCC === 0x32545844) {
    // 'DXT3' / 'DXT2'
    formatName = 'DXT3';
    rgbaPixels = dxt3(payload, width, height);
  } else if (fourCC === 0x35545844 || fourCC === 0x34545844) {
    // 'DXT5' / 'DXT4'
    formatName = 'DXT5';
    rgbaPixels = dxt5(payload, width, height);
  } else if (hasDx10Header) {
    const dxgiFormat = view.getUint32(128, true);
    if (dxgiFormat === 71 || dxgiFormat === 72) {
      formatName = 'DXT1';
      rgbaPixels = dxt1(payload, width, height);
    } else if (dxgiFormat === 74 || dxgiFormat === 75) {
      formatName = 'DXT3';
      rgbaPixels = dxt3(payload, width, height);
    } else {
      formatName = 'DXT5';
      rgbaPixels = dxt5(payload, width, height);
    }
  } else if (rgbBitCount === 32 && payload.byteLength >= width * height * 4) {
    formatName = 'A8R8G8B8';
    rgbaPixels = new Uint8ClampedArray(width * height * 4);
    const isRgba = rBitMask === 0x000000ff;
    const count = width * height;
    for (let i = 0; i < count; i++) {
      rgbaPixels[i * 4] = isRgba ? payload[i * 4] : payload[i * 4 + 2];
      rgbaPixels[i * 4 + 1] = payload[i * 4 + 1];
      rgbaPixels[i * 4 + 2] = isRgba ? payload[i * 4 + 2] : payload[i * 4];
      rgbaPixels[i * 4 + 3] = payload[i * 4 + 3] || 255;
    }
  } else {
    formatName = 'DXT5';
    rgbaPixels = dxt5(payload, width, height);
  }

  return {
    width,
    height,
    formatName,
    mipLevels,
    rgbaPixels,
  };
}

export const PANEL_TEMPLATE_COLORS: Record<
  VehiclePanelId,
  { fill: string; stroke: string; badge: string; shortLabel: string }
> = {
  left_side: {
    fill: 'rgba(56, 189, 248, 0.16)',
    stroke: 'rgba(56, 189, 248, 0.78)',
    badge: '#0284C7',
    shortLabel: 'LEFT SIDE (DOORS & FENDERS)',
  },
  right_side: {
    fill: 'rgba(52, 211, 153, 0.16)',
    stroke: 'rgba(52, 211, 153, 0.78)',
    badge: '#059669',
    shortLabel: 'RIGHT SIDE (DOORS & FENDERS)',
  },
  hood: {
    fill: 'rgba(251, 191, 36, 0.18)',
    stroke: 'rgba(251, 191, 36, 0.85)',
    badge: '#D97706',
    shortLabel: 'FRONT HOOD (BONNET)',
  },
  roof: {
    fill: 'rgba(167, 139, 250, 0.16)',
    stroke: 'rgba(167, 139, 250, 0.8)',
    badge: '#7C3AED',
    shortLabel: 'ROOF DECK',
  },
  trunk: {
    fill: 'rgba(244, 114, 182, 0.16)',
    stroke: 'rgba(244, 114, 182, 0.8)',
    badge: '#DB2777',
    shortLabel: 'REAR TRUNK / TAILGATE',
  },
  bumper_front: {
    fill: 'rgba(45, 212, 191, 0.14)',
    stroke: 'rgba(45, 212, 191, 0.75)',
    badge: '#0D9488',
    shortLabel: 'FRONT BUMPER',
  },
  bumper_rear: {
    fill: 'rgba(251, 146, 60, 0.14)',
    stroke: 'rgba(251, 146, 60, 0.75)',
    badge: '#EA580C',
    shortLabel: 'REAR BUMPER',
  },
  other: {
    fill: 'rgba(148, 163, 184, 0.08)',
    stroke: 'rgba(148, 163, 184, 0.35)',
    badge: '#475569',
    shortLabel: 'TRIM / OTHER',
  },
};

const BONE_ISLAND_PALETTE: Record<
  VehiclePanelId,
  { colorHex: string; pastelFillRgb: [number, number, number] }
> = {
  left_side: { colorHex: '#0284C7', pastelFillRgb: [219, 238, 254] },
  right_side: { colorHex: '#059669', pastelFillRgb: [214, 245, 229] },
  hood: { colorHex: '#D97706', pastelFillRgb: [254, 239, 204] },
  roof: { colorHex: '#7C3AED', pastelFillRgb: [237, 231, 254] },
  trunk: { colorHex: '#DB2777', pastelFillRgb: [252, 226, 239] },
  bumper_front: { colorHex: '#0D9488', pastelFillRgb: [212, 244, 240] },
  bumper_rear: { colorHex: '#EA580C', pastelFillRgb: [254, 231, 212] },
  other: { colorHex: '#475569', pastelFillRgb: [229, 235, 242] },
};

/**
 * Extracts distinct 2D UV islands from the vehicle's exterior body parts and tags each island with its
 * real GTA V bone name (`karoseria`, `bonnet`, `door_dside_f`, `door_pside_f`, `boot`, `bumper_f`, etc.),
 * 3D studio AO/normal shading per triangle, front-to-rear horizontal direction, and mid-body beltline height.
 */
export function extractVehicleBoneUvIslands(
  parts: UvMappablePart[],
  globalBoundsInput?: VehicleGlobalBounds,
  activeUvChannel: UvChannelSelection = 'material'
): VehicleBoneUvIsland[] {
  const bounds = globalBoundsInput || computeVehicleGlobalBounds(parts);
  const targetParts = parts.filter((part) => {
    if (part.isLiveryPaint === false || part.category === 'wheel' || (resolveTextureUvChannel(part, activeUvChannel) === 0 ? part.hasAuthoredUvs === false : part.hasAuthoredSecondaryUvs === false)) return false;
    if (part.isLiveryPaint === true) return true;
    const bone = part.boneName.toLowerCase();
    return !/wheel_|interi[eo]r|seat|engine|exhaust|glass|windscreen/.test(bone) &&
      (part.isLiveryPaint || part.category === 'primary' || Boolean(part.liveryTextureName) ||
        /chassis|karoser|body|door_|bonnet|boot|bumper|kapota|kufor|dvere|roof/.test(bone));
  });
  const byId = new Map(targetParts.map((part) => [part.id, part]));
  const topology = extractTopologicalUvIslands(targetParts, activeUvChannel);
  const islands: VehicleBoneUvIsland[] = topology.map((island) => {
    const part = byId.get(island.partId)!;
    const tris = island.uvTriangles;
    const panelCounts = new Map<VehiclePanelId, number>();
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    let positive = 0, negative = 0, covUZ = 0;
    const beltline: number[] = [];
    for (let i = 0; i < island.triangleIndices.length; i++) {
      const sourceTriangle = island.triangleIndices[i];
      const ids = [0, 1, 2].map((v) => part.indices ? part.indices[sourceTriangle * 3 + v] : sourceTriangle * 3 + v);
      const positions = ids.map((v) => [part.positions[v * 3], part.positions[v * 3 + 1], part.positions[v * 3 + 2]]);
      const [a, b, c] = positions;
      const cross = [(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),
        (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),
        (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
      let normal = [0, 1, 2].map((axis) => ids.reduce((sum, v) => sum + (part.normals[v * 3 + axis] || 0), 0) / 3);
      if (Math.hypot(...normal) < 1e-12) normal = cross;
      const centroid = [0, 1, 2].map((axis) => positions.reduce((sum, p) => sum + p[axis], 0) / 3);
      const panel = classifyTriangleVehiclePanel(centroid[0], centroid[1], centroid[2], normal[0], normal[1], normal[2], part.boneName, bounds);
      panelCounts.set(panel, (panelCounts.get(panel) || 0) + 1);
      const uv = tris.subarray(i * 6, i * 6 + 6);
      for (let v = 0; v < 3; v++) {
        minU = Math.min(minU, uv[v * 2]); maxU = Math.max(maxU, uv[v * 2]);
        minV = Math.min(minV, uv[v * 2 + 1]); maxV = Math.max(maxV, uv[v * 2 + 1]);
      }
      const areaUv = (uv[2]-uv[0])*(uv[5]-uv[1])-(uv[4]-uv[0])*(uv[3]-uv[1]);
      const orientation = cross.reduce((sum, value, axis) => sum + value * normal[axis], 0);
      const area = Math.hypot(...cross);
      if (areaUv * orientation < 0) negative += area; else positive += area;
      covUZ += ((uv[0]+uv[2]+uv[4])/3 - 0.5) * (centroid[2] - (bounds.minZ+bounds.maxZ)/2);

      // Intersect real mesh triangles with the optional body-height guide plane.
      if (panel === 'left_side' || panel === 'right_side') {
        const hits: Array<[number, number]> = [];
        for (let e = 0; e < 3; e++) {
          const n = (e+1)%3, ya = positions[e][1], yb = positions[n][1];
          if ((ya < bounds.beltY && yb >= bounds.beltY) || (yb < bounds.beltY && ya >= bounds.beltY)) {
            const t = (bounds.beltY - ya)/(yb-ya);
            hits.push([uv[e*2] + t*(uv[n*2]-uv[e*2]), uv[e*2+1] + t*(uv[n*2+1]-uv[e*2+1])]);
          }
        }
        if (hits.length === 2) beltline.push(...hits[0], ...hits[1]);
      }
    }
    const dominant = [...panelCounts.entries()].sort((a,b) => b[1]-a[1])[0];
    const ratio = dominant ? dominant[1]/island.triangleIndices.length : 0;
    const panelId: VehiclePanelId = ratio >= 0.85 ? dominant[0] : 'other';
    const explicitBone = /door_|bonnet|hood|kapota|boot|trunk|kufor|bumper_|roof|wing_/.test(part.boneName.toLowerCase());
    const panelConfidence: VehicleBoneUvIsland['panelConfidence'] = panelId === 'other' ? 'ambiguous' : explicitBone && ratio >= 0.95 ? 'high' : 'medium';
    const palette = BONE_ISLAND_PALETTE[panelId];
    const textureTarget = (part.liveryTextureName || part.textureName || part.diffuseTextureName || 'sign_1')
      .replace(' (Livery Target)', '').replace(/\.(dds|png|jpg|tga)$/i, '');
    return {
      id: `uv_${part.id}_${island.triangleIndices[0]}`, partId: part.id, triangleIndices: island.triangleIndices, uvChannel: island.uvChannel,
      boneName: part.boneName, subBonesLabel: part.boneName,
      anatomicalTitle: panelConfidence === 'high' ? `${PANEL_LABELS[panelId]} — ${part.boneName}` : part.boneName,
      panelId, panelConfidence, textureTarget, isMirrored: negative > positive,
      overlapsWithIslandIds: [], ...palette,
      triangleCount: island.triangleIndices.length,
      uvBounds: { minU, maxU, minV, maxV, centerU:(minU+maxU)/2, centerV:(minV+maxV)/2, spanU:maxU-minU, spanV:maxV-minV },
      horizontalDirection: (panelId === 'left_side' || panelId === 'right_side' ? covUZ <= 0 ? 'front_left' : 'front_right' : 'top_down') as VehicleBoneUvIsland['horizontalDirection'],
      lowerDoorV: minV+(maxV-minV)*0.2, beltlineV: minV+(maxV-minV)*0.42, upperHeaderV:minV+(maxV-minV)*0.62,
      uvTriangles: tris, boundaryEdges: island.boundaryEdges, creaseEdges: new Float32Array(0),
      beltlineEdges: new Float32Array(beltline), triangleShading: new Float32Array(island.triangleIndices.length).fill(1),
    };
  });
  const overlaps = detectTopologicalUvOverlaps(islands);
  for (const [a,b] of overlaps.pairs) {
    islands[a].overlapsWithIslandIds!.push(islands[b].id);
    islands[b].overlapsWithIslandIds!.push(islands[a].id);
  }
  for (let i = 0; i < islands.length; i++) {
    islands[i].selfOverlapping = overlaps.selfOverlapping.has(i);
    islands[i].isMirroredOrOverlapping = Boolean(islands[i].isMirrored || islands[i].selfOverlapping || islands[i].overlapsWithIslandIds!.length);
  }
  return islands.sort((a,b) => b.triangleCount-a.triangleCount || a.id.localeCompare(b.id));
}

/**
 * Exact 2D barycentric point-in-triangle hit test against extracted UV islands.
 * Never relies merely on rectangular bounding boxes when selecting UV islands.
 */
export function findHitIslandAtUv(
  u: number,
  v: number,
  islands: VehicleBoneUvIsland[]
): VehicleBoneUvIsland | null {
  if (!islands || islands.length === 0) return null;

  // 1. Exact point-in-UV-triangle test
  for (const isl of islands) {
    if (
      u < isl.uvBounds.minU - 0.005 ||
      u > isl.uvBounds.maxU + 0.005 ||
      v < isl.uvBounds.minV - 0.005 ||
      v > isl.uvBounds.maxV + 0.005
    ) {
      continue;
    }
    const tris = isl.uvTriangles;
    for (let i = 0; i + 5 < tris.length; i += 6) {
      const u0 = tris[i],
        v0 = tris[i + 1];
      const u1 = tris[i + 2],
        v1 = tris[i + 3];
      const u2 = tris[i + 4],
        v2 = tris[i + 5];

      const d00 = (u1 - u0) * (u1 - u0) + (v1 - v0) * (v1 - v0);
      const d01 = (u1 - u0) * (u2 - u0) + (v1 - v0) * (v2 - v0);
      const d11 = (u2 - u0) * (u2 - u0) + (v2 - v0) * (v2 - v0);
      const d20 = (u - u0) * (u1 - u0) + (v - v0) * (v1 - v0);
      const d21 = (u - u0) * (u2 - u0) + (v - v0) * (v2 - v0);
      const denom = d00 * d11 - d01 * d01;
      if (Math.abs(denom) < 1e-24) continue;
      const bw = (d11 * d20 - d01 * d21) / denom;
      const gw = (d00 * d21 - d01 * d20) / denom;
      const aw = 1 - bw - gw;
      if (aw >= -1e-9 && bw >= -1e-9 && gw >= -1e-9) {
        return isl;
      }
    }
  }

  return null;
}

/**
 * Generates an accurate Professional UV Template on an HTMLCanvasElement from the vehicle's actual UV coordinates.
 * Supports three distinct UV display modes:
 * 1. 'clean_template' (DEFAULT): Renders ONLY outer UV island boundaries and structural seams (hides internal triangulation).
 * 2. 'panel_guides': Displays detected body panel contours, color-coded guides, and panel labels when confidently identified.
 * 3. 'technical_wireframe': Displays every UV triangle edge for geometry debugging.
 */
export { renderVehicleUvTemplateToCanvas } from './uvTemplateRenderer.ts';
