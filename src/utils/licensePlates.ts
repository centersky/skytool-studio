import type { ExtractedRsc7MeshPart, Rsc7ParseResult } from './rsc7BinaryParser.ts';

export type PlateVector = [number, number, number];
export type PlateSide = 'front' | 'rear';
export const PLATE_SIDES: PlateSide[] = ['front', 'rear'];
export const SK_PLATE_SIZE = { width: .55824, height: .13586 };
export interface PlateMount {
  side: PlateSide;
  center: PlateVector;
  normal: PlateVector;
  width: number;
  height: number;
  bone: string;
  source: 'original' | 'surface' | 'manual';
}
export interface PlateInspection {
  mounts: PlateMount[];
  sourceSpace: { scale: number; offset: PlateVector };
  bones: string[];
  alreadyInstalled: boolean;
}

function bounds(positions: Iterable<PlateVector>) {
  const min: PlateVector = [Infinity, Infinity, Infinity];
  const max: PlateVector = [-Infinity, -Infinity, -Infinity];
  for (const point of positions) {
    for (const axis of [0, 1, 2] as const) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max, center: min.map((v, i) => (v + max[i]) / 2) as PlateVector };
}

function* points(meshes: ExtractedRsc7MeshPart[]): Iterable<PlateVector> {
  for (const { positions } of meshes)
    for (let i = 0; i < positions.length; i += 3)
      yield [positions[i], positions[i + 1], positions[i + 2]];
}

const plateName = /(?:^|[_ .-])(?:spz|ecv|numberplate|regplate|license_?plates?|registration|plates?)(?:$|[_ .0-9-])|^(?:carplate|stealthplate)$/i;
const motionBone = /^(bumper|boot|trunk|tailgate|bonnet|hood|door|spz|plate|licenseplate|numberplate)(?:_|$)/i;
const hiddenSurface = /(?:wheel|tyre|tire|siren|emissive|antenna|steering|interior|dashboard|seat|col_|exhaust)/i;

export function plateBone(bone: string, names: string[]): string {
  return (motionBone.test(bone) && names.find(n => n.toLowerCase() === bone.toLowerCase()))
    || names.find(n => /^chassis$/i.test(n)) || names[0] || '';
}

function plateGeometryCandidates(mesh: ExtractedRsc7MeshPart, atlas?: ReturnType<typeof bounds>) {
  const { indices, positions, vertexCount } = mesh;
  const uvs = mesh.uvs;
  const parent = Int32Array.from({ length: vertexCount }, (_, i) => i);
  const included = new Set<number>();
  const welded = new Map<string, number>();
  const root = (start: number) => {
    let node = start;
    while (parent[node] !== node) { parent[node] = parent[parent[node]]; node = parent[node]; }
    return node;
  };
  const joinAtPosition = (index: number) => {
    if (included.has(index)) return;
    included.add(index);
    const position = index * 3;
    const key = [positions[position], positions[position + 1], positions[position + 2]]
      .map(value => Math.round(value * 5000)).join(',');
    const match = welded.get(key);
    if (match === undefined) welded.set(key, index);
    else parent[root(index)] = root(match);
  };
  for (let i = 0; i < indices.length; i += 3) {
    if (atlas) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const vertices = [a, b, c];
      if (vertices.some(index => Math.abs(positions[index * 3] - atlas.center[0]) > .44)) continue;
      const z = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
      if (Math.min(z - atlas.min[2], atlas.max[2] - z) > .43) continue;
      const ax = positions[a * 3], ay = positions[a * 3 + 1], bx = positions[b * 3], by = positions[b * 3 + 1];
      const cx = positions[c * 3], cy = positions[c * 3 + 1];
      const xyArea = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
      const uvArea = Math.abs((uvs[b * 2] - uvs[a * 2]) * (uvs[c * 2 + 1] - uvs[a * 2 + 1])
        - (uvs[b * 2 + 1] - uvs[a * 2 + 1]) * (uvs[c * 2] - uvs[a * 2]));
      if (!(xyArea > .00001 && uvArea / xyArea > 2.5)) continue;
    }
    const a = root(indices[i]), b = root(indices[i + 1]), c = root(indices[i + 2]);
    parent[b] = a;
    parent[c] = a;
    joinAtPosition(indices[i]);
    joinAtPosition(indices[i + 1]);
    joinAtPosition(indices[i + 2]);
  }
  const groups = new Map<number, Set<number>>();
  for (const index of included) {
    const key = root(index);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key)!.add(index);
  }
  const componentBounds = Array.from(groups.values(), vertices => bounds(Array.from(vertices, index => [
    positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2],
  ])));
  return componentBounds.filter(a => a.max[0] - a.min[0] >= .18 && a.max[1] - a.min[1] >= .05);
}

