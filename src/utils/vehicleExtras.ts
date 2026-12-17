import type { ParsedYftPartGeometry } from './yftMeshParser';

type ExtraGeometry = Pick<ParsedYftPartGeometry, 'id' | 'boneName' | 'positions' | 'indices'>;

interface VehicleExtra {
  number: number;
  boneNames: Set<string>;
  partIds: string[];
}

function hasSurface({ positions, indices }: ExtraGeometry): boolean {
  const vertexCount = indices?.length ?? positions.length / 3;
  for (let index = 0; index + 2 < vertexCount; index += 3) {
    const a = 3 * (indices ? indices[index] : index);
    const b = 3 * (indices ? indices[index + 1] : index + 1);
    const c = 3 * (indices ? indices[index + 2] : index + 2);
    const abX = positions[b] - positions[a];
    const abY = positions[b + 1] - positions[a + 1];
    const abZ = positions[b + 2] - positions[a + 2];
    const acX = positions[c] - positions[a];
    const acY = positions[c + 1] - positions[a + 1];
    const acZ = positions[c + 2] - positions[a + 2];
    const area = Math.hypot(abY * acZ - abZ * acY, abZ * acX - abX * acZ, abX * acY - abY * acX);
    if (Number.isFinite(area) && area > 0) return true;
  }
  return false;
}

export function collectVehicleExtras(geometries: Iterable<ExtraGeometry>): VehicleExtra[] {
  const groups = new Map<number, VehicleExtra & { hasSurface: boolean }>();
  for (const geometry of geometries) {
    const boneName = geometry.boneName.trim();
    const match = /^extra_(\d+|ten)$/i.exec(boneName);
    if (!match) continue;
    const number = match[1].toLowerCase() === 'ten' ? 10 : Number(match[1]);
    if (!Number.isSafeInteger(number)) continue;

    const group = groups.get(number) ?? { number, partIds: [], boneNames: new Set<string>(), hasSurface: false };
    group.partIds.push(geometry.id);
    group.boneNames.add(boneName);
    group.hasSurface ||= hasSurface(geometry);
    groups.set(number, group);
  }
  return [...groups.values()].filter(group => group.hasSurface).sort((a, b) => a.number - b.number);
}
