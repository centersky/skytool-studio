export type Vec3 = [number, number, number];

/**
 * Row-vector 3x4 affine matrix matching GTA V / RAGE `Mat34V` / SharpDX `Matrix` memory layout:
 *   r = [m00, m01, m02,  m10, m11, m12,  m20, m21, m22]
 *   t = [m30, m31, m32] (translation at byte offsets +48, +52, +56)
 * Row-vector multiplication: v_out = v * r + t.
 */
export interface AffineMat34 {
  r: [number, number, number, number, number, number, number, number, number];
  t: Vec3;
}

export const IDENTITY_AFFINE: AffineMat34 = {
  r: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  t: [0, 0, 0],
};

export function readAffineMat34(view: DataView, byteOffset: number): AffineMat34 | null {
  if (byteOffset < 0 || byteOffset + 60 > view.byteLength) return null;
  // Read ONLY the 3x3 linear part and row-4 translation; ignore RAGE SIMD W padding lanes (+12,+28,+44,+60).
  const r: AffineMat34['r'] = [
    view.getFloat32(byteOffset + 0, true),
    view.getFloat32(byteOffset + 4, true),
    view.getFloat32(byteOffset + 8, true),
    view.getFloat32(byteOffset + 16, true),
    view.getFloat32(byteOffset + 20, true),
    view.getFloat32(byteOffset + 24, true),
    view.getFloat32(byteOffset + 32, true),
    view.getFloat32(byteOffset + 36, true),
    view.getFloat32(byteOffset + 40, true),
  ];
  const t: Vec3 = [
    view.getFloat32(byteOffset + 48, true),
    view.getFloat32(byteOffset + 52, true),
    view.getFloat32(byteOffset + 56, true),
  ];
  for (const val of r) if (!Number.isFinite(val)) return null;
  for (const val of t) if (!Number.isFinite(val)) return null;
  return { r, t };
}

export function transformVector(v: Vec3, m: AffineMat34): Vec3 {
  const [x, y, z] = v;
  const r = m.r;
  return [
    x * r[0] + y * r[3] + z * r[6],
    x * r[1] + y * r[4] + z * r[7],
    x * r[2] + y * r[5] + z * r[8],
  ];
}

export function transformPoint(v: Vec3, m: AffineMat34): Vec3 {
  const [rx, ry, rz] = transformVector(v, m);
  return [rx + m.t[0], ry + m.t[1], rz + m.t[2]];
}

export function multiplyAffineMat34(a: AffineMat34, b: AffineMat34): AffineMat34 {
  const ar = a.r;
  const br = b.r;
  const r: AffineMat34['r'] = [
    ar[0] * br[0] + ar[1] * br[3] + ar[2] * br[6],
    ar[0] * br[1] + ar[1] * br[4] + ar[2] * br[7],
    ar[0] * br[2] + ar[1] * br[5] + ar[2] * br[8],
    ar[3] * br[0] + ar[4] * br[3] + ar[5] * br[6],
    ar[3] * br[1] + ar[4] * br[4] + ar[5] * br[7],
    ar[3] * br[2] + ar[4] * br[5] + ar[5] * br[8],
    ar[6] * br[0] + ar[7] * br[3] + ar[8] * br[6],
    ar[6] * br[1] + ar[7] * br[4] + ar[8] * br[7],
    ar[6] * br[2] + ar[7] * br[5] + ar[8] * br[8],
  ];
  const t = transformPoint(a.t, b);
  return { r, t };
}

export function invertAffineMat34(m: AffineMat34): AffineMat34 | null {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = m.r;
  const c00 = m11 * m22 - m12 * m21;
  const c01 = m12 * m20 - m10 * m22;
  const c02 = m10 * m21 - m11 * m20;
  const det = m00 * c00 + m01 * c01 + m02 * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-7) return null;
  const invDet = 1 / det;
  const r: AffineMat34['r'] = [
    c00 * invDet,
    (m02 * m21 - m01 * m22) * invDet,
    (m01 * m12 - m02 * m11) * invDet,
    c01 * invDet,
    (m00 * m22 - m02 * m20) * invDet,
    (m02 * m10 - m00 * m12) * invDet,
    c02 * invDet,
    (m01 * m20 - m00 * m21) * invDet,
    (m00 * m11 - m01 * m10) * invDet,
  ];
  const [tx, ty, tz] = m.t;
  const t: Vec3 = [
    -(tx * r[0] + ty * r[3] + tz * r[6]),
    -(tx * r[1] + ty * r[4] + tz * r[7]),
    -(tx * r[2] + ty * r[5] + tz * r[8]),
  ];
  for (const val of r) if (!Number.isFinite(val)) return null;
  for (const val of t) if (!Number.isFinite(val)) return null;
  return { r, t };
}

