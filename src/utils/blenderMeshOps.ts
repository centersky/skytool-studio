import { computeUvProjection } from './rageFormats.ts';
import type { UvProjectionMode } from './rageFormats.ts';
import { computeFlatVertexNormals, computeSmoothVertexNormals } from './yftMeshParser.ts';

export type BlenderInteractionMode =
  | 'OBJECT'
  | 'EDIT'
  | 'SCULPT'
  | 'VERTEX_PAINT'
  | 'WEIGHT_PAINT'
  | 'UV_PAINT';

export type BlenderModifierType =
  | 'MIRROR_X'
  | 'SUBSURF'
  | 'SOLIDIFY_WIDEBODY'
  | 'DECIMATE'
  | 'BEVEL'
  | 'ARRAY';

export interface BlenderModifierItem {
  id: string;
  type: BlenderModifierType;
  name: string;
  enabled: boolean;
  value: number; // e.g. thickness for solidify, levels for subsurf, ratio for decimate
}

export type CustomPartPrimitiveType =
  | 'blender_cube'
  | 'blender_plane'
  | 'blender_circle'
  | 'blender_uv_sphere'
  | 'blender_sphere'
  | 'blender_icosphere'
  | 'blender_cylinder'
  | 'blender_cone'
  | 'blender_torus'
  | 'blender_monkey'
  | 'widebody_fenders'
  | 'gt_aero_wing'
  | 'gt_wing'
  | 'roof_led_bar'
  | 'roof_scoop'
  | 'front_splitter'
  | 'bullbar_police'
  | 'twin_turbo_intercooler'
  | 'rollcage_tube'
  | 'hood_scoop';

export type MeshEditOperationType =
  | 'extrude_out'
  | 'inset_deflate'
  | 'bevel_chamfer'
  | 'subdivide'
  | 'loop_cut'
  | 'knife_cut'
  | 'array_linear'
  | 'decimate_collapse'
  | 'mirror_x'
  | 'shade_smooth'
  | 'shade_flat'
  | 'flip_normals'
  | 'snap_to_ground';

/**
 * Splits triangles that strictly cross plane (nx*x + ny*y + nz*z = offset) into 2 or 3
 * triangles while preserving outward winding order and leaving non-crossing triangles intact.
 */
function splitTrianglesByPlane(
  positions: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  offset: number
): Float32Array {
  if (positions.length > 180000) {
    return new Float32Array(positions);
  }
  const eps = 1e-5;
  const out: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  const lerpPt = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    da: number, db: number
  ): [number, number, number] => {
    const denom = da - db;
    const t = Math.abs(denom) < 1e-12 ? 0.5 : da / denom;
    return [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t];
  };

  for (let i = 0; i + 8 < positions.length; i += 9) {
    const verts: Array<[number, number, number]> = [
      [positions[i], positions[i + 1], positions[i + 2]],
      [positions[i + 3], positions[i + 4], positions[i + 5]],
      [positions[i + 6], positions[i + 7], positions[i + 8]],
    ];
    const dists = verts.map(([x, y, z]) => x * nx + y * ny + z * nz - offset);
    const signs = dists.map((d) => (d > eps ? 1 : d < -eps ? -1 : 0));
    const hasPos = signs.some((s) => s > 0);
    const hasNeg = signs.some((s) => s < 0);

    if (!hasPos || !hasNeg) {
      pushTri(...verts[0], ...verts[1], ...verts[2]);
      continue;
    }

    const zeroIdx = signs.findIndex((s) => s === 0);
    if (zeroIdx !== -1) {
      // One vertex lies on the cut plane; the other two lie on opposite sides.
      const i0 = zeroIdx;
      const i1 = (zeroIdx + 1) % 3;
      const i2 = (zeroIdx + 2) % 3;
      const m = lerpPt(...verts[i1], ...verts[i2], dists[i1], dists[i2]);
      pushTri(...verts[i0], ...verts[i1], ...m);
      pushTri(...verts[i0], ...m, ...verts[i2]);
      continue;
    }

    // One vertex is alone on one side; two vertices are on the opposite side.
    const posCount = signs.filter((s) => s > 0).length;
    const soloSign = posCount === 1 ? 1 : -1;
    const soloIdx = signs.findIndex((s) => s === soloSign);
    const iA = soloIdx;
    const iB = (soloIdx + 1) % 3;
    const iC = (soloIdx + 2) % 3;
    const p = lerpPt(...verts[iA], ...verts[iB], dists[iA], dists[iB]);
    const q = lerpPt(...verts[iA], ...verts[iC], dists[iA], dists[iC]);
    pushTri(...verts[iA], ...p, ...q);
    pushTri(...p, ...verts[iB], ...verts[iC]);
    pushTri(...p, ...verts[iC], ...q);
  }

  return new Float32Array(out);
}

