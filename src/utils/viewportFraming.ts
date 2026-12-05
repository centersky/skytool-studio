export type Vec3Tuple = [number, number, number];
export type TransformSpaceMode = 'world' | 'local';
export type TransformAxisConstraint = 'all' | 'x' | 'y' | 'z';

export function computePartOffsetForWorldTarget(
  targetWorldPos: Vec3Tuple,
  partBasePos: Vec3Tuple
): Vec3Tuple {
  return [
    Number((targetWorldPos[0] - partBasePos[0]).toFixed(3)),
    Number((targetWorldPos[1] - partBasePos[1]).toFixed(3)),
    Number((targetWorldPos[2] - partBasePos[2]).toFixed(3)),
  ];
}

export function computeWorldCenterFromOffset(
  partBasePos: Vec3Tuple,
  positionOffset: Vec3Tuple
): Vec3Tuple {
  return [
    Number((partBasePos[0] + positionOffset[0]).toFixed(3)),
    Number((partBasePos[1] + positionOffset[1]).toFixed(3)),
    Number((partBasePos[2] + positionOffset[2]).toFixed(3)),
  ];
}

export function toggleAxisConstraint(
  current: TransformAxisConstraint,
  axis: 'x' | 'y' | 'z'
): TransformAxisConstraint {
  return current === axis ? 'all' : axis;
}

export interface MarqueePartCandidate {
  partId: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  depth: number;
}

/**
 * Computes camera position and OrbitControls target to frame an axis-aligned 3D bounding box
 * while preserving the user's current viewing direction.
 */
export function computeFramingTarget(
  boxMin: Vec3Tuple,
  boxMax: Vec3Tuple,
  cameraPos: Vec3Tuple,
  targetPos: Vec3Tuple,
  fovDeg = 42,
  minDistance = 1.4,
  maxDistance = 18
): { target: Vec3Tuple; cameraPos: Vec3Tuple } {
  const cx = (boxMin[0] + boxMax[0]) * 0.5;
  const cy = (boxMin[1] + boxMax[1]) * 0.5;
  const cz = (boxMin[2] + boxMax[2]) * 0.5;

  const sx = Math.max(0, boxMax[0] - boxMin[0]);
  const sy = Math.max(0, boxMax[1] - boxMin[1]);
  const sz = Math.max(0, boxMax[2] - boxMin[2]);
  const radius = Math.max(0.35, Math.hypot(sx, sy, sz) * 0.5);

  let dx = cameraPos[0] - targetPos[0];
  let dy = cameraPos[1] - targetPos[1];
  let dz = cameraPos[2] - targetPos[2];
  let dirLen = Math.hypot(dx, dy, dz);
  if (dirLen < 1e-5) {
    dx = 0.7;
    dy = 0.35;
    dz = 0.7;
    dirLen = Math.hypot(dx, dy, dz);
  }
  dx /= dirLen;
  dy /= dirLen;
  dz /= dirLen;

  const halfFovRad = (Math.max(10, Math.min(120, fovDeg)) * Math.PI) / 360;
  const rawDist = (radius / Math.sin(halfFovRad)) * 1.35;
  const dist = Math.max(minDistance, Math.min(maxDistance, rawDist));

  return {
    target: [cx, cy, cz],
    cameraPos: [cx + dx * dist, cy + dy * dist, cz + dz * dist],
  };
}

export function boxesOverlap2D(
  aMinX: number,
  aMinY: number,
  aMaxX: number,
  aMaxY: number,
  bMinX: number,
  bMinY: number,
  bMaxX: number,
  bMaxY: number
): boolean {
  return aMinX <= bMaxX && aMaxX >= bMinX && aMinY <= bMaxY && aMaxY >= bMinY;
}

/**
 * Picks the closest visible part whose projected screen bounding box overlaps the marquee selection rectangle.
 */
export function pickClosestMarqueeCandidate(
  candidates: MarqueePartCandidate[],
  rectMinX: number,
  rectMinY: number,
  rectMaxX: number,
  rectMaxY: number
): string | null {
  let bestId: string | null = null;
  let bestDepth = Infinity;
  for (const c of candidates) {
    if (!boxesOverlap2D(c.minX, c.minY, c.maxX, c.maxY, rectMinX, rectMinY, rectMaxX, rectMaxY)) {
      continue;
    }
    if (c.depth < bestDepth) {
      bestDepth = c.depth;
      bestId = c.partId;
    }
  }
  return bestId;
}
