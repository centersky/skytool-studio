import { getTextureUvs, resolveTextureUvChannel, type UvChannelSelection } from './vehicleTextureMapping.ts';
import type { UvMappablePart } from './liveryUvMapper.ts';
import type { TopologicalUvIsland } from './uvTopology.ts';
import { normalizeTextureTarget } from './uvTemplateRenderer.ts';

type Point = [number, number];
const key = (a: string, b: string) => [a, b].sort().join('|');

/** Audit original triangles independently of the template's island/edge counts. No UV mutations. */
export function auditUvTemplateGeometry(
  parts: UvMappablePart[], islands: TopologicalUvIsland[], target: string, channel: UvChannelSelection = 'material'
) {
  const rows = parts.map((part) => {
    const sourceTriangles = Math.floor((part.indices?.length ?? part.positions.length / 3) / 3);
    const texture = part.liveryTextureName || part.diffuseTextureName || null;
    const targetMatches = texture !== null && normalizeTextureTarget(texture) === normalizeTextureTarget(target);
    const uvChannel = resolveTextureUvChannel(part, channel);
    const uvs = getTextureUvs(part, channel);
    const included = new Set(targetMatches ? islands.filter((island) => island.partId === part.id).flatMap((island) => [...island.triangleIndices]) : []);
    const exclusions = new Map<string, number[]>();
    let validUvTriangles = 0, collapsedUvTriangles = 0, outsideTextureTriangles = 0, crossingTextureTriangles = 0;
    const meshEdges = new Map<string, string[]>();
    const exclude = (reason: string, triangle: number) => {
      const indices = exclusions.get(reason) || [];
      indices.push(triangle); exclusions.set(reason, indices);
    };
    for (let triangle = 0; triangle < sourceTriangles; triangle++) {
      if (!targetMatches) { exclude(texture ? 'different_texture_target' : 'no_texture_assignment', triangle); continue; }
      if (part.category === 'wheel') { exclude('wheel_geometry', triangle); continue; }
      if (part.isLiveryPaint === false) { exclude('explicit_non_livery_material', triangle); continue; }
      if (!uvs || (uvChannel === 0 ? part.hasAuthoredUvs === false : part.hasAuthoredSecondaryUvs === false)) { exclude('missing_authored_uv_channel', triangle); continue; }
      if (uvs.length !== part.positions.length / 3 * 2) { exclude('uv_vertex_count_mismatch', triangle); continue; }
      const vertices = [0, 1, 2].map((corner) => part.indices ? part.indices[triangle * 3 + corner] : triangle * 3 + corner);
      if (vertices.some((vertex) => !Number.isInteger(vertex) || vertex < 0 || vertex * 3 + 2 >= part.positions.length)) {
        exclude('invalid_vertex_index', triangle); continue;
      }
      if (vertices.some((vertex) => !part.positions.subarray(vertex * 3, vertex * 3 + 3).every(Number.isFinite))) {
        exclude('non_finite_position', triangle); continue;
      }
      const uv: Point[] = vertices.map((vertex) => [uvs[vertex * 2], uvs[vertex * 2 + 1]]);
      if (uv.some((point) => !point.every(Number.isFinite))) { exclude('non_finite_uv_coordinate', triangle); continue; }
      validUvTriangles++;
      if ((uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) === (uv[2][0] - uv[0][0]) * (uv[1][1] - uv[0][1])) collapsedUvTriangles++;
      if (uv.some((point) => point.some((value) => value < 0 || value > 1))) {
        if (triangleIntersectsTexture(uv)) crossingTextureTriangles++;
        else outsideTextureTriangles++;
      }
      const xyz = vertices.map((vertex) => Array.from(part.positions.subarray(vertex * 3, vertex * 3 + 3)).join(','));
      for (let edge = 0; edge < 3; edge++) {
        const next = (edge + 1) % 3;
        if (xyz[edge] === xyz[next]) continue;
        const edgeId = key(xyz[edge], xyz[next]);
        // Keep endpoint correspondence when comparing UVs at shared 3D edges.
        const uvId = xyz[edge] < xyz[next] ? `${uv[edge]}/${uv[next]}` : `${uv[next]}/${uv[edge]}`;
        const occurrences = meshEdges.get(edgeId) || [];
        occurrences.push(uvId); meshEdges.set(edgeId, occurrences);
      }
      if (!included.has(triangle)) exclude('valid_target_triangle_missing_from_template', triangle);
    }
    return {
      partId: part.id, uvChannel, textureSampler: part.textureSampler, bone: part.boneName, texture, targetMatches, sourceTriangles,
      validUvTriangles, includedTriangles: included.size, collapsedUvTriangles,
      outsideTextureTriangles, crossingTextureTriangles,
      sourceOpenMeshEdges: [...meshEdges.values()].filter((edges) => edges.length === 1).length,
      sourceNonManifoldMeshEdges: [...meshEdges.values()].filter((edges) => edges.length > 2).length,
      sourceUvSeams: [...meshEdges.values()].filter((edges) => edges.length === 2 && edges[0] !== edges[1]).length,
      exclusions: [...exclusions].map(([reason, triangles]) => ({ reason, count: triangles.length, triangleIndices: triangles })),
    };
  });
  const boundaries = islands.filter((island) => rows.some((row) => row.targetMatches && row.partId === island.partId)).map((island) => {
    const degree = new Map<string, number>(), edges = new Set<string>();
    let duplicateEdges = 0, zeroLengthEdges = 0, clippedEdges = 0;
    for (let i = 0; i < island.boundaryEdges.length; i += 4) {
      const uv = island.boundaryEdges.subarray(i, i + 4);
      const a = `${uv[0]},${uv[1]}`, b = `${uv[2]},${uv[3]}`, edgeId = key(a, b);
      if (a === b) { zeroLengthEdges++; continue; }
      if (edges.has(edgeId)) duplicateEdges++;
      edges.add(edgeId);
      degree.set(a, (degree.get(a) || 0) + 1); degree.set(b, (degree.get(b) || 0) + 1);
      if (uv.some((value) => value < 0 || value > 1)) clippedEdges++;
    }
    return { partId: island.partId, firstTriangle: island.triangleIndices[0], triangles: island.triangleIndices.length,
      edges: island.boundaryEdges.length / 4, duplicateEdges, zeroLengthEdges, clippedEdges,
      oddDegreeVertices: [...degree].filter(([, count]) => count % 2).map(([uv, degree]) => ({ uv, degree })) };
  });
  const matching = rows.filter((row) => row.targetMatches);
  return { target, channel,
    sourceTriangles: matching.reduce((sum, row) => sum + row.sourceTriangles, 0),
    validUvTriangles: matching.reduce((sum, row) => sum + row.validUvTriangles, 0),
    includedTriangles: matching.reduce((sum, row) => sum + row.includedTriangles, 0),
    excludedTriangles: matching.reduce((sum, row) => sum + row.exclusions.reduce((count, item) => count + item.count, 0), 0),
    clipping: 'Canvas clips original UV edges at [0,1]; no wrapping, synthetic closure edges, scaling, or repacking.',
    precision: 'Exact decoded Float32 endpoints; no decimal rounding or pixel-based welding.',
    collapsedUvs: 'Zero-area UV triangles remain in source counts and Technical Wireframe; they cannot enclose a paintable region. Valid neighbouring outlines are retained.',
    edgeDuplicates: 'Coincident boundaries on different source sheets retain their topology; only identical render strokes are deduplicated.',
    parts: rows, boundaries };
}

/** Clip only for diagnostics; source triangle coordinates and render paths remain untouched. */
function triangleIntersectsTexture(triangle: Point[]): boolean {
  let polygon = triangle;
  for (const [axis, boundary, sign] of [[0, 0, 1], [0, 1, -1], [1, 0, 1], [1, 1, -1]]) {
    const next: Point[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const aInside = (a[axis] - boundary) * sign >= 0, bInside = (b[axis] - boundary) * sign >= 0;
      if (aInside) next.push(a);
      if (aInside !== bInside) {
        const t = (boundary - a[axis]) / (b[axis] - a[axis]);
        next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    polygon = next;
  }
  return polygon.length > 0;
}
