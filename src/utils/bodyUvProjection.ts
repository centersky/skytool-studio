import { bodyProjectionParts } from './bodyUvTemplates.ts';
import { computeVehicleGlobalBounds, extractVehicleBoneUvIslands, type UvMappablePart, type VehicleBoneUvIsland } from './liveryUvMapper.ts';
import { rasterizeLiveryUv } from './liveryAtlasCoverage.ts';

export const PROJECTED_BODY_TARGET = 'projected-body';
type Axis = 0 | 1 | 2;
type Direction = 'left' | 'right' | 'top' | 'bottom' | 'front' | 'rear';
interface ProjectionChart {
  axisU: Axis;
  axisV: Axis;
  directionU: 1 | -1;
  rect: [left: number, bottom: number, width: number, height: number];
}

const charts: Record<Direction, ProjectionChart> = {
  left: { axisU: 2, axisV: 1, directionU: -1, rect: [.04, .765, .92, .205] },
  right: { axisU: 2, axisV: 1, directionU: 1, rect: [.04, .53, .92, .205] },
  top: { axisU: 2, axisV: 0, directionU: -1, rect: [.035, .28, .58, .205] },
  bottom: { axisU: 2, axisV: 0, directionU: 1, rect: [.035, .045, .58, .205] },
  front: { axisU: 0, axisV: 1, directionU: 1, rect: [.65, .28, .315, .205] },
  rear: { axisU: 0, axisV: 1, directionU: -1, rect: [.65, .045, .315, .205] },
};

interface ChartMesh {
  name: string;
  direction: Direction;
  positions: number[];
  normals: number[];
}

export interface ProjectedBody {
  parts: UvMappablePart[];
  islands: VehicleBoneUvIsland[];
}

const facesByAxis: Record<Axis, readonly [negative: Direction, positive: Direction]> = {
  0: ['right', 'left'], 1: ['bottom', 'top'], 2: ['rear', 'front'],
};

function splitPart(part: UvMappablePart, center: number[], halfSpan: number[]): ChartMesh[] {
  const { positions, normals, indices } = part;
  const groups = new Map<Direction, ChartMesh>();
  const count = indices?.length ?? positions.length / 3;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = (indices?.[i] ?? i) * 3;
    const b = (indices?.[i + 1] ?? i + 1) * 3;
    const c = (indices?.[i + 2] ?? i + 2) * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const x = aby * acz - abz * acy, y = abz * acx - abx * acz, z = abx * acy - aby * acx;
    const length = Math.hypot(x, y, z);
    if (!Number.isFinite(length) || length === 0) continue;
    const avgX = normals[a] + normals[b] + normals[c];
    const avgY = normals[a + 1] + normals[b + 1] + normals[c + 1];
    const avgZ = normals[a + 2] + normals[b + 2] + normals[c + 2];
    const orientation = x * avgX + y * avgY + z * avgZ < 0 ? -1 : 1;
    const axis: Axis = Math.abs(y) > Math.abs(x) && Math.abs(y) > Math.abs(z)
      ? 1 : Math.abs(x) >= Math.abs(z) ? 0 : 2;
    const offset = (positions[a + axis] + positions[b + axis] + positions[c + axis]) / 3 - center[axis];
    // Both sides of an outer panel project onto the same view. An inward normal at an
    // outer edge should not draw a second copy of the bumper or door on the opposite view.
    const facing = Math.abs(offset) > halfSpan[axis] * .38 ? offset : [x, y, z][axis] * orientation;
    const direction = facesByAxis[axis][facing >= 0 ? 1 : 0];
    let group = groups.get(direction);
    if (!group) {
      group = { name: part.id, direction, positions: [], normals: [] };
      groups.set(direction, group);
    }
    for (const vertex of [a, b, c]) {
      group.positions.push(positions[vertex], positions[vertex + 1], positions[vertex + 2]);
      const nx = normals[vertex], ny = normals[vertex + 1], nz = normals[vertex + 2];
      if (Math.hypot(nx, ny, nz) > 0) group.normals.push(nx, ny, nz);
      else group.normals.push(x * orientation / length, y * orientation / length, z * orientation / length);
    }
  }
  return [...groups.values()];
}

