import type { NativeUvEdit, NativeUvSource } from './advancedUv.ts';
import type { UvMappablePart } from './liveryUvMapper.ts';
import type { TopologicalUvIsland } from './uvTopology.ts';
import { getTextureUvs } from './vehicleTextureMapping.ts';

export type UvMatrix = [number, number, number, number, number, number];
export type VisualUvIsland = Pick<TopologicalUvIsland, 'partId' | 'triangleIndices' | 'uvTriangles' | 'boundaryEdges'> & { id: string; uvChannel?: 0 | 1; textureTarget?: string; overlapsWithIslandIds?: string[]; selfOverlapping?: boolean };
export type NativeUvPart = UvMappablePart & { nativeUvSources?: NativeUvSource[] };
export type UvPreview = Map<string, { uvs: Float32Array; channel: 0 | 1 }>;
export const IDENTITY_UV: UvMatrix = [1, 0, 0, 1, 0, 0];

export function transformUv(m: UvMatrix, u: number, v: number): [number, number] {
  return [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
}

export function composeUv(a: UvMatrix, b: UvMatrix): UvMatrix {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}

export function uvBounds(points: ArrayLike<number>, matrix: UvMatrix = IDENTITY_UV) {
  let u = Infinity, v = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    const p = transformUv(matrix, points[i], points[i + 1]);
    u = Math.min(u, p[0]); v = Math.min(v, p[1]); maxU = Math.max(maxU, p[0]); maxV = Math.max(maxV, p[1]);
  }
  return { u, v, width: maxU - u, height: maxV - v };
}

/** Follow parser provenance, never infer native faces from positions or UV coincidences. */
export function nativeIslandFaces(part: NativeUvPart, island: VisualUvIsland): Map<string, number[]> {
  const groups = new Map<string, Set<number>>();
  for (const triangle of island.triangleIndices) {
    const vertex = part.indices?.[triangle * 3] ?? triangle * 3;
    const source = part.nativeUvSources?.find(item => vertex >= item.vertexOffset && vertex < item.vertexOffset + item.vertexIndices.length);
    if (!source) throw new Error('Native triangle provenance is unavailable for this surface.');
    const local = vertex - source.vertexOffset, face = source.triangleIndices[Math.floor(local / 3)];
    if (face === undefined) throw new Error('Native triangle provenance is incomplete.');
    const faces = groups.get(source.componentId) || new Set<number>(); faces.add(face); groups.set(source.componentId, faces);
  }
  return new Map([...groups].map(([id, faces]) => [id, [...faces].sort((a, b) => a - b)]));
}

export function islandNativeEdits(part: NativeUvPart, island: VisualUvIsland, matrix: UvMatrix, model: string, target: string): NativeUvEdit[] {
  const region = uvBounds(island.uvTriangles, matrix);
  return [...nativeIslandFaces(part, island)].map(([componentId, triangles]) => ({ model, componentId, targetTexture: target, projection: 'existing', region, island: { triangles, matrix } }));
}

export function islandEditBlocker(parts: NativeUvPart[], island: VisualUvIsland): string | null {
  const part = parts.find(item => item.id === island.partId);
  if (!part?.isLiveryPaint) return 'This surface is not assigned to a paint texture. Use Add selected surface when supported.';
  try {
    const faces = nativeIslandFaces(part, island);
    for (const [componentId, selected] of faces) {
      const chosen = new Set(selected), vertices = new Set<number>();
      for (const item of parts) for (const source of item.nativeUvSources || []) if (source.componentId === componentId) {
        source.triangleIndices.forEach((face, index) => { if (chosen.has(face)) for (let i = 0; i < 3; i++) vertices.add(source.vertexIndices[index * 3 + i]); });
      }
      for (const item of parts) for (const source of item.nativeUvSources || []) if (source.componentId === componentId) {
        for (let t = 0; t < source.triangleIndices.length; t++) if (!chosen.has(source.triangleIndices[t]) && [0, 1, 2].some(i => vertices.has(source.vertexIndices[t * 3 + i]))) {
          return 'This island shares native vertices with another island. Independent editing requires an unsupported geometry seam split.';
        }
      }
    }
    return null;
  } catch (reason) { return reason instanceof Error ? reason.message : 'This surface cannot be edited safely.'; }
}

export function previewIslandTransforms(parts: NativeUvPart[], islands: VisualUvIsland[], transforms: Map<string, UvMatrix>): UvPreview {
  const result: UvPreview = new Map();
  for (const island of islands) {
    const matrix = transforms.get(island.id), part = parts.find(item => item.id === island.partId);
    if (!matrix || !part) continue;
    const source = getTextureUvs(part, island.uvChannel ?? 'material');
    if (!source) continue;
    const current = result.get(part.id) || { uvs: source.slice(), channel: island.uvChannel ?? part.textureUvChannel ?? 0 };
    if (current.channel !== (island.uvChannel ?? part.textureUvChannel ?? 0)) throw new Error('Edit one UV channel at a time.');
    for (const triangle of island.triangleIndices) for (let corner = 0; corner < 3; corner++) {
      const vertex = part.indices?.[triangle * 3 + corner] ?? triangle * 3 + corner;
      const [u, v] = transformUv(matrix, source[vertex * 2], source[vertex * 2 + 1]);
      current.uvs[vertex * 2] = u; current.uvs[vertex * 2 + 1] = v;
    }
    result.set(part.id, current);
  }
  return result;
}

export function uvIslandContains(island: VisualUvIsland, u: number, v: number, matrix: UvMatrix = IDENTITY_UV): boolean {
  for (let i = 0; i < island.uvTriangles.length; i += 6) {
    const p = [0, 2, 4].map(offset => transformUv(matrix, island.uvTriangles[i + offset], island.uvTriangles[i + offset + 1]));
    const cross = (a: number[], b: number[]) => (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]);
    const s = [cross(p[0], p[1]), cross(p[1], p[2]), cross(p[2], p[0])];
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
    if (Math.abs(area) > 1e-16 && (s.every(value => value >= -1e-10) || s.every(value => value <= 1e-10))) return true;
  }
  return false;
}
