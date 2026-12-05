import { getTextureUvs, resolveTextureUvChannel, type UvChannelSelection } from './vehicleTextureMapping.ts';
import type { UvMappablePart } from './liveryUvMapper.ts';

export interface TopologicalUvIsland {
  partId: string;
  uvChannel: 0 | 1;
  triangleIndices: Uint32Array;
  uvTriangles: Float32Array;
  boundaryEdges: Float32Array;
}

type Triangle = [number, number, number, number, number, number];
export function findUvIslandForTriangle<T extends { partId?: string; triangleIndices?: Uint32Array }>(islands: T[], partId: string, triangleIndex: number): T | undefined {
  return islands.find((island) => island.partId === partId && island.triangleIndices?.includes(triangleIndex));
}

export function canEditUvIslandIndependently(island: { partId?: string; triangleIndices?: Uint32Array; uvTriangles?: Float32Array; isMirrored?: boolean; selfOverlapping?: boolean; overlapsWithIslandIds?: string[] }): boolean {
  if (!island.partId || !island.triangleIndices?.length || island.selfOverlapping || island.overlapsWithIslandIds?.length) return false;
  if (!island.uvTriangles) return true;
  // Tiled coordinates reuse atlas pixels; collapsed faces have no paintable interior.
  if (island.uvTriangles.some((value) => value < 0 || value > 1)) return false;
  for (let i=0; i+5<island.uvTriangles.length; i+=6) {
    const uv = island.uvTriangles;
    if (Math.abs((uv[i+2]-uv[i])*(uv[i+5]-uv[i+1])-(uv[i+4]-uv[i])*(uv[i+3]-uv[i+1])) > 1e-20) return true;
  }
  return false;
}
type Bounds = { minU: number; minV: number; maxU: number; maxV: number };

const pointKey = (u: number, v: number) => `${u},${v}`;
const edgeKey = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;

/** Exact UV edge counting for an unlabelled triangle stream. No rounding, wrapping, or repacking. */
export function extractUvBoundaryEdges(triangles: Float32Array): Float32Array {
  const edges = new Map<string, { coordinates: number[]; count: number }>();
  const faces = new Set<string>();
  for (let i = 0; i + 5 < triangles.length; i += 6) {
    const uv = Array.from(triangles.subarray(i, i + 6));
    if (!uv.every(Number.isFinite)) continue;
    const vertices = [pointKey(uv[0], uv[1]), pointKey(uv[2], uv[3]), pointKey(uv[4], uv[5])];
    const face = [...vertices].sort().join('|');
    if (faces.has(face)) continue;
    faces.add(face);
    for (let e = 0; e < 3; e++) {
      const next = (e + 1) % 3;
      if (vertices[e] === vertices[next]) continue;
      const key = edgeKey(vertices[e], vertices[next]);
      const existing = edges.get(key);
      if (existing) existing.count++;
      else edges.set(key, { coordinates: [uv[e * 2], uv[e * 2 + 1], uv[next * 2], uv[next * 2 + 1]], count: 1 });
    }
  }
  return new Float32Array([...edges.values()].filter((edge) => edge.count === 1).flatMap((edge) => edge.coordinates));
}

/**
 * A UV island is edge-connected within a mesh/material domain in BOTH 3D and UV.
 * Exact duplicated vertices at normal splits are welded; UV-only coincidences and point contacts are not.
 */
