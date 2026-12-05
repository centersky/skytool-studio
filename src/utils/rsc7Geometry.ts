export type DrawableLod = 'high' | 'medium' | 'low' | 'very_low';

export interface DrawableLodGroup {
  drawableOffset: number;
  lod: DrawableLod;
  selected: boolean;
  modelOffsets: number[];
}

export interface Rsc7GeometryAuditEntry {
  geometryOffset: number;
  modelOffset?: number;
  shaderIndex: number;
  textureName?: string;
  sourceTriangles: number;
  decodedTriangles: number;
  retainedTriangles: number;
  exclusions: Array<{ reason: string; triangles: number }>;
}

/** PC DrawableBase + DrawableModelsBlock, as defined by CodeWalker Drawable.cs.
 * Only verified model-pointer lists establish LOD membership. Bounds never establish duplicates.
 */
export function readDrawableModelLods(view: DataView, systemSize: number, modelOffsets: Set<number>): DrawableLodGroup[] {
  const limit = Math.min(systemSize, view.byteLength);
  const pointer = (offset: number) => {
    if (offset < 0 || offset + 8 > limit || view.getUint32(offset + 4, true) !== 0) return -1;
    const low = view.getUint32(offset, true);
    return low >>> 28 === 5 && (low & 0x0fffffff) < limit ? low & 0x0fffffff : -1;
  };
  const readList = (offset: number): number[] | null => {
    if (offset < 0 || offset + 16 > limit) return null;
    const data = pointer(offset), count = view.getUint16(offset + 8, true), capacity = view.getUint16(offset + 10, true);
    if (data < 0 || count < 1 || capacity < count || capacity > 1024 || data + capacity * 8 > limit) return null;
    const models: number[] = [];
    for (let i = 0; i < capacity; i++) {
      const entry = data + i * 8;
      if (view.getBigUint64(entry, true) === 0n) continue;
      const model = pointer(entry);
      if (!modelOffsets.has(model)) return null;
      models.push(model);
    }
    return models.length ? models : null;
  };
  const result: DrawableLodGroup[] = [];
  const names: DrawableLod[] = ['high', 'medium', 'low', 'very_low'];
  for (let offset = 0; offset + 0xa8 <= limit; offset += 4) {
    if (pointer(offset + 0x10) < 0) continue; // ShaderGroup.
    const lists: Array<{ lod: DrawableLod; models: number[] }> = [];
    let valid = true;
    for (let i = 0; i < names.length; i++) {
      const field = offset + 0x50 + i * 8;
      if (view.getBigUint64(field, true) === 0n) continue;
      const models = readList(pointer(field));
      if (!models) { valid = false; break; }
      lists.push({ lod: names[i], models });
    }
    if (!valid || !lists.length) continue;
    // Reject accidental pointer patterns inside unrelated resource blocks.
    const radius = view.getFloat32(offset + 0x2c, true);
    if (!Number.isFinite(radius) || radius <= 0) continue;
    if ([0, 4, 8].some((axis) => {
      const min = view.getFloat32(offset + 0x30 + axis, true), max = view.getFloat32(offset + 0x40 + axis, true);
      return !Number.isFinite(min) || !Number.isFinite(max) || min > max;
    })) continue;
    lists.forEach((list, index) => result.push({ drawableOffset: offset, lod: list.lod, selected: index === 0, modelOffsets: list.models }));
  }
  return result;
}

/** Vertex buffers may be shared by different index buffers, materials, or bone palettes. */
export function geometryBufferKey(candidate: {
  vDataOffset: number; iDataOffset: number; verticesCount: number; indicesCount: number;
  vbStride: number; fvfOffset: number; shaderIndex: number; boneIdsOffset: number;
  boneIdsCount: number; modelBoneIndex: number;
}): string {
  return [candidate.vDataOffset, candidate.iDataOffset, candidate.verticesCount, candidate.indicesCount,
    candidate.vbStride, candidate.fvfOffset, candidate.shaderIndex, candidate.boneIdsOffset,
    candidate.boneIdsCount, candidate.modelBoneIndex].join(':');
}