function computePositionsBoundsCenter(positions: Float32Array) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    cx: Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0,
    cy: Number.isFinite(minY) ? (minY + maxY) * 0.5 : 0,
    cz: Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0,
    spanX: Number.isFinite(minX) ? maxX - minX : 0,
    spanZ: Number.isFinite(minZ) ? maxZ - minZ : 0,
  };
}

/**
 * Performs a real 3D mesh operation (Extrude Along Normals, Inflate/Bevel, Subdivide Triangles,
 * Mirror X, Shade Smooth, Shade Flat, Flip Normals, or Snap to Ground)
 * on a Float32Array of non-indexed or indexed triangle positions and returns updated positions, normals, and UVs.
 */
export function applyMeshEditOperation(
  positions: Float32Array,
  normals: Float32Array,
  operation: MeshEditOperationType,
  amount = 0.04,
  uvMode: UvProjectionMode = 'smart_livery'
): { positions: Float32Array; normals: Float32Array; uvs: Float32Array } {
  if (operation === 'shade_smooth') {
    const nextPos = new Float32Array(positions);
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'shade_flat') {
    const nextPos = new Float32Array(positions);
    const nextNorm = computeFlatVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'flip_normals') {
    const nextPos = new Float32Array(positions.length);
    for (let i = 0; i + 8 < positions.length; i += 9) {
      nextPos[i] = positions[i];
      nextPos[i + 1] = positions[i + 1];
      nextPos[i + 2] = positions[i + 2];

      nextPos[i + 3] = positions[i + 6];
      nextPos[i + 4] = positions[i + 7];
      nextPos[i + 5] = positions[i + 8];

      nextPos[i + 6] = positions[i + 3];
      nextPos[i + 7] = positions[i + 4];
      nextPos[i + 8] = positions[i + 5];
    }
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'snap_to_ground') {
    let minY = Infinity;
    for (let i = 1; i < positions.length; i += 3) {
      if (positions[i] < minY) minY = positions[i];
    }
    const shiftY = Number.isFinite(minY) ? -minY : 0;
    const nextPos = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      nextPos[i] = positions[i];
      nextPos[i + 1] = positions[i + 1] + shiftY;
      nextPos[i + 2] = positions[i + 2];
    }
    const nextNorm =
      normals.length === nextPos.length ? new Float32Array(normals) : computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'extrude_out' || operation === 'inset_deflate') {
    const dir = operation === 'extrude_out' ? amount : -amount;
    const nextPos = new Float32Array(positions.length);
    const safeNormals =
      normals.length === positions.length ? normals : computeSmoothVertexNormals(positions);

    for (let i = 0; i < positions.length; i += 3) {
      nextPos[i] = positions[i] + safeNormals[i] * dir;
      nextPos[i + 1] = positions[i + 1] + safeNormals[i + 1] * dir * 0.65;
      nextPos[i + 2] = positions[i + 2] + safeNormals[i + 2] * dir;
    }
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'bevel_chamfer') {
    const shrink = Math.max(0.01, Math.min(0.45, Math.abs(amount) > 0.005 ? Math.abs(amount) * 1.5 : 0.06));
    const keep = 1 - shrink;
    const nextPos = new Float32Array(positions.length);
    for (let i = 0; i + 8 < positions.length; i += 9) {
      const cx = (positions[i] + positions[i + 3] + positions[i + 6]) / 3;
      const cy = (positions[i + 1] + positions[i + 4] + positions[i + 7]) / 3;
      const cz = (positions[i + 2] + positions[i + 5] + positions[i + 8]) / 3;
      for (let k = 0; k < 9; k += 3) {
        nextPos[i + k] = positions[i + k] * keep + cx * shrink;
        nextPos[i + k + 1] = positions[i + k + 1] * keep + cy * shrink;
        nextPos[i + k + 2] = positions[i + k + 2] * keep + cz * shrink;
      }
    }
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'subdivide') {
    const passes = amount >= 1.5 ? 2 : 1;
    let working = positions;
    for (let pass = 0; pass < passes; pass++) {
      if (working.length > 36000) break;
      const subTris: number[] = [];
      for (let i = 0; i + 8 < working.length; i += 9) {
        const ax = working[i], ay = working[i + 1], az = working[i + 2];
        const bx = working[i + 3], by = working[i + 4], bz = working[i + 5];
        const cx = working[i + 6], cy = working[i + 7], cz = working[i + 8];
        const abx = (ax + bx) * 0.5, aby = (ay + by) * 0.5, abz = (az + bz) * 0.5;
        const bcx = (bx + cx) * 0.5, bcy = (by + cy) * 0.5, bcz = (bz + cz) * 0.5;
        const cax = (cx + ax) * 0.5, cay = (cy + ay) * 0.5, caz = (cz + az) * 0.5;
        subTris.push(
          ax, ay, az, abx, aby, abz, cax, cay, caz,
          abx, aby, abz, bx, by, bz, bcx, bcy, bcz,
          cax, cay, caz, bcx, bcy, bcz, cx, cy, cz,
          abx, aby, abz, bcx, bcy, bcz, cax, cay, caz
        );
      }
      working = new Float32Array(subTris);
    }
    const nextPos = working === positions ? new Float32Array(positions) : working;
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'loop_cut') {
    const { cx, cz, spanX, spanZ } = computePositionsBoundsCenter(positions);
    const cutAlongX = spanX >= spanZ;
    const nextPos = splitTrianglesByPlane(
      positions,
      cutAlongX ? 1 : 0,
      0,
      cutAlongX ? 0 : 1,
      cutAlongX ? cx : cz
    );
    const nextNorm =
      normals.length === nextPos.length ? new Float32Array(normals) : computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'knife_cut') {
    const { cx, cz } = computePositionsBoundsCenter(positions);
    const invSqrt2 = Math.SQRT1_2;
    const nextPos = splitTrianglesByPlane(
      positions,
      invSqrt2,
      0,
      invSqrt2,
      (cx + cz) * invSqrt2
    );
    const nextNorm =
      normals.length === nextPos.length ? new Float32Array(normals) : computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'array_linear') {
    if (positions.length * 2 > 180000) {
      const nextNorm = computeSmoothVertexNormals(positions);
      const nextUv = computeUvProjection(positions, nextNorm, uvMode);
      return { positions: new Float32Array(positions), normals: nextNorm, uvs: nextUv };
    }
    const { spanX } = computePositionsBoundsCenter(positions);
    const stepX = Math.abs(amount) >= 0.15 ? amount : Math.max(0.35, spanX * 1.15);
    const nextPos = new Float32Array(positions.length * 2);
    nextPos.set(positions, 0);
    for (let i = 0; i < positions.length; i += 3) {
      nextPos[positions.length + i] = positions[i] + stepX;
      nextPos[positions.length + i + 1] = positions[i + 1];
      nextPos[positions.length + i + 2] = positions[i + 2];
    }
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  if (operation === 'decimate_collapse') {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    const ratio = amount >= 0.08 && amount <= 0.95 ? amount : 0.5;
    const cellSize = Math.max(1e-4, diag * (1 - ratio) * 0.22);
    const buckets = new Map<string, { sx: number; sy: number; sz: number; count: number }>();
    const keys: string[] = [];
    const keyFor = (x: number, y: number, z: number) =>
      `${Math.round(x / cellSize)},${Math.round(y / cellSize)},${Math.round(z / cellSize)}`;

    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      const k = keyFor(x, y, z);
      keys.push(k);
      const entry = buckets.get(k);
      if (entry) {
        entry.sx += x; entry.sy += y; entry.sz += z; entry.count += 1;
      } else {
        buckets.set(k, { sx: x, sy: y, sz: z, count: 1 });
      }
    }

    const kept: number[] = [];
    for (let t = 0; t + 2 < keys.length; t += 3) {
      const k0 = keys[t], k1 = keys[t + 1], k2 = keys[t + 2];
      if (k0 === k1 || k1 === k2 || k0 === k2) continue;
      const b0 = buckets.get(k0)!;
      const b1 = buckets.get(k1)!;
      const b2 = buckets.get(k2)!;
      kept.push(
        b0.sx / b0.count, b0.sy / b0.count, b0.sz / b0.count,
        b1.sx / b1.count, b1.sy / b1.count, b1.sz / b1.count,
        b2.sx / b2.count, b2.sy / b2.count, b2.sz / b2.count
      );
    }

    const nextPos = kept.length >= 9 ? new Float32Array(kept) : new Float32Array(positions);
    const nextNorm = computeSmoothVertexNormals(nextPos);
    const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
    return { positions: nextPos, normals: nextNorm, uvs: nextUv };
  }

  // 'mirror_x': Symmetrizes across the X=0 plane
  const nextPos = new Float32Array(positions.length);
  for (let i = 0; i + 8 < positions.length; i += 9) {
    nextPos[i] = -positions[i];
    nextPos[i + 1] = positions[i + 1];
    nextPos[i + 2] = positions[i + 2];

    nextPos[i + 3] = -positions[i + 6];
    nextPos[i + 4] = positions[i + 7];
    nextPos[i + 5] = positions[i + 8];

    nextPos[i + 6] = -positions[i + 3];
    nextPos[i + 7] = positions[i + 4];
    nextPos[i + 8] = positions[i + 5];
  }
  const nextNorm = computeSmoothVertexNormals(nextPos);
  const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
  return { positions: nextPos, normals: nextNorm, uvs: nextUv };
}

