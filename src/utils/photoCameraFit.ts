export type PhotoPoint3 = [number, number, number];
export type PhotoPoint2 = [number, number];

export interface PhotoLandmarkMatch {
  world: PhotoPoint3;
  photo: PhotoPoint2;
}

export interface PhotoCamera {
  eye: PhotoPoint3;
  right: PhotoPoint3;
  up: PhotoPoint3;
  forward: PhotoPoint3;
  /** Focal length in image widths. */
  focal: number;
  cx: number;
  cy: number;
  aspect: number;
  /** Median landmark reprojection distance in image widths. */
  medianError: number;
  inliers: number;
}

type FitParameters = [
  yaw: number, pitch: number, roll: number, logDistance: number, offsetX: number,
  offsetY: number, logFocal: number, cx: number, cy: number,
];

const dot = (a: PhotoPoint3, b: PhotoPoint3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: PhotoPoint3, b: PhotoPoint3): PhotoPoint3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: PhotoPoint3, b: PhotoPoint3): PhotoPoint3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const length = (v: PhotoPoint3) => Math.hypot(v[0], v[1], v[2]);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * p)];

const STARTS = {
  pitch: [0.10, 0.43],
  focal: [0.65, 1.15, 2.15],
};
const NOISE = 0.015;
const INLIER = 0.031;
const PARAMETER_COUNT = 9;
const LIMITS: [number, number][] = [
  [-Infinity, Infinity], [-0.44, 1.24], [-0.8, 0.8], [Math.log(0.5), Math.log(40)],
  [-5, 5], [-5, 5], [Math.log(0.34), Math.log(7)], [-0.1, 1.1], [-0.2, 1.2],
];

function cameraFromParameters(p: FitParameters, aspect: number): PhotoCamera {
  const [yaw, pitch, roll, logDistance, offsetX, offsetY, logFocal, cx, cy] = p;
  const sy = Math.sin(yaw), cyaw = Math.cos(yaw);
  const sp = Math.sin(pitch), cp = Math.cos(pitch);
  const sr = Math.sin(roll), cr = Math.cos(roll);
  const back: PhotoPoint3 = [sy * cp, sp, cyaw * cp];
  const uprightRight: PhotoPoint3 = [cyaw, 0, -sy];
  const uprightUp = cross(back, uprightRight);
  const right: PhotoPoint3 = [
    uprightRight[0] * cr + uprightUp[0] * sr, uprightUp[1] * sr,
    uprightRight[2] * cr + uprightUp[2] * sr,
  ];
  const up: PhotoPoint3 = [
    uprightUp[0] * cr - uprightRight[0] * sr, uprightUp[1] * cr,
    uprightUp[2] * cr - uprightRight[2] * sr,
  ];
  const distance = Math.exp(logDistance);
  const eye: PhotoPoint3 = [
    back[0] * distance + offsetX * right[0] + offsetY * up[0],
    back[1] * distance + offsetX * right[1] + offsetY * up[1],
    back[2] * distance + offsetX * right[2] + offsetY * up[2],
  ];
  return {
    eye, right, up, forward: [-back[0], -back[1], -back[2]], focal: Math.exp(logFocal),
    cx, cy, aspect, medianError: Infinity, inliers: 0,
  };
}

export function projectPhotoPoint(camera: PhotoCamera, xyz: PhotoPoint3): { x: number; y: number; depth: number } | null {
  const delta = sub(xyz, camera.eye);
  const depth = dot(delta, camera.forward);
  if (!Number.isFinite(depth) || depth <= 1e-8) return null;
  const x = camera.cx + camera.focal * dot(delta, camera.right) / depth;
  const y = camera.cy - camera.focal * camera.aspect * dot(delta, camera.up) / depth;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y, depth } : null;
}

function hasGeometrySpread(matches: PhotoLandmarkMatch[], aspect: number): boolean {
  if (matches.length < 6) return false;
  const photoX = matches.map(({ photo }) => photo[0]);
  const photoY = matches.map(({ photo }) => photo[1]);
  if (Math.max(...photoX) - Math.min(...photoX) < 0.12 ||
      (Math.max(...photoY) - Math.min(...photoY)) / aspect < 0.065) return false;
  const points = matches.map(({ world }) => sub(world, matches[0].world));
  const axis = points.reduce((a, b) => length(a) > length(b) ? a : b);
  const perpendicular = points.map((point) => cross(axis, point))
    .reduce((a, b) => length(a) > length(b) ? a : b);
  const area = length(perpendicular);
  return area > 0.06 && points.some((point) => Math.abs(dot(point, perpendicular)) / area > 0.014);
}