function searchSurface(meshes: ExtractedRsc7MeshPart[], side: PlateSide, body: ReturnType<typeof bounds>, bones: string[]) {
  const sign = side === 'front' ? 1 : -1;
  const end = sign === 1 ? body.max[2] : -body.min[2];
  const height = body.max[1] - body.min[1];
  const floor = body.min[1];
  const searchMin = floor + Math.max(.12, height * .12);
  const searchMax = floor + Math.min(height * .77, 1.65);
  const spacing = .032;
  const rows = Math.max(0, Math.ceil((searchMax - searchMin) / spacing));
  const x = [-.257, -.17, -.08, 0, .08, .17, .257].map(dx => body.center[0] + dx);
  const grid = Array.from({ length: rows }, () => x.map(() => ({ z: -Infinity, bone: '', named: false })));
  for (const mesh of meshes) {
    const { indices, positions, boneName } = mesh;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const az = positions[a + 2] * sign, bz = positions[b + 2] * sign, cz = positions[c + 2] * sign;
      if (Math.max(az, bz, cz) < end - .62) continue;
      const ax = positions[a], ay = positions[a + 1];
      const bx = positions[b], by = positions[b + 1], cx = positions[c], cy = positions[c + 1];
      if (Math.max(ax, bx, cx) < x[0] || Math.min(ax, bx, cx) > x[6]) continue;
      const determinant = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (!(Math.abs(determinant) > .0000001)) continue;
      const first = Math.max(0, Math.ceil((Math.min(ay, by, cy) - searchMin) / spacing));
      const last = Math.min(rows - 1, Math.floor((Math.max(ay, by, cy) - searchMin) / spacing));
      for (let r = first; r <= last; r++) {
        const y = searchMin + r * spacing;
        for (let s = 0; s < x.length; s++) {
          const u = ((by - cy) * (x[s] - cx) + (cx - bx) * (y - cy)) / determinant;
          const v = ((cy - ay) * (x[s] - cx) + (ax - cx) * (y - cy)) / determinant;
          if (u < -.0001 || v < -.0001 || u + v > 1.0001) continue;
          const z = az * u + bz * v + cz * (1 - u - v);
          if (z > grid[r][s].z) grid[r][s] = { z, bone: boneName, named: /bumper|boot|tailgate|trunk/i.test(boneName) };
        }
      }
    }
  }
  const desired = floor + Math.min(.95, height * (side === 'front' ? .37 : .55));
  let best: { score: number; mount: PlateMount } | undefined;
  for (let row = 2; row < rows - 2; row++) {
    const strip = grid.slice(row - 2, row + 3).flat();
    const valid = strip.filter(p => p.z >= end - .48);
    if (valid.length < 24 || !Number.isFinite(grid[row][3].z)) continue;
    const depths = valid.map(hit => hit.z).sort((a, b) => a - b);
    const depth = depths[depths.length - 1];
    const roughness = depth - depths[Math.floor(depths.length * .15)];
    if (roughness > .17) continue;
    const y = searchMin + row * spacing;
    const center = grid[row][3];
    const score = Math.abs(y - desired) * .32 + roughness * 1.7 + (35 - valid.length) * .021
      + (end - depth) * .26 - (center.named ? .035 : 0);
    if (!best || score < best.score) best = { score, mount: {
      side, center: [x[3], y, sign * (depth + .003)], normal: [0, 0, sign],
      ...SK_PLATE_SIZE, bone: plateBone(center.bone, bones), source: 'surface',
    } };
  }
  return best?.mount;
}