/**
 * Slices a mesh with a loop-cut plane perpendicular to the chosen local axis at `offset`.
 */
export function applyLoopCutAtOffset(
  positions: Float32Array,
  normals: Float32Array,
  axis: 'x' | 'y' | 'z',
  offset: number,
  uvMode: UvProjectionMode = 'smart_livery'
): { positions: Float32Array; normals: Float32Array; uvs: Float32Array } {
  const nx = axis === 'x' ? 1 : 0;
  const ny = axis === 'y' ? 1 : 0;
  const nz = axis === 'z' ? 1 : 0;
  const nextPos = splitTrianglesByPlane(positions, nx, ny, nz, offset);
  const nextNorm =
    normals.length === nextPos.length ? new Float32Array(normals) : computeSmoothVertexNormals(nextPos);
  const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
  return { positions: nextPos, normals: nextNorm, uvs: nextUv };
}

/**
 * Slices a mesh along the 3D plane passing through `pointA` and `pointB` aligned with `viewDir`,
 * matching Blender's interactive Knife tool.
 */
export function applyCustomPlaneCut(
  positions: Float32Array,
  normals: Float32Array,
  pointA: [number, number, number],
  pointB: [number, number, number],
  viewDir: [number, number, number],
  uvMode: UvProjectionMode = 'smart_livery'
): { positions: Float32Array; normals: Float32Array; uvs: Float32Array } {
  const dx = pointB[0] - pointA[0];
  const dy = pointB[1] - pointA[1];
  const dz = pointB[2] - pointA[2];
  let nx = dy * viewDir[2] - dz * viewDir[1];
  let ny = dz * viewDir[0] - dx * viewDir[2];
  let nz = dx * viewDir[1] - dy * viewDir[0];
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-6) {
    return applyMeshEditOperation(positions, normals, 'knife_cut', 0.04, uvMode);
  }
  nx /= len;
  ny /= len;
  nz /= len;
  const offset = pointA[0] * nx + pointA[1] * ny + pointA[2] * nz;
  const nextPos = splitTrianglesByPlane(positions, nx, ny, nz, offset);
  const nextNorm =
    normals.length === nextPos.length ? new Float32Array(normals) : computeSmoothVertexNormals(nextPos);
  const nextUv = computeUvProjection(nextPos, nextNorm, uvMode);
  return { positions: nextPos, normals: nextNorm, uvs: nextUv };
}