function residuals(p: FitParameters, matches: PhotoLandmarkMatch[], aspect: number): number[] {
  const camera = cameraFromParameters(p, aspect);
  const result: number[] = [];
  for (const { world, photo } of matches) {
    const projected = projectPhotoPoint(camera, world);
    result.push(projected ? projected.x - photo[0] : 4, projected ? (projected.y - photo[1]) / aspect : 4);
  }
  // With cropped views, the focal point can move away from center. A soft prior
  // constrains the near-equivalent changes in focal point and camera translation.
  result.push((p[7] - 0.5) * 0.055, (p[8] - 0.5) * 0.055 / aspect);
  return result;
}

function cost(errors: number[], landmarkCount: number): number {
  let score = 0;
  for (let point = 0; point < landmarkCount; point++) {
    const distance = Math.hypot(errors[point * 2], errors[point * 2 + 1]);
    score += distance <= NOISE ? distance ** 2 : NOISE * (2 * distance - NOISE);
  }
  return score + errors[landmarkCount * 2] ** 2 + errors[landmarkCount * 2 + 1] ** 2;
}

function solveStep(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    }
    if (Math.abs(matrix[pivot][column]) < 1e-12) return null;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    [rhs[column], rhs[pivot]] = [rhs[pivot], rhs[column]];
    for (let row = column + 1; row < n; row++) {
      const multiple = matrix[row][column] / matrix[column][column];
      for (let i = column + 1; i < n; i++) matrix[row][i] -= multiple * matrix[column][i];
      rhs[row] -= multiple * rhs[column];
    }
  }
  const solution = Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let value = rhs[row];
    for (let col = row + 1; col < n; col++) value -= matrix[row][col] * solution[col];
    solution[row] = value / matrix[row][row];
  }
  return solution;
}

function refine(initial: FitParameters, matches: PhotoLandmarkMatch[], aspect: number, iterations: number): FitParameters {
  let p = initial;
  let errors = residuals(p, matches, aspect);
  let score = cost(errors, matches.length);
  let damping = 0.007;
  for (let iteration = 0; iteration < iterations; iteration++) {
    const jacobian = p.map((_, column) => {
      const step = 0.00006;
      const displaced = [...p] as FitParameters;
      displaced[column] += step;
      return residuals(displaced, matches, aspect).map((value, row) => (value - errors[row]) / step);
    });
    const weights = errors.map((_, row) => {
      const pair = row & ~1;
      return row >= matches.length * 2 ? 1
        : Math.min(1, NOISE / Math.max(1e-9, Math.hypot(errors[pair], errors[pair + 1])));
    });
    const matrix = jacobian.map((column, i) => jacobian.map((other, j) => {
      const entry = column.reduce((acc, value, row) => acc + value * other[row] * weights[row], 0);
      return entry + (i === j ? damping * (entry + 1e-5) : 0);
    }));
    const rhs = jacobian.map((column) => -column.reduce((acc, value, row) => acc + value * errors[row] * weights[row], 0));
    const delta = solveStep(matrix, rhs);
    if (!delta) break;
    const next = p.map((value, i) => clamp(value + delta[i], LIMITS[i][0], LIMITS[i][1])) as FitParameters;
    const nextErrors = residuals(next, matches, aspect);
    const nextScore = cost(nextErrors, matches.length);
    if (nextScore < score) {
      p = next;
      errors = nextErrors;
      if (score - nextScore < 1e-10) break;
      score = nextScore;
      damping = Math.max(0.000001, damping * 0.32);
    } else {
      damping *= 5;
      if (damping > 1e5) break;
    }
  }
  return p;
}

function initialPose(yaw: number, pitch: number, focal: number, matches: PhotoLandmarkMatch[], aspect: number): FitParameters {
  const seed = cameraFromParameters([yaw, pitch, 0, 0, 0, 0, Math.log(focal), 0.5, 0.5], aspect);
  const pointsX = matches.map(({ world }) => dot(world, seed.right));
  const pointsY = matches.map(({ world }) => dot(world, seed.up));
  const photoX = matches.map(({ photo }) => photo[0]);
  const photoY = matches.map(({ photo }) => photo[1] / aspect);
  const spread = (values: number[]) => percentile(values, 0.9) - percentile(values, 0.1);
  const distance = clamp(focal * Math.hypot(spread(pointsX), spread(pointsY)) /
    Math.max(0.15, Math.hypot(spread(photoX), spread(photoY))), 0.9, 28);
  const offsetX = percentile(pointsX, 0.5) - (percentile(photoX, 0.5) - 0.5) * distance / focal;
  const offsetY = percentile(pointsY, 0.5) + (percentile(photoY, 0.5) - 0.5 / aspect) * distance / focal;
  return [yaw, pitch, 0, Math.log(distance), clamp(offsetX, -5, 5), clamp(offsetY, -5, 5), Math.log(focal), 0.5, 0.5];
}