export function detectPlateMounts(parsed: Pick<Rsc7ParseResult, 'bones' | 'meshes'>): PlateMount[] {
  const bodyMeshes = parsed.meshes.filter(mesh => !mesh.isWheelMesh && !mesh.isGlass && !hiddenSurface.test(mesh.boneName));
  const body = bounds(points(bodyMeshes));
  if (!body.center.every(Number.isFinite) || body.max[2] - body.min[2] < 1.1) return [];
  const boneNames = parsed.bones.filter(b => b.index < 256).map(b => b.name);
  const candidates = bodyMeshes.flatMap(mesh => {
    const texture = mesh.diffuseTextureName || '';
    const hasPlateMaterial = plateName.test(texture) || /licenseplate/.test(mesh.shaderName || '');
    const hasPlateBone = plateName.test(mesh.boneName);
    const livery = mesh.liveryTextureName && /boot|tailgate|trunk|bumper|misc/.test(mesh.boneName);
    if (!hasPlateMaterial && !hasPlateBone && !livery) return [];
    const whole = bounds(points([mesh]));
    const parts = hasPlateMaterial || hasPlateBone ? [whole, ...plateGeometryCandidates(mesh)]
      : plateGeometryCandidates(mesh, body);
    return parts.flatMap(({ min, max, center }) => {
      const width = max[0] - min[0], height = max[1] - min[1], depth = max[2] - min[2];
      if (width < .18 || width > .82 || height < .05 || height > .255 || depth > .16 || width < height * 1.25) return [];
      const side: PlateSide = center[2] > body.center[2] ? 'front' : 'rear';
      const sign = side === 'front' ? 1 : -1;
      const edge = sign === 1 ? body.max[2] : -body.min[2];
      if (edge - sign * center[2] > .65) return [];
      if (!hasPlateMaterial && !hasPlateBone && (depth > .04 || Math.abs(center[0] - body.center[0]) > .12 || width < .24 || height > .195)) return [];
      const score = (hasPlateMaterial ? 3 : 0) + (hasPlateBone ? 2 : 0) + (/licenseplate/.test(mesh.shaderName || '') ? 1 : 0)
        - Math.abs(width - .52) - Math.abs(height - .112) - Math.abs(center[0] - body.center[0]) - depth;
      const bone = plateBone(mesh.boneName, boneNames);
      return [{ score, mount: {
        side, center: [center[0], center[1], sign === 1 ? max[2] : min[2]], normal: [0, 0, sign],
        width: Math.max(SK_PLATE_SIZE.width, width + .008), height: Math.max(SK_PLATE_SIZE.height, height + .006),
        bone, source: hasPlateMaterial || hasPlateBone ? 'original' : 'surface',
      } as PlateMount }];
    });
  }).sort((a, b) => b.score - a.score);
  return PLATE_SIDES.flatMap(side => {
    const mount = candidates.find(item => item.mount.side === side)?.mount || searchSurface(bodyMeshes, side, body, boneNames);
    if (mount) {
      const sign = side === 'front' ? 1 : -1;
      const neighbors = candidates.map(item => item.mount).filter(item => item.side === side
        && Math.abs(item.center[0] - mount.center[0]) < .12 && Math.abs(item.center[1] - mount.center[1]) < .045
        && Math.abs(item.center[2] - mount.center[2]) < .08);
      mount.center[2] = sign * Math.max(sign * mount.center[2], ...neighbors.map(item => sign * item.center[2]));
      if (/^chassis$/i.test(mount.bone) && mount.source !== 'surface') {
        const enclosing = boneNames.find(name => name.toLowerCase() === (side === 'front' ? 'bumper_f' : 'boot'));
        if (enclosing && neighbors.some(item => item.bone === enclosing)) mount.bone = enclosing;
      }
    }
    return mount ? [mount] : [];
  });
}