export interface SkeletonBoneSummary {
  index: number;
  pos: number;
  parentIndex: number;
}

/**
 * Determine whether `crSkeletonData.Transformations` (+0x30) in this YFT stores
 * parent-local matrices (GTA V / RAGE `m_DefaultTransforms` standard) or world/object-space
 * matrices, by comparing existing child bones whose parent has a non-zero world translation.
 * Defaults to `'local'` (standard GTA V RAGE behavior).
 */
export function detectTransformationsSpace(
  bones: SkeletonBoneSummary[],
  view: DataView,
  transOffset: number,
  invTransOffset: number
): 'local' | 'world' {
  if (transOffset < 0 || invTransOffset < 0) return 'local';
  let localVotes = 0;
  let worldVotes = 0;
  for (const bone of bones) {
    if (bone.parentIndex < 0 || bone.parentIndex >= bones.length) continue;
    const pInv = readAffineMat34(view, invTransOffset + bone.parentIndex * 64);
    const bInv = readAffineMat34(view, invTransOffset + bone.index * 64);
    const trans = readAffineMat34(view, transOffset + bone.index * 64);
    if (!pInv || !bInv || !trans) continue;
    const pWorld = invertAffineMat34(pInv);
    const bWorld = invertAffineMat34(bInv);
    if (!pWorld || !bWorld) continue;
    const parentDist = Math.hypot(pWorld.t[0], pWorld.t[1], pWorld.t[2]);
    if (parentDist < 0.01) continue;

    const lx = view.getFloat32(bone.pos + 0x10, true);
    const ly = view.getFloat32(bone.pos + 0x14, true);
    const lz = view.getFloat32(bone.pos + 0x18, true);
    if (!Number.isFinite(lx) || !Number.isFinite(ly) || !Number.isFinite(lz)) continue;

    const errLocal = Math.hypot(trans.t[0] - lx, trans.t[1] - ly, trans.t[2] - lz);
    const errWorld = Math.hypot(trans.t[0] - bWorld.t[0], trans.t[1] - bWorld.t[1], trans.t[2] - bWorld.t[2]);
    if (errLocal + 1e-3 < errWorld) localVotes++;
    else if (errWorld + 1e-3 < errLocal) worldVotes++;
  }
  return worldVotes > localVotes ? 'world' : 'local';
}

export interface SirenBonePatch {
  /** New `crBoneData.Translation` (+0x10), ALWAYS parent-local. */
  crBoneTranslation: Vec3;
  /** New `Transformations[bone]` row-4 translation (+48..+56), matching the file's local/world convention. */
  transformationsTranslation: Vec3;
  /** New `TransformationsInverted[bone]` row-4 translation (+48..+56), ALWAYS `-C_world * inv3x3`. */
  invTransformationsTranslation: Vec3;
}

/**
 * Compute exact updated skeleton translation entries when moving a siren bone's pivot
 * to `centroidWorld` while preserving the bone's 3x3 orientation/scale and parent hierarchy.
 */
export function computeSirenBonePatch(params: {
  parentWorldBind: AffineMat34;
  parentInvWorldBind: AffineMat34;
  boneInvWorldBind: AffineMat34;
  centroidWorld: Vec3;
  transformationsSpace: 'local' | 'world';
}): SirenBonePatch {
  const { parentWorldBind, parentInvWorldBind, boneInvWorldBind, centroidWorld, transformationsSpace } = params;
  const delta: Vec3 = [
    centroidWorld[0] - parentWorldBind.t[0],
    centroidWorld[1] - parentWorldBind.t[1],
    centroidWorld[2] - parentWorldBind.t[2],
  ];
  const crBoneTranslation = transformVector(delta, parentInvWorldBind);
  const negInv = transformVector(centroidWorld, boneInvWorldBind);
  const invTransformationsTranslation: Vec3 = [-negInv[0], -negInv[1], -negInv[2]];
  return {
    crBoneTranslation,
    transformationsTranslation: transformationsSpace === 'world' ? [...centroidWorld] : [...crBoneTranslation],
    invTransformationsTranslation,
  };
}