function errorsFor(p: FitParameters, matches: PhotoLandmarkMatch[], aspect: number): number[] {
  const residual = residuals(p, matches, aspect);
  return matches.map((_, i) => Math.hypot(residual[i * 2], residual[i * 2 + 1]));
}

function fitCandidates(matches: PhotoLandmarkMatch[], aspect: number, yaws: number[]): FitParameters[] {
  const seeds: { p: FitParameters; score: number }[] = [];
  for (const yaw of yaws) for (const pitch of STARTS.pitch) for (const focal of STARTS.focal) {
    const p = refine(initialPose(yaw, pitch, focal, matches, aspect), matches, aspect, 19);
    seeds.push({ p, score: cost(residuals(p, matches, aspect), matches.length) });
  }
  return seeds.sort((a, b) => a.score - b.score).slice(0, 4)
    .map(({ p }) => refine(p, matches, aspect, 28));
}

/** Robust bounded perspective fit for sparse photo/model landmark pairs. */
export function fitPhotoCamera(matches: PhotoLandmarkMatch[], aspect: number, approximateAngle?: number): PhotoCamera | null {
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 6 || matches.length > 64) return null;
  const seenWorld = new Set<string>();
  const seenPhoto = new Set<string>();
  const valid = matches.filter(({ world, photo }) => {
    if (world.length !== 3 || photo.length !== 2 || !world.every(Number.isFinite) ||
        !photo.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) return false;
    const worldKey = world.join(',');
    const photoKey = photo.join(',');
    if (seenWorld.has(worldKey) || seenPhoto.has(photoKey)) return false;
    seenWorld.add(worldKey);
    seenPhoto.add(photoKey);
    return true;
  });
  if (valid.length < 6) return null;

  const axes: [number[], number[], number[]] = [[], [], []];
  for (const { world } of valid) for (const [i, value] of world.entries()) axes[i].push(value);
  const center = axes.map((axis) => (Math.min(...axis) + Math.max(...axis)) / 2) as PhotoPoint3;
  const scale = Math.max(...axes.map((axis) => Math.max(...axis) - Math.min(...axis)));
  if (!Number.isFinite(scale) || scale < 1e-6) return null;
  const normalized = valid.map(({ world, photo }) => ({ world: sub(world, center).map((v) => v / scale) as PhotoPoint3, photo }));
  if (!hasGeometrySpread(normalized, aspect)) return null;

  const evaluate = (candidates: FitParameters[]): PhotoCamera | null => {
    let best: PhotoCamera | null = null;
    for (let p of candidates) {
      let allErrors = errorsFor(p, normalized, aspect);
      let inliers = normalized.filter((_, i) => allErrors[i] <= INLIER);
      const required = Math.max(6, Math.ceil(normalized.length * 0.65));
      if (inliers.length < required || !hasGeometrySpread(inliers, aspect)) continue;
      if (inliers.length < normalized.length) {
        p = refine(p, inliers, aspect, 30);
        allErrors = errorsFor(p, normalized, aspect);
        inliers = normalized.filter((_, i) => allErrors[i] <= INLIER);
        if (inliers.length < required || !hasGeometrySpread(inliers, aspect)) continue;
      }
      const medianError = percentile(allErrors, 0.5);
      if (medianError > 0.019) continue;
      if (best && (best.inliers > inliers.length || (best.inliers === inliers.length && best.medianError <= medianError))) continue;
      const camera = cameraFromParameters(p, aspect);
      best = { ...camera, eye: camera.eye.map((value, i) => value * scale + center[i]) as PhotoPoint3, medianError, inliers: inliers.length };
    }
    return best;
  };
  if (typeof approximateAngle === 'number' && Number.isFinite(approximateAngle)) {
    const fromHint = evaluate(fitCandidates(normalized, aspect,
      [approximateAngle, approximateAngle - 0.48, approximateAngle + 0.48]));
    if (fromHint) return fromHint;
  }
  return evaluate(fitCandidates(normalized, aspect, Array.from({ length: 8 }, (_, index) => index * Math.PI / 4)));
}