function outlineProjectedSurface(uvs: Float32Array, coverage: Uint8Array, size: number): Float32Array {
  coverage.fill(0);
  let left = size, right = -1, top = size, bottom = -1;
  for (let i = 0; i + 5 < uvs.length; i += 6) {
    const uv: [number, number, number, number, number, number] = [uvs[i], uvs[i + 1], uvs[i + 2], uvs[i + 3], uvs[i + 4], uvs[i + 5]];
    rasterizeLiveryUv(uv, size, size, pixel => {
      coverage[pixel] = 1;
      const x = pixel % size, y = Math.floor(pixel / size);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    });
  }
  const edges: number[] = [];
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const pixel = y * size + x;
    if (!coverage[pixel]) continue;
    const u0 = x / size, u1 = (x + 1) / size, v0 = 1 - y / size, v1 = 1 - (y + 1) / size;
    if (y === top || !coverage[pixel - size]) edges.push(u0, v0, u1, v0);
    if (y === bottom || !coverage[pixel + size]) edges.push(u0, v1, u1, v1);
    if (x === left || !coverage[pixel - 1]) edges.push(u0, v0, u0, v1);
    if (x === right || !coverage[pixel + 1]) edges.push(u1, v0, u1, v1);
  }
  return new Float32Array(edges);
}

/** Builds a second body mesh. Its UVs belong to the projected texture only. */
export function projectBodyUv(parts: UvMappablePart[]): ProjectedBody {
  const bodyParts = bodyProjectionParts(parts);
  const bounds = computeVehicleGlobalBounds(bodyParts);
  const minima = [bounds.minX, bounds.minY, bounds.minZ], maxima = [bounds.maxX, bounds.maxY, bounds.maxZ];
  const center = minima.map((minimum, axis) => (maxima[axis] + minimum) / 2);
  const halfSpan = minima.map((minimum, axis) => (maxima[axis] - minimum) / 2);
  const meshes = bodyParts.flatMap(part => splitPart(part, center, halfSpan));
  if (!meshes.length) throw new Error('No supported painted body geometry is available to project.');
  const result = meshes.map(mesh => {
    const { axisU, axisV, directionU, rect: [left, bottom, width, height] } = charts[mesh.direction];
    const spanU = maxima[axisU] - minima[axisU], spanV = maxima[axisV] - minima[axisV];
    const fit = Math.min(width / spanU, height / spanV);
    const centerU = (maxima[axisU] + minima[axisU]) / 2, centerV = (maxima[axisV] + minima[axisV]) / 2;
    const positions = new Float32Array(mesh.positions), uvs = new Float32Array(2 * positions.length / 3);
    for (let i = 0; i < positions.length / 3; i++) {
      uvs[i * 2] = left + width / 2 + (positions[i * 3 + axisU] - centerU) * fit * directionU;
      uvs[i * 2 + 1] = bottom + height / 2 + (positions[i * 3 + axisV] - centerV) * fit;
    }
    return {
      id: `${mesh.name}_${mesh.direction}`, boneName: mesh.name, isLiveryPaint: true, hasAuthoredUvs: true,
      liveryTextureName: PROJECTED_BODY_TARGET, positions, uvs, normals: new Float32Array(mesh.normals),
    };
  });
  const islands = extractVehicleBoneUvIslands(result, bounds);
  // The clean template shows each part's projected silhouette. Coincident exterior and
  // interior sheets may share pixels without turning their joined edges into wireframe.
  const size = 2048, coverage = new Uint8Array(size * size);
  const geometryById = new Map(result.map(part => [part.id, part.uvs]));
  for (const island of islands) {
    const uvs = geometryById.get(island.partId || '');
    island.boundaryEdges = uvs ? outlineProjectedSurface(uvs, coverage, size) : new Float32Array();
    geometryById.delete(island.partId || '');
  }
  return { parts: result, islands };
}

/** The OBJ and the PNG renderer use the same projected UV buffers, including split edges. */
export function serializeProjectedBodyObj(projection: ProjectedBody, materialFile: string): string {
  const lines = [`mtllib ${materialFile}`, 'usemtl projected_body'];
  let base = 1;
  for (const { id, positions, uvs, normals } of projection.parts) {
    lines.push(`o ${id.replace(/[^\w.-]/g, '_')}`);
    const vertices = positions.length / 3;
    for (let i = 0; i < vertices; i++) {
      lines.push(`v ${positions[i * 3]} ${positions[i * 3 + 1]} ${positions[i * 3 + 2]}`);
      lines.push(`vt ${uvs[i * 2]} ${uvs[i * 2 + 1]}`);
      lines.push(`vn ${normals[i * 3]} ${normals[i * 3 + 1]} ${normals[i * 3 + 2]}`);
    }
    for (let i = base; i < base + vertices; i += 3) lines.push(`f ${i}/${i}/${i} ${i + 1}/${i + 1}/${i + 1} ${i + 2}/${i + 2}/${i + 2}`);
    base += vertices;
  }
  return lines.join('\n') + '\n';
}