/**
 * Generates vertex positions for Blender Mesh Primitives or Sollumz RAGE modification parts
 * when the user clicks "Add (Shift+A)" in the Blender Viewport Header or Left Toolbar.
 */
export function buildCustomModPartPositions(modType: CustomPartPrimitiveType): {
  id: string;
  name: string;
  boneName: string;
  category: 'primary' | 'secondary' | 'accent';
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  explodeVector: [number, number, number];
} {
  let positions: Float32Array;
  let boneName = 'misc_mod_a';
  let name = 'Custom Mod Part';
  let category: 'primary' | 'secondary' | 'accent' = 'accent';
  let explodeVector: [number, number, number] = [0, 0.75, 0];

  const makeBox = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => {
    const x0 = cx - hx,
      x1 = cx + hx;
    const y0 = cy - hy,
      y1 = cy + hy;
    const z0 = cz - hz,
      z1 = cz + hz;
    return [
      x0, y1, z0, x0, y1, z1, x1, y1, z1, x0, y1, z0, x1, y1, z1, x1, y1, z0,
      x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z0, x1, y0, z1, x0, y0, z1,
      x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y0, z1, x1, y1, z1, x0, y1, z1,
      x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y0, z0, x0, y1, z0, x1, y1, z0,
      x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y0, z1, x1, y1, z0, x1, y1, z1,
      x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y0, z0, x0, y1, z1, x0, y1, z0,
    ];
  };

  if (modType === 'blender_cube') {
    boneName = 'Cube';
    name = 'Cube';
    category = 'primary';
    explodeVector = [0, 0.5, 0];
    positions = new Float32Array(makeBox(0, 0.8, 0, 0.8, 0.8, 0.8));
  } else if (modType === 'blender_plane') {
    boneName = 'Plane';
    name = 'Plane';
    category = 'primary';
    explodeVector = [0, 0.3, 0];
    positions = new Float32Array(makeBox(0, 0.02, 0, 1.2, 0.01, 1.2));
  } else if (modType === 'blender_circle') {
    boneName = 'Circle';
    name = 'Circle (N-Gon Disc)';
    category = 'primary';
    explodeVector = [0, 0.3, 0];
    const segs = 32;
    const r = 1.0;
    const y = 0.03;
    const discTris: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      discTris.push(
        0, y, 0,
        Math.cos(a1) * r, y, Math.sin(a1) * r,
        Math.cos(a0) * r, y, Math.sin(a0) * r
      );
    }
    positions = new Float32Array(discTris);
  } else if (modType === 'blender_cylinder' || modType === 'blender_cone') {
    const isCone = modType === 'blender_cone';
    boneName = isCone ? 'Cone' : 'Cylinder';
    name = boneName;
    category = 'primary';
    explodeVector = [0, 0.5, 0];
    const segs = 28;
    const r0 = 0.7;
    const r1 = isCone ? 0.02 : 0.7;
    const y0 = 0.02;
    const y1 = 1.45;
    const cylTris: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0b = Math.cos(a0) * r0,
        z0b = Math.sin(a0) * r0;
      const x1b = Math.cos(a1) * r0,
        z1b = Math.sin(a1) * r0;
      const x0t = Math.cos(a0) * r1,
        z0t = Math.sin(a0) * r1;
      const x1t = Math.cos(a1) * r1,
        z1t = Math.sin(a1) * r1;
      cylTris.push(x0b, y0, z0b, x1b, y0, z1b, x1t, y1, z1t, x0b, y0, z0b, x1t, y1, z1t, x0t, y1, z0t);
      cylTris.push(0, y1, 0, x1t, y1, z1t, x0t, y1, z0t);
      cylTris.push(0, y0, 0, x0b, y0, z0b, x1b, y0, z1b);
    }
    positions = new Float32Array(cylTris);
  } else if (modType === 'blender_torus') {
    boneName = 'Torus';
    name = 'Torus';
    category = 'primary';
    explodeVector = [0, 0.5, 0];
    const majorR = 0.75;
    const minorR = 0.24;
    const cy = 0.65;
    const majSegs = 28;
    const minSegs = 16;
    const torTris: number[] = [];
    for (let i = 0; i < majSegs; i++) {
      const u0 = (i / majSegs) * Math.PI * 2;
      const u1 = ((i + 1) / majSegs) * Math.PI * 2;
      for (let j = 0; j < minSegs; j++) {
        const v0 = (j / minSegs) * Math.PI * 2;
        const v1 = ((j + 1) / minSegs) * Math.PI * 2;
        const pt = (u: number, v: number): [number, number, number] => [
          (majorR + minorR * Math.cos(v)) * Math.cos(u),
          cy + minorR * Math.sin(v),
          (majorR + minorR * Math.cos(v)) * Math.sin(u),
        ];
        const p00 = pt(u0, v0);
        const p10 = pt(u1, v0);
        const p11 = pt(u1, v1);
        const p01 = pt(u0, v1);
        torTris.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
      }
    }
    positions = new Float32Array(torTris);
  } else if (
    modType === 'blender_uv_sphere' ||
    modType === 'blender_sphere' ||
    modType === 'blender_icosphere'
  ) {
    const isIco = modType === 'blender_icosphere';
    boneName = isIco ? 'Icosphere' : 'Sphere';
    name = boneName;
    category = 'primary';
    explodeVector = [0, 0.5, 0];
    const rings = isIco ? 8 : 16;
    const segs = isIco ? 12 : 24;
    const radius = 0.75;
    const cy = 0.78;
    const sphTris: number[] = [];
    for (let r = 0; r < rings; r++) {
      const phi0 = (r / rings) * Math.PI;
      const phi1 = ((r + 1) / rings) * Math.PI;
      for (let s = 0; s < segs; s++) {
        const th0 = (s / segs) * Math.PI * 2;
        const th1 = ((s + 1) / segs) * Math.PI * 2;
        const p00: [number, number, number] = [
          radius * Math.sin(phi0) * Math.cos(th0),
          cy + radius * Math.cos(phi0),
          radius * Math.sin(phi0) * Math.sin(th0),
        ];
        const p10: [number, number, number] = [
          radius * Math.sin(phi0) * Math.cos(th1),
          cy + radius * Math.cos(phi0),
          radius * Math.sin(phi0) * Math.sin(th1),
        ];
        const p11: [number, number, number] = [
          radius * Math.sin(phi1) * Math.cos(th1),
          cy + radius * Math.cos(phi1),
          radius * Math.sin(phi1) * Math.sin(th1),
        ];
        const p01: [number, number, number] = [
          radius * Math.sin(phi1) * Math.cos(th0),
          cy + radius * Math.cos(phi1),
          radius * Math.sin(phi1) * Math.sin(th0),
        ];
        sphTris.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
      }
    }
    positions = new Float32Array(sphTris);
  } else if (modType === 'blender_monkey') {
    boneName = 'Suzanne';
    name = 'Suzanne (Blender Monkey)';
    category = 'primary';
    explodeVector = [0, 0.65, 0];
    positions = new Float32Array([
      // Cranium + Brow + Muzzle + Left/Right Ears
      ...makeBox(0, 0.88, 0, 0.52, 0.44, 0.46),
      ...makeBox(0, 0.62, 0.36, 0.34, 0.22, 0.24),
      ...makeBox(0, 1.05, 0.38, 0.46, 0.1, 0.14),
      ...makeBox(0.68, 0.86, -0.05, 0.18, 0.24, 0.1),
      ...makeBox(-0.68, 0.86, -0.05, 0.18, 0.24, 0.1),
      ...makeBox(0.22, 0.92, 0.45, 0.12, 0.12, 0.06),
      ...makeBox(-0.22, 0.92, 0.45, 0.12, 0.12, 0.06),
    ]);
  } else if (modType === 'roof_led_bar') {
    boneName = 'extralight_roof';
    name = 'Roof Off-Road LED Lightbar';
    explodeVector = [0, 0.9, 0.3];
    positions = new Float32Array([
      ...makeBox(0, 1.48, 0.25, 0.58, 0.045, 0.11),
      ...makeBox(0.48, 1.41, 0.25, 0.04, 0.05, 0.06),
      ...makeBox(-0.48, 1.41, 0.25, 0.04, 0.05, 0.06),
    ]);
  } else if (modType === 'bullbar_police') {
    boneName = 'bumper_f_pushbar';
    name = 'Police Tactical Pushbar (Ram Bar)';
    category = 'secondary';
    explodeVector = [0, 0.15, 1.35];
    positions = new Float32Array([
      ...makeBox(0.32, 0.52, 2.38, 0.04, 0.32, 0.06),
      ...makeBox(-0.32, 0.52, 2.38, 0.04, 0.32, 0.06),
      ...makeBox(0, 0.68, 2.41, 0.46, 0.035, 0.04),
      ...makeBox(0, 0.44, 2.41, 0.46, 0.035, 0.04),
    ]);
  } else if (modType === 'front_splitter') {
    boneName = 'bumper_f_splitter';
    name = 'Carbon Front Aero Splitter';
    category = 'secondary';
    explodeVector = [0, -0.2, 1.35];
    positions = new Float32Array([
      ...makeBox(0, 0.18, 2.36, 0.96, 0.025, 0.22),
      ...makeBox(0.94, 0.26, 2.28, 0.02, 0.1, 0.18),
      ...makeBox(-0.94, 0.26, 2.28, 0.02, 0.1, 0.18),
    ]);
  } else if (modType === 'roof_scoop' || modType === 'hood_scoop') {
    boneName = modType === 'roof_scoop' ? 'roof_scoop_mod' : 'bonnet_scoop_mod';
    name = modType === 'roof_scoop' ? 'Roof Carbon Air Scoop' : 'Supercharger Bugcatcher Scoop';
    category = 'secondary';
    explodeVector = [0, 0.85, 0.65];
    const yBase = modType === 'roof_scoop' ? 1.44 : 0.88;
    const zBase = modType === 'roof_scoop' ? 0.15 : 1.28;
    positions = new Float32Array([
      ...makeBox(0, yBase, zBase, 0.3, 0.08, 0.34),
      ...makeBox(0, yBase + 0.06, zBase + 0.08, 0.24, 0.05, 0.2),
    ]);
  } else if (modType === 'twin_turbo_intercooler') {
    boneName = 'intercooler_twin';
    name = 'Exposed Twin-Turbo Intercooler';
    explodeVector = [0, 0.1, 1.3];
    positions = new Float32Array([
      ...makeBox(0, 0.34, 2.28, 0.56, 0.16, 0.09),
      ...makeBox(0.62, 0.34, 2.22, 0.08, 0.08, 0.15),
      ...makeBox(-0.62, 0.34, 2.22, 0.08, 0.08, 0.15),
    ]);
  } else if (modType === 'widebody_fenders') {
    boneName = 'misc_widebody_kit';
    name = 'Riveted GT3 Widebody Overfenders';
    category = 'primary';
    explodeVector = [0, 0.4, 0];
    positions = new Float32Array([
      ...makeBox(1.02, 0.48, 1.34, 0.11, 0.18, 0.48),
      ...makeBox(-1.02, 0.48, 1.34, 0.11, 0.18, 0.48),
      ...makeBox(1.04, 0.5, -1.34, 0.12, 0.2, 0.52),
      ...makeBox(-1.04, 0.5, -1.34, 0.12, 0.2, 0.52),
    ]);
  } else if (modType === 'rollcage_tube') {
    boneName = 'rollcage_chassis';
    name = 'FIA Tubular Telemetry Rollcage';
    explodeVector = [0, 0.95, -0.1];
    positions = new Float32Array([
      ...makeBox(0.55, 0.92, -0.1, 0.035, 0.28, 0.65),
      ...makeBox(-0.55, 0.92, -0.1, 0.035, 0.28, 0.65),
      ...makeBox(0, 1.16, -0.35, 0.56, 0.035, 0.04),
      ...makeBox(0, 1.16, 0.25, 0.56, 0.035, 0.04),
    ]);
  } else {
    boneName = 'spoiler_timeattack';
    name = 'Time-Attack Dual-Element GT Wing';
    explodeVector = [0, 1.05, -1.2];
    positions = new Float32Array([
      ...makeBox(0, 1.28, -2.06, 0.98, 0.03, 0.22),
      ...makeBox(0, 1.38, -2.12, 0.98, 0.025, 0.14),
      ...makeBox(0.52, 1.08, -2.02, 0.03, 0.24, 0.14),
      ...makeBox(-0.52, 1.08, -2.02, 0.03, 0.24, 0.14),
    ]);
  }

  const normals =
    modType === 'blender_sphere' ||
    modType === 'blender_uv_sphere' ||
    modType === 'blender_torus' ||
    modType === 'blender_cylinder' ||
    modType === 'blender_cone'
      ? computeSmoothVertexNormals(positions)
      : computeFlatVertexNormals(positions);
  const uvs = computeUvProjection(positions, normals, 'smart_livery');

  return {
    id: `${boneName}_${Date.now().toString().slice(-4)}`,
    name,
    boneName,
    category,
    positions,
    normals,
    uvs,
    explodeVector,
  };
}