/**
 * Compute the exact world-space position of a vertex before conversion:
 * - Skinned (`isSkinned === true`, FVF has BlendIndices): already in vehicle model/world space.
 * - Rigid (`isSkinned === false`, unskinned DrawableModel attached via BoneIndex): bone-local, transformed by `boneWorldBind`.
 */
export function vertexToWorldSpace(v: Vec3, isSkinned: boolean, boneWorldBind: AffineMat34): Vec3 {
  return isSkinned ? [v[0], v[1], v[2]] : transformPoint(v, boneWorldBind);
}

/**
 * Compute the exact patched vertex coordinate for GTA V Non-ELS scale-hide (`scaleFactor > 1`):
 * - Skinned (`isSkinned === true`, model-space): shrink toward `centroidWorld` -> `C + (v - C) / S`.
 *   GTA V renders `v' * InvBind * CurrentWorld = C + (v' - C) * scale`, returning `v` when `scale = S`
 *   and a tiny dot at `C` when `scale = 1`.
 * - Rigid (`isSkinned === false`, bone-local): re-center around bone origin `(0,0,0)` and shrink -> `(v - c_local) / S`.
 *   GTA V renders `v' * CurrentWorld = (v' * scale) * R_b + C_world`, returning `v * R_b + T_orig` when `scale = S`
 *   and a tiny dot at `C_world` when `scale = 1`.
 */
export function computeScaledVertexPosition(params: {
  vertex: Vec3;
  isSkinned: boolean;
  centroidWorld: Vec3;
  boneWorldBind: AffineMat34;
  boneInvWorldBind: AffineMat34;
  scaleFactor: number;
}): Vec3 {
  const { vertex, isSkinned, centroidWorld, boneWorldBind, boneInvWorldBind, scaleFactor } = params;
  const invScale = 1 / scaleFactor;
  if (isSkinned) {
    return [
      centroidWorld[0] + (vertex[0] - centroidWorld[0]) * invScale,
      centroidWorld[1] + (vertex[1] - centroidWorld[1]) * invScale,
      centroidWorld[2] + (vertex[2] - centroidWorld[2]) * invScale,
    ];
  }
  const cLocal = transformVector(
    [
      centroidWorld[0] - boneWorldBind.t[0],
      centroidWorld[1] - boneWorldBind.t[1],
      centroidWorld[2] - boneWorldBind.t[2],
    ],
    boneInvWorldBind
  );
  return [
    (vertex[0] - cLocal[0]) * invScale,
    (vertex[1] - cLocal[1]) * invScale,
    (vertex[2] - cLocal[2]) * invScale,
  ];
}

/**
 * Exact GTA V / RAGE vertex shader simulation for a siren bone at runtime (`sirenScale = 1` when OFF,
 * `sirenScale = scaleFactor` when ON). Used by unit tests and validation checks to prove zero drift.
 */
export function simulateRageSirenVertex(params: {
  patchedVertex: Vec3;
  isSkinned: boolean;
  parentWorld: AffineMat34;
  boneLocalRotation: AffineMat34['r'];
  boneLocalTranslation: Vec3;
  patchedInvWorldBind: AffineMat34;
  sirenScale: number;
}): Vec3 {
  const { patchedVertex, isSkinned, parentWorld, boneLocalRotation, boneLocalTranslation, patchedInvWorldBind, sirenScale } = params;
  const scaledLocal: AffineMat34 = {
    r: [
      boneLocalRotation[0] * sirenScale, boneLocalRotation[1] * sirenScale, boneLocalRotation[2] * sirenScale,
      boneLocalRotation[3] * sirenScale, boneLocalRotation[4] * sirenScale, boneLocalRotation[5] * sirenScale,
      boneLocalRotation[6] * sirenScale, boneLocalRotation[7] * sirenScale, boneLocalRotation[8] * sirenScale,
    ],
    t: boneLocalTranslation,
  };
  const currentWorld = multiplyAffineMat34(scaledLocal, parentWorld);
  if (isSkinned) {
    const skinMatrix = multiplyAffineMat34(patchedInvWorldBind, currentWorld);
    return transformPoint(patchedVertex, skinMatrix);
  }
  return transformPoint(patchedVertex, currentWorld);
}