export function extractTopologicalUvIslands(parts: UvMappablePart[], channel: UvChannelSelection = 'material'): TopologicalUvIsland[] {
  const result: TopologicalUvIsland[] = [];
  for (const part of parts) {
    const positions = part.positions;
    const uvChannel = resolveTextureUvChannel(part, channel);
    const uvs = getTextureUvs(part, channel);
    if (!uvs || uvs.length !== positions.length / 3 * 2) continue;
    const count = Math.floor((part.indices?.length ?? positions.length / 3) / 3);
    const triangles: Array<{ index: number; uv: Triangle; hasUvArea: boolean }> = [];
    const edges = new Map<string, Array<{ triangle: number; edge: number }>>();

    for (let t = 0; t < count; t++) {
      const vertices = [0, 1, 2].map((v) => part.indices ? part.indices[t * 3 + v] : t * 3 + v);
      if (vertices.some((v) => !Number.isInteger(v) || v < 0 || v * 3 + 2 >= positions.length)) continue;
      const uv = vertices.flatMap((v) => [uvs[v * 2], uvs[v * 2 + 1]]) as Triangle;
      if (!uv.every(Number.isFinite) || vertices.some((v) => !positions.subarray(v * 3, v * 3 + 3).every(Number.isFinite))) continue;
      const keys = vertices.map((v) => `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}/${pointKey(uvs[v * 2], uvs[v * 2 + 1])}`);
      const triangle = triangles.length;
      const hasUvArea = (uv[2] - uv[0]) * (uv[5] - uv[1]) !== (uv[4] - uv[0]) * (uv[3] - uv[1]);
      triangles.push({ index: t, uv, hasUvArea });
      for (let e = 0; e < 3; e++) {
        if (keys[e] === keys[(e + 1) % 3]) continue;
        const key = edgeKey(keys[e], keys[(e + 1) % 3]);
        const occurrences = edges.get(key);
        const edge = { triangle, edge: e };
        if (occurrences) occurrences.push(edge);
        else edges.set(key, [edge]);
      }
    }

    const parent = Int32Array.from({ length: triangles.length }, (_, i) => i);
    const root = (i: number): number => {
      while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
      return i;
    };
    const internalEdges = new Set<string>();
    for (const [key, occurrences] of edges) {
      // Non-manifold duplicates are kept separate rather than guessing which sheet is adjacent.
      if (occurrences.length !== 2) continue;
      const [a, b] = occurrences;
      const auv = triangles[a.triangle].uv;
      const buv = triangles[b.triangle].uv;
      const e = a.edge * 2;
      const next = ((a.edge + 1) % 3) * 2;
      const thirdA = ((a.edge + 2) % 3) * 2;
      const thirdB = ((b.edge + 2) % 3) * 2;
      const du = auv[next] - auv[e], dv = auv[next + 1] - auv[e + 1];
      const sideA = du * (auv[thirdA + 1] - auv[e + 1]) - dv * (auv[thirdA] - auv[e]);
      const sideB = du * (buv[thirdB + 1] - auv[e + 1]) - dv * (buv[thirdB] - auv[e]);
      // A UV fold is a boundary between overlapping sheets, not a clean internal diagonal.
      // Collapsed UV faces have no interior and must not erase a valid neighbour's boundary.
      // Float32 source coordinates are compared exactly; no pixel-scale snapping closes real seams.
      if (sideA !== 0 && sideB !== 0 && Math.sign(sideA) === Math.sign(sideB)) continue;
      if (sideA !== 0 && sideB !== 0) internalEdges.add(key);
      parent[root(a.triangle)] = root(b.triangle);
    }

    const groups = new Map<number, { indices: number[]; uvs: number[]; boundary: number[] }>();
    for (let i = 0; i < triangles.length; i++) {
      const key = root(i);
      let group = groups.get(key);
      if (!group) { group = { indices: [], uvs: [], boundary: [] }; groups.set(key, group); }
      group.indices.push(triangles[i].index);
      group.uvs.push(...triangles[i].uv);
    }
    for (const [edgeId, occurrences] of edges) {
      // Being connected elsewhere does not turn a fold/non-manifold edge into an internal edge.
      if (internalEdges.has(edgeId)) continue;
      for (const { triangle, edge } of occurrences) {
        // Zero-area UV faces remain in the source/technical triangle stream, but have no paintable outline.
        if (!triangles[triangle].hasUvArea) continue;
        const key = root(triangle);
        const uv = triangles[triangle].uv;
        const next = (edge + 1) % 3;
        groups.get(key)!.boundary.push(uv[edge * 2], uv[edge * 2 + 1], uv[next * 2], uv[next * 2 + 1]);
      }
    }
    for (const group of groups.values()) result.push({
      partId: part.id, uvChannel,
      triangleIndices: new Uint32Array(group.indices),
      uvTriangles: new Float32Array(group.uvs),
      boundaryEdges: new Float32Array(group.boundary),
    });
  }
  return result;
}

function triangleBounds(uv: Triangle): Bounds {
  return { minU: Math.min(uv[0], uv[2], uv[4]), maxU: Math.max(uv[0], uv[2], uv[4]),
    minV: Math.min(uv[1], uv[3], uv[5]), maxV: Math.max(uv[1], uv[3], uv[5]) };
}
const intersects = (a: Bounds, b: Bounds) => a.minU < b.maxU && b.minU < a.maxU && a.minV < b.maxV && b.minV < a.maxV;

/** Positive-area convex triangle intersection. Touching edges/vertices are not overlap. */
export function uvTrianglesOverlap(a: Triangle, b: Triangle): boolean {
  for (const uv of [a, b]) for (let e = 0; e < 3; e++) {
    const n = (e + 1) % 3;
    const nx = uv[n * 2 + 1] - uv[e * 2 + 1], ny = uv[e * 2] - uv[n * 2];
    const aa = [0, 1, 2].map((v) => a[v * 2] * nx + a[v * 2 + 1] * ny);
    const bb = [0, 1, 2].map((v) => b[v * 2] * nx + b[v * 2 + 1] * ny);
    const epsilon = Math.hypot(nx, ny) * 1e-12;
    if (Math.max(...aa) <= Math.min(...bb) + epsilon || Math.max(...bb) <= Math.min(...aa) + epsilon) return false;
  }
  return true;
}

interface TriangleTree extends Bounds { children?: [TriangleTree, TriangleTree]; triangles?: Triangle[] }
function buildTree(triangles: Triangle[]): TriangleTree | null {
  if (!triangles.length) return null;
  const bounds = triangles.reduce((a, uv) => {
    const b = triangleBounds(uv);
    return { minU: Math.min(a.minU, b.minU), minV: Math.min(a.minV, b.minV), maxU: Math.max(a.maxU, b.maxU), maxV: Math.max(a.maxV, b.maxV) };
  }, { minU: Infinity, minV: Infinity, maxU: -Infinity, maxV: -Infinity });
  if (triangles.length <= 8) return { ...bounds, triangles };
  const axis = bounds.maxU - bounds.minU > bounds.maxV - bounds.minV ? 0 : 1;
  triangles.sort((a, b) => (a[axis] + a[axis + 2] + a[axis + 4]) - (b[axis] + b[axis + 2] + b[axis + 4]));
  const mid = Math.floor(triangles.length / 2);
  return { ...bounds, children: [buildTree(triangles.slice(0, mid))!, buildTree(triangles.slice(mid))!] };
}
function treesOverlap(a: TriangleTree, b: TriangleTree): boolean {
  if (!intersects(a, b)) return false;
  if (a.children) return treesOverlap(a.children[0], b) || treesOverlap(a.children[1], b);
  if (b.children) return treesOverlap(a, b.children[0]) || treesOverlap(a, b.children[1]);
  return a.triangles!.some((ta) => b.triangles!.some((tb) => intersects(triangleBounds(ta), triangleBounds(tb)) && uvTrianglesOverlap(ta, tb)));
}
function selfOverlaps(node: TriangleTree): boolean {
  if (node.children) return selfOverlaps(node.children[0]) || selfOverlaps(node.children[1]) || treesOverlap(node.children[0], node.children[1]);
  return node.triangles!.some((a, i, all) => all.slice(i + 1).some((b) => intersects(triangleBounds(a), triangleBounds(b)) && uvTrianglesOverlap(a, b)));
}

/** BVH broad phase + exact triangle tests; rectangles only reject candidates, never establish overlap. */
export function detectTopologicalUvOverlaps(islands: Array<{ uvTriangles: Float32Array; textureTarget?: string }>): { pairs: Array<[number, number]>; selfOverlapping: Set<number> } {
  const trees = islands.map((island) => {
    const triangles: Triangle[] = [];
    for (let i = 0; i + 5 < island.uvTriangles.length; i += 6) {
      const uv = Array.from(island.uvTriangles.subarray(i, i + 6)) as Triangle;
      if (Math.abs((uv[2] - uv[0]) * (uv[5] - uv[1]) - (uv[4] - uv[0]) * (uv[3] - uv[1])) > 1e-20) triangles.push(uv);
    }
    return buildTree(triangles);
  });
  const pairs: Array<[number, number]> = [];
  const selfOverlapping = new Set<number>();
  const order = trees.map((tree, index) => ({ tree, index })).filter((item) => item.tree).sort((a, b) => a.tree!.minU - b.tree!.minU);
  for (let a = 0; a < order.length; a++) {
    const { tree, index: i } = order[a];
    if (selfOverlaps(tree!)) selfOverlapping.add(i);
    for (let b = a + 1; b < order.length && order[b].tree!.minU < tree!.maxU; b++) {
      const j = order[b].index;
      if ((islands[i].textureTarget || '').toLowerCase() !== (islands[j].textureTarget || '').toLowerCase()) continue;
      if (treesOverlap(tree!, order[b].tree!)) pairs.push([i, j]);
    }
  }
  return { pairs, selfOverlapping };
}
