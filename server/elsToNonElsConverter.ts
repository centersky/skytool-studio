import { createHash } from 'node:crypto';
import { deflateSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { computeRsc7SegmentSize, inflateRsc7Stream } from '../src/utils/rsc7BinaryParser.ts';
import { readDrawableModelLods } from '../src/utils/rsc7Geometry.ts';
import { isSafeAssetName, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import { colorRgb } from '../src/utils/emergencyLights.ts';
import { inspectEmergencyMeta, type EmergencyMetaDocument } from '../src/utils/emergencyMeta.ts';
import {
  rageBoneTag,
  isElsExtraBone,
  buildNonElsCarcolsMeta,
  extractModelSirenSettingId,
  patchCarvariationsMeta,
  patchVehiclesMetaFlags,
  defaultSequencerForSiren,
  type ElsSirenMapping,
} from '../src/utils/elsToNonEls.ts';
import { assertEmergencyRanges } from './emergencyLights.ts';
import { inspectNativeBuiltin } from './nativeEmergencyInspector.ts';
import { packageFiveMResourceEntries } from '../src/utils/fivemResourcePack.ts';
import { ensureCompleteFiveMMetaFiles } from '../src/utils/vehicleMetaGenerator.ts';
import {
  computeScaledVertexPosition,
  computeSirenBonePatch,
  detectTransformationsSpace,
  invertAffineMat34,
  readAffineMat34,
  transformVector,
  vertexToWorldSpace,
  type Vec3,
} from '../src/utils/sirenBoneTransform.ts';

const ensure: (value: unknown, message: string) => asserts value = (value, message) => {
  if (!value) throw new Error(message);
};

const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');

interface Asset { name: string; bytes: Uint8Array }

interface ConvertManifest {
  version: 1;
  activeModel: string;
  files: string[];
  sirenSettingId: number;
  bpm: number;
  scaleFactor: number;
  fivemResourceLayout?: boolean;
  returnChangedOnly?: boolean;
  mappings: Array<{
    sourceBone: string;
    targetSiren: number;
    color: string;
    sequencer?: number;
    intensity?: number;
  }>;
}

interface RawBoneEntry {
  index: number;
  pos: number;
  name: string;
  nameOffset: number;
  nameByteLength: number;
  parentIndex: number;
  tag: number;
}

interface RawSkeleton {
  skeletonOffset: number;
  bonesOffset: number;
  bonesCount: number;
  bonesMapOffset: number;
  bonesMapCount: number;
  invTransOffset: number;
  transOffset: number;
  bones: RawBoneEntry[];
}

function resolvePointer(low: number, high: number, systemSize: number, totalLen: number): number {
  if (high !== 0) return -1;
  const segment = low >>> 28;
  const offset = low & 0x0fffffff;
  if (segment === 5) return offset < systemSize ? offset : -1;
  if (segment === 6) return systemSize + offset < totalLen ? systemSize + offset : -1;
  return -1;
}

function readCStringUtf8(bytes: Uint8Array, offset: number, maxLen: number): { text: string; byteLength: number } | null {
  if (offset <= 0 || offset >= bytes.length) return null;
  const limit = Math.min(bytes.length, offset + maxLen);
  let end = offset;
  while (end < limit && bytes[end] !== 0) {
    if (bytes[end] < 0x20 || bytes[end] === 0x7f) return null;
    end++;
  }
  if (end === offset || end >= bytes.length || bytes[end] !== 0) return null;
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(offset, end));
  return { text, byteLength: end - offset };
}

function parseSkeletonAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  skeletonOffset: number
): RawSkeleton | null {
  if (skeletonOffset < 0 || skeletonOffset + 0x68 > systemSize) return null;
  const bonesPtrLow = view.getUint32(skeletonOffset + 0x20, true);
  const bonesPtrHigh = view.getUint32(skeletonOffset + 0x24, true);
  const bonesCount = view.getUint16(skeletonOffset + 0x5e, true);
  if (bonesPtrHigh !== 0 || (bonesPtrLow >>> 28) !== 5 || bonesCount < 2 || bonesCount > 256) return null;
  const bonesOffset = bonesPtrLow & 0x0fffffff;
  if (bonesOffset <= 0 || bonesOffset + bonesCount * 0x50 > systemSize) return null;

  const bones: RawBoneEntry[] = [];
  for (let i = 0; i < bonesCount; i++) {
    const pos = bonesOffset + i * 0x50;
    const namePtrLow = view.getUint32(pos + 0x38, true);
    const namePtrHigh = view.getUint32(pos + 0x3c, true);
    if (namePtrHigh !== 0 || (namePtrLow >>> 28) !== 5) return null;
    const nameOffset = namePtrLow & 0x0fffffff;
    const str = readCStringUtf8(bytes, nameOffset, 128);
    if (!str || !str.text.trim()) return null;
    const tx = view.getFloat32(pos + 0x10, true);
    const ty = view.getFloat32(pos + 0x14, true);
    const tz = view.getFloat32(pos + 0x18, true);
    if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz) || Math.abs(tx) > 500 || Math.abs(ty) > 500 || Math.abs(tz) > 500) {
      return null;
    }
    const nextSibling = view.getInt16(pos + 0x30, true);
    const parentIndex = view.getInt16(pos + 0x32, true);
    if (parentIndex < -1 || parentIndex > 512 || nextSibling < -1 || nextSibling > 512) return null;
    const tag = view.getUint16(pos + 0x44, true);
    bones.push({
      index: i,
      pos,
      name: str.text,
      nameOffset,
      nameByteLength: str.byteLength,
      parentIndex,
      tag,
    });
  }

  const bonesMapOffset = resolvePointer(view.getUint32(skeletonOffset + 0x10, true), view.getUint32(skeletonOffset + 0x14, true), systemSize, bytes.length);
  const bonesMapCount = view.getUint16(skeletonOffset + 0x18, true);
  const invTransOffset = resolvePointer(view.getUint32(skeletonOffset + 0x28, true), view.getUint32(skeletonOffset + 0x2c, true), systemSize, bytes.length);
  const transOffset = resolvePointer(view.getUint32(skeletonOffset + 0x30, true), view.getUint32(skeletonOffset + 0x34, true), systemSize, bytes.length);

  return {
    skeletonOffset,
    bonesOffset,
    bonesCount,
    bonesMapOffset: bonesMapOffset > 0 && bonesMapCount > 0 && bonesMapOffset + bonesMapCount * 8 <= systemSize ? bonesMapOffset : -1,
    bonesMapCount: bonesMapOffset > 0 ? bonesMapCount : 0,
    invTransOffset: invTransOffset > 0 && invTransOffset + bonesCount * 64 <= systemSize ? invTransOffset : -1,
    transOffset: transOffset > 0 && transOffset + bonesCount * 64 <= systemSize ? transOffset : -1,
    bones,
  };
}

function discoverSkeletons(bytes: Uint8Array, view: DataView, systemSize: number): RawSkeleton[] {
  const byBonesOffset = new Map<number, RawSkeleton>();
  const tryAt = (offset: number) => {
    const parsed = parseSkeletonAt(bytes, view, systemSize, offset);
    if (parsed && !byBonesOffset.has(parsed.bonesOffset)) {
      byBonesOffset.set(parsed.bonesOffset, parsed);
    }
  };
  const rootDrawable = resolvePointer(view.getUint32(0x30, true), view.getUint32(0x34, true), systemSize, bytes.length);
  if (rootDrawable >= 0 && rootDrawable + 0x20 <= systemSize) {
    const skelOff = resolvePointer(view.getUint32(rootDrawable + 0x18, true), view.getUint32(rootDrawable + 0x1c, true), systemSize, bytes.length);
    if (skelOff >= 0) tryAt(skelOff);
  }
  for (let pos = 0; pos < systemSize - 0x68; pos += 4) {
    tryAt(pos);
  }
  return [...byBonesOffset.values()];
}

function channelByteSize(typeCode: number): number {
  switch (typeCode) {
    case 1: case 2: case 8: case 9: case 10: return 4;
    case 3: case 5: return 8;
    case 6: return 12;
    case 7: return 16;
    default: return 0;
  }
}

interface ParsedGeomForScale {
  modelOffset: number;
  modelBoneIndex: number;
  isSkinned: boolean;
  boundsOffset: number;
  geomCount: number;
  geomSlot: number;
  dataOffsets: number[];
  vertices: number;
  stride: number;
  posOffset: number;
  blendWtOffset: number;
  blendIdxOffset: number;
  iDataOffset: number;
  indexCount: number;
  palette: Uint16Array | null;
}

function discoverGeometriesForScale(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  bonesCount: number
): { geometries: ParsedGeomForScale[]; lod0Models: Set<number> } {
  const validModels = new Set<number>();
  const geometries: ParsedGeomForScale[] = [];
  const scanLimit = Math.min(systemSize, bytes.length) - 0x30;

  for (let mPos = 0; mPos < scanLimit; mPos += 4) {
    const geomsPtrLow = view.getUint32(mPos + 0x08, true);
    const geomsPtrHigh = view.getUint32(mPos + 0x0c, true);
    const geomCount = view.getUint16(mPos + 0x10, true);
    const geomCap = view.getUint16(mPos + 0x12, true);
    const shaderMapPtrLow = view.getUint32(mPos + 0x20, true);
    const shaderMapPtrHigh = view.getUint32(mPos + 0x24, true);

    if (
      geomsPtrHigh !== 0 || (geomsPtrLow >>> 28) !== 5 ||
      geomCount < 1 || geomCount > 512 || geomCap < geomCount || geomCap > 512 ||
      shaderMapPtrHigh !== 0 || (shaderMapPtrLow >>> 28) !== 5
    ) continue;

    const geomsArrOffset = geomsPtrLow & 0x0fffffff;
    const shaderMapOffset = shaderMapPtrLow & 0x0fffffff;
    if (
      geomsArrOffset <= 0 || geomsArrOffset + geomCount * 8 > systemSize ||
      shaderMapOffset <= 0 || shaderMapOffset + geomCount * 2 > systemSize
    ) continue;

    const boundsPtrLow = view.getUint32(mPos + 0x18, true);
    const boundsPtrHigh = view.getUint32(mPos + 0x1c, true);
    const boundsEntryCount = geomCount > 1 ? geomCount + 1 : 1;
    const rawBoundsOffset = resolvePointer(boundsPtrLow, boundsPtrHigh, systemSize, bytes.length);
    const boundsOffset =
      rawBoundsOffset > 0 && rawBoundsOffset + boundsEntryCount * 32 <= systemSize
        ? rawBoundsOffset
        : -1;

    const rawBoneIdx = mPos + 0x2c <= systemSize ? view.getUint16(mPos + 0x2a, true) : 0;
    const modelBoneIndex = rawBoneIdx < bonesCount ? rawBoneIdx : 0;
    const localGeoms: ParsedGeomForScale[] = [];
    let valid = true;

    for (let slot = 0; slot < geomCount; slot++) {
      const gPtrLow = view.getUint32(geomsArrOffset + slot * 8, true);
      const gPtrHigh = view.getUint32(geomsArrOffset + slot * 8 + 4, true);
      const shaderIndex = view.getUint16(shaderMapOffset + slot * 2, true);
      if (gPtrHigh !== 0 || (gPtrLow >>> 28) !== 5 || shaderIndex >= 512) { valid = false; break; }
      const gPos = gPtrLow & 0x0fffffff;
      if (gPos <= 0 || gPos + 144 > systemSize) continue;

      const vbPtrLow = view.getUint32(gPos + 0x18, true);
      const vbPtrHigh = view.getUint32(gPos + 0x1c, true);
      const ibPtrLow = view.getUint32(gPos + 0x38, true);
      const ibPtrHigh = view.getUint32(gPos + 0x3c, true);
      if (vbPtrHigh !== 0 || ibPtrHigh !== 0 || (vbPtrLow >>> 28) !== 5 || (ibPtrLow >>> 28) !== 5) continue;

      const indicesCount = view.getUint32(gPos + 0x58, true);
      const trianglesCount = view.getUint32(gPos + 0x5c, true);
      const verticesCount16 = view.getUint16(gPos + 0x60, true);
      const geomStride = view.getUint16(gPos + 0x70, true);
      if (
        indicesCount < 3 || indicesCount % 3 !== 0 ||
        (trianglesCount !== 0 && indicesCount !== trianglesCount * 3) ||
        (geomStride !== 0 && (geomStride < 12 || geomStride > 160))
      ) continue;

      const vbOffset = vbPtrLow & 0x0fffffff;
      const ibOffset = ibPtrLow & 0x0fffffff;
      if (vbOffset + 0x40 > bytes.length || ibOffset + 0x20 > bytes.length) continue;

      const stride = view.getUint16(vbOffset + 0x08, true);
      const vbVertCount = view.getUint32(vbOffset + 0x18, true);
      if (stride < 12 || stride > 160 || (geomStride !== 0 && stride !== geomStride)) continue;
      const vertices = vbVertCount > 0 ? vbVertCount : verticesCount16;
      if (vertices < 3 || vertices > 250000) continue;

      const dataOffsets: number[] = [];
      for (const [low, high] of [
        [view.getUint32(vbOffset + 0x10, true), view.getUint32(vbOffset + 0x14, true)],
        [view.getUint32(vbOffset + 0x20, true), view.getUint32(vbOffset + 0x24, true)],
      ] as const) {
        if (low === 0 && high === 0) continue;
        const resolved = resolvePointer(low, high, systemSize, bytes.length);
        if (resolved < 0 || resolved + vertices * stride > bytes.length) continue;
        if (!dataOffsets.includes(resolved)) dataOffsets.push(resolved);
      }
      if (!dataOffsets.length) continue;

      if (view.getUint32(ibOffset + 0x08, true) !== indicesCount) continue;
      const iDataOffset = resolvePointer(view.getUint32(ibOffset + 0x10, true), view.getUint32(ibOffset + 0x14, true), systemSize, bytes.length);
      if (iDataOffset < 0 || iDataOffset + indicesCount * 2 > bytes.length) continue;

      const fvfOffset = resolvePointer(view.getUint32(vbOffset + 0x30, true), view.getUint32(vbOffset + 0x34, true), systemSize, bytes.length);
      if (fvfOffset < 0 || fvfOffset + 16 > bytes.length || view.getUint16(fvfOffset + 4, true) !== stride) continue;

      const fvfFlags = view.getUint32(fvfOffset, true);
      const sizesBig = (BigInt(view.getUint32(fvfOffset + 12, true)) << 32n) | BigInt(view.getUint32(fvfOffset + 8, true) >>> 0);
      let running = 0;
      let posOffset = -1;
      let blendWtOffset = -1;
      let blendIdxOffset = -1;
      for (let ch = 0; ch < 16; ch++) {
        if ((fvfFlags & (1 << ch)) === 0) continue;
        const type = Number((sizesBig >> BigInt(ch * 4)) & 0xfn);
        const size = channelByteSize(type);
        if (ch === 0 && type === 6) posOffset = running;
        if (ch === 1 && size === 4) blendWtOffset = running;
        if (ch === 2 && size === 4) blendIdxOffset = running;
        running += size;
      }
      if (running !== stride || posOffset < 0) continue;

      const boneIdsOffset = resolvePointer(view.getUint32(gPos + 0x68, true), view.getUint32(gPos + 0x6c, true), systemSize, bytes.length);
      const boneIdsCount = view.getUint16(gPos + 0x72, true);
      let palette: Uint16Array | null = null;
      if (boneIdsOffset >= 0 && boneIdsCount > 0 && boneIdsOffset + boneIdsCount <= bytes.length) {
        let useUint16 = false;
        if (boneIdsOffset + boneIdsCount * 2 <= bytes.length) {
          let allValid = true;
          let allHighZero = true;
          let hasNonZeroEvenAfterFirst = false;
          for (let k = 0; k < boneIdsCount; k++) {
            const val = view.getUint16(boneIdsOffset + k * 2, true);
            if (val >= bonesCount) { allValid = false; break; }
            if (bytes[boneIdsOffset + k * 2 + 1] !== 0) allHighZero = false;
            if (k > 0 && bytes[boneIdsOffset + k * 2] > 0) hasNonZeroEvenAfterFirst = true;
          }
          if (allValid && allHighZero && (boneIdsCount === 1 || (bytes[boneIdsOffset + 1] === 0 && hasNonZeroEvenAfterFirst))) {
            useUint16 = true;
          }
        }
        palette = new Uint16Array(boneIdsCount);
        for (let k = 0; k < boneIdsCount; k++) {
          const raw = useUint16 ? view.getUint16(boneIdsOffset + k * 2, true) : bytes[boneIdsOffset + k];
          palette[k] = raw < bonesCount ? raw : 0;
        }
      }

      // FVF channel 2 (BlendIndices) is the hardware vertex-shader signal distinguishing
      // skinned (model-space) geometry from rigid (bone-local) DrawableModel geometry.
      const isSkinned = blendIdxOffset >= 0;

      localGeoms.push({
        modelOffset: mPos,
        modelBoneIndex,
        isSkinned,
        boundsOffset,
        geomCount,
        geomSlot: slot,
        dataOffsets,
        vertices,
        stride,
        posOffset,
        blendWtOffset,
        blendIdxOffset,
        iDataOffset,
        indexCount: indicesCount,
        palette,
      });
    }

    if (valid && localGeoms.length > 0 && localGeoms.length >= Math.floor(geomCount * 0.6)) {
      validModels.add(mPos);
      geometries.push(...localGeoms);
    }
  }

  const lodGroups = readDrawableModelLods(view, systemSize, validModels);
  const lod0Models = new Set<number>();
  for (const g of lodGroups) {
    if (g.selected || g.lod === 'high') {
      for (const mOff of g.modelOffsets) lod0Models.add(mOff);
    }
  }
  return { geometries, lod0Models };
}

function mergeDisjointRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  if (!ranges.length) return [];
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, length] = sorted[i];
    const prev = merged[merged.length - 1];
    ensure(start >= prev[0] + prev[1], `Overlapping native patch range at 0x${start.toString(16)}.`);
    if (start === prev[0] + prev[1]) {
      prev[1] += length;
    } else {
      merged.push([start, length]);
    }
  }
  return merged;
}

interface PatchedYftResult {
  file: string;
  outputBytes: Uint8Array;
  originalSha256: string;
  outputSha256: string;
  approvedRanges: number;
  convertedBones: Array<{
    sourceBone: string;
    targetBone: string;
    oldTag: number;
    newTag: number;
    scaled: boolean;
    scaledVertexCount: number;
    centroid: [number, number, number] | null;
    scaleSkipReason?: string;
  }>;
  keptExtras: string[];
}

async function patchYftElsToNonEls(
  asset: Asset,
  mappings: ElsSirenMapping[],
  scaleFactor: number
): Promise<PatchedYftResult> {
  ensure(asset.bytes.length > 16, `Incomplete RSC7 header: ${asset.name}`);
  const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
  ensure(header.getUint32(0, true) === 0x37435352 && header.getUint32(4, true) === 162, `Unsupported PC RSC7 YFT header: ${asset.name}`);
  const systemSize = computeRsc7SegmentSize(header.getUint32(8, true));
  const totalSize = systemSize + computeRsc7SegmentSize(header.getUint32(12, true));
  ensure(totalSize > 0 && totalSize <= 128 * 1024 * 1024, `YFT exceeds complete-resource budget: ${asset.name}`);
  const inflated = await inflateRsc7Stream(asset.bytes, totalSize, 128 * 1024 * 1024);
  ensure(inflated?.length === totalSize, `Original YFT resource is incomplete: ${asset.name}`);

  const before = inflated.slice();
  const bytes = inflated.slice();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const beforeView = new DataView(before.buffer, before.byteOffset, before.byteLength);
  const ranges: Array<[number, number]> = [];
  const writtenOffsets = new Set<number>();

  const skeletons = discoverSkeletons(before, beforeView, systemSize);
  ensure(skeletons.length > 0, `No valid crSkeletonData found in ${asset.name}.`);

  // Find every skeleton that contains at least one requested sourceBone.
  const wantedSourceNames = new Set(mappings.map(m => m.sourceBone.toLowerCase()));
  const matchingSkeletons = skeletons.filter(s => s.bones.some(b => wantedSourceNames.has(b.name.toLowerCase())));
  ensure(matchingSkeletons.length > 0, `None of the selected extra bones were found in ${asset.name}.`);

  const primarySkeleton = matchingSkeletons[0];
  const primaryBoneCount = primarySkeleton.bonesCount;
  const { geometries, lod0Models } = discoverGeometriesForScale(before, beforeView, systemSize, primaryBoneCount);

  // Build vertex ownership map (posByteOffset -> Set<boneIdx>), skinning mode map, and LOD0 membership.
  const vertexOwners = new Map<number, Set<number>>();
  const vertexSkinModes = new Map<number, Set<boolean>>();
  const lod0PosOffsets = new Set<number>();
  const rigidModelsByBone = new Map<number, Array<{ boundsOffset: number; geomCount: number; geoms: ParsedGeomForScale[] }>>();
  const modelGeomsByOffset = new Map<number, ParsedGeomForScale[]>();
  for (const g of geometries) {
    let list = modelGeomsByOffset.get(g.modelOffset);
    if (!list) { list = []; modelGeomsByOffset.set(g.modelOffset, list); }
    list.push(g);
    const isLod0 = lod0Models.size === 0 || lod0Models.has(g.modelOffset);
    const maxPalette = g.palette ? g.palette.length : primaryBoneCount;
    const visitedVert = new Uint8Array(g.vertices);
    for (let i = 0; i < g.indexCount; i++) {
      const v = beforeView.getUint16(g.iDataOffset + i * 2, true);
      if (v >= g.vertices || visitedVert[v]) continue;
      visitedVert[v] = 1;

      const vBones = new Set<number>();
      if (g.palette && g.palette.length === 1) {
        vBones.add(g.palette[0]);
      } else if (g.blendIdxOffset >= 0 && g.blendIdxOffset + 4 <= g.stride) {
        const base = g.dataOffsets[0] + v * g.stride;
        const idx0 = before[base + g.blendIdxOffset];
        const idx1 = before[base + g.blendIdxOffset + 1];
        const idx2 = before[base + g.blendIdxOffset + 2];
        const idx3 = before[base + g.blendIdxOffset + 3];
        const onlyLane0 = idx0 > 0 && idx0 < maxPalette && idx1 === 0 && idx2 === 0 && idx3 === 0;
        const allSame = idx0 < maxPalette && idx0 === idx1 && idx0 === idx2 && idx0 === idx3;
        if (!onlyLane0 && !allSame && g.blendWtOffset >= 0 && g.blendWtOffset + 4 <= g.stride) {
          for (let lane = 0; lane < 4; lane++) {
            const w = before[base + g.blendWtOffset + lane];
            const cand = before[base + g.blendIdxOffset + lane];
            if (w > 0 && cand < maxPalette) {
              const boneIdx = g.palette ? g.palette[cand] : cand;
              vBones.add(boneIdx < primaryBoneCount ? boneIdx : g.modelBoneIndex);
            }
          }
          if (!vBones.size) {
            const cand = idx0 < maxPalette ? idx0 : 0;
            const boneIdx = g.palette ? g.palette[cand] : cand;
            vBones.add(boneIdx < primaryBoneCount ? boneIdx : g.modelBoneIndex);
          }
        } else {
          const cand = idx0 < maxPalette ? idx0 : 0;
          const boneIdx = g.palette ? g.palette[cand] : cand;
          vBones.add(boneIdx < primaryBoneCount ? boneIdx : g.modelBoneIndex);
        }
      } else {
        vBones.add(g.modelBoneIndex);
      }

      for (const dataOff of g.dataOffsets) {
        const posByte = dataOff + v * g.stride + g.posOffset;
        let set = vertexOwners.get(posByte);
        if (!set) { set = new Set<number>(); vertexOwners.set(posByte, set); }
        for (const b of vBones) set.add(b);
        let modes = vertexSkinModes.get(posByte);
        if (!modes) { modes = new Set<boolean>(); vertexSkinModes.set(posByte, modes); }
        modes.add(g.isSkinned);
        if (isLod0) lod0PosOffsets.add(posByte);
      }
    }
  }

  for (const [, mGeoms] of modelGeomsByOffset) {
    const first = mGeoms[0];
    if (!first || first.boundsOffset < 0 || first.isSkinned) continue;
    if (mGeoms.every(mg => !mg.isSkinned && mg.modelBoneIndex === first.modelBoneIndex)) {
      let arr = rigidModelsByBone.get(first.modelBoneIndex);
      if (!arr) { arr = []; rigidModelsByBone.set(first.modelBoneIndex, arr); }
      arr.push({ boundsOffset: first.boundsOffset, geomCount: first.geomCount, geoms: mGeoms });
    }
  }

  const convertedBonesReport: PatchedYftResult['convertedBones'] = [];
  const scaledWorldCentroidBySource = new Map<string, Vec3>();
  const writtenBoundsOffsets = new Set<number>();

  for (let sIdx = 0; sIdx < matchingSkeletons.length; sIdx++) {
    const skel = matchingSkeletons[sIdx];
    const transformationsSpace = detectTransformationsSpace(
      skel.bones,
      beforeView,
      skel.transOffset,
      skel.invTransOffset
    );
    const nameOffsetCounts = new Map<number, number>();
    for (const b of skel.bones) {
      nameOffsetCounts.set(b.nameOffset, (nameOffsetCounts.get(b.nameOffset) || 0) + 1);
    }

    const existingNames = new Set(skel.bones.map(b => b.name.toLowerCase()));
    const boneTagUpdates = new Map<number, number>();

    for (const mapping of mappings) {
      const targetName = `siren${mapping.targetSiren}`;
      const bone = skel.bones.find(b => b.name.toLowerCase() === mapping.sourceBone.toLowerCase());
      if (!bone) {
        ensure(sIdx > 0, `Bone "${mapping.sourceBone}" was not found in ${asset.name}.`);
        continue;
      }
      ensure(!existingNames.has(targetName), `Target bone "${targetName}" already exists in ${asset.name}; cannot overwrite.`);
      ensure(targetName.length <= bone.nameByteLength, `Cannot rename "${bone.name}" to "${targetName}" in place: target name is longer.`);
      ensure((nameOffsetCounts.get(bone.nameOffset) || 0) === 1, `Bone name buffer for "${bone.name}" is aliased by another bone.`);

      // 1. Patch bone name string in place (null-padded to original length).
      for (let k = 0; k < bone.nameByteLength; k++) {
        bytes[bone.nameOffset + k] = k < targetName.length ? targetName.charCodeAt(k) : 0;
      }
      ranges.push([bone.nameOffset, bone.nameByteLength]);

      // 2. Patch crBoneData.Tag (uint16 at +0x44).
      const newTag = rageBoneTag(targetName);
      view.setUint16(bone.pos + 0x44, newTag, true);
      ranges.push([bone.pos + 0x44, 2]);
      boneTagUpdates.set(bone.index, newTag);
      existingNames.add(targetName);

      // 3. Optional scale-hide vertex + pivot transform patching.
      let scaled = false;
      let scaledVertexCount = 0;
      let centroid: [number, number, number] | null = null;
      let scaleSkipReason: string | undefined;

      if (sIdx === 0 && scaleFactor > 1 && mapping.scale !== false) {
        const parentIdx = bone.parentIndex;
        const parentValid = parentIdx >= 0 && parentIdx < skel.bones.length;
        const hasChildBones = skel.bones.some(b => b.parentIndex === bone.index);
        // Walk ancestors to verify the extra isn't attached to a moving part or another siren.
        let hasBlockedAncestor = false;
        if (parentValid && parentIdx > 0) {
          const seen = new Set<number>([bone.index]);
          let cur = parentIdx;
          while (cur > 0 && cur < skel.bones.length && !seen.has(cur)) {
            seen.add(cur);
            const ancName = skel.bones[cur].name.toLowerCase();
            if (
              /^(door_|bonnet|boot|wheel_|hub_|suspension_|steeringwheel|handle_|siren\d+$)/.test(ancName) ||
              wantedSourceNames.has(ancName)
            ) {
              hasBlockedAncestor = true;
              break;
            }
            cur = skel.bones[cur].parentIndex;
          }
        }
        if (hasChildBones) {
          scaleSkipReason = 'Bone has child bones in skeleton hierarchy; kept 1:1 geometry without scale-hide.';
        } else if (!parentValid || hasBlockedAncestor) {
          scaleSkipReason = `Bone parentIndex=${bone.parentIndex} is attached to a movable or siren part; kept 1:1 geometry without scale-hide.`;
        } else if (skel.transOffset < 0 || skel.invTransOffset < 0) {
          scaleSkipReason = 'Skeleton transformation arrays unavailable; kept 1:1 geometry.';
        } else {
          const parentInvWorldBind = readAffineMat34(beforeView, skel.invTransOffset + parentIdx * 64);
          const parentWorldBind = parentInvWorldBind ? invertAffineMat34(parentInvWorldBind) : null;
          const boneInvWorldBind = readAffineMat34(beforeView, skel.invTransOffset + bone.index * 64);
          const boneWorldBind = boneInvWorldBind ? invertAffineMat34(boneInvWorldBind) : null;

          const exclusiveEntries: Array<{ off: number; isSkinned: boolean }> = [];
          const lod0Exclusive: Array<{ off: number; isSkinned: boolean }> = [];
          let sharedWithOtherBone = false;
          let mixedSkinBuffer = false;
          for (const [posByte, owners] of vertexOwners) {
            if (!owners.has(bone.index)) continue;
            if (owners.size > 1) { sharedWithOtherBone = true; break; }
            const modes = vertexSkinModes.get(posByte);
            if (!modes || modes.size !== 1) { mixedSkinBuffer = true; break; }
            const [isSkinned] = modes;
            const entry = { off: posByte, isSkinned };
            exclusiveEntries.push(entry);
            if (lod0PosOffsets.has(posByte)) lod0Exclusive.push(entry);
          }

          if (!parentInvWorldBind || !parentWorldBind || !boneInvWorldBind || !boneWorldBind) {
            scaleSkipReason = 'Non-invertible skeleton matrix for bone or parent; kept 1:1 geometry.';
          } else if (sharedWithOtherBone || mixedSkinBuffer) {
            scaleSkipReason = 'Vertices are shared with another bone or skinning mode; skipped scale-hide to protect surrounding mesh.';
          } else if (exclusiveEntries.length === 0) {
            scaleSkipReason = 'No exclusive mesh vertices bound to bone; skipped scale-hide.';
          } else {
            // Compute exact world-space bounding centroid across all exclusive LOD0 vertices:
            // skinned vertices are already in model space; rigid vertices are transformed via boneWorldBind.
            const boundsSource = lod0Exclusive.length > 0 ? lod0Exclusive : exclusiveEntries;
            let minX = Infinity, minY = Infinity, minZ = Infinity;
            let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (const { off, isSkinned } of boundsSource) {
              const vx = beforeView.getFloat32(off, true);
              const vy = beforeView.getFloat32(off + 4, true);
              const vz = beforeView.getFloat32(off + 8, true);
              const [wx, wy, wz] = vertexToWorldSpace([vx, vy, vz], isSkinned, boneWorldBind);
              if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
              if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
              if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
            }
            const centroidWorld: Vec3 = [
              (minX + maxX) * 0.5,
              (minY + maxY) * 0.5,
              (minZ + maxZ) * 0.5,
            ];
            centroid = [...centroidWorld];

            const bonePatch = computeSirenBonePatch({
              parentWorldBind,
              parentInvWorldBind,
              boneInvWorldBind,
              centroidWorld,
              transformationsSpace,
            });

            // Patch crBoneData.Translation (+0x10) with exact parent-local translation.
            const boneTransOff = bone.pos + 0x10;
            writtenOffsets.add(boneTransOff);
            view.setFloat32(boneTransOff, bonePatch.crBoneTranslation[0], true);
            view.setFloat32(boneTransOff + 4, bonePatch.crBoneTranslation[1], true);
            view.setFloat32(boneTransOff + 8, bonePatch.crBoneTranslation[2], true);
            ranges.push([boneTransOff, 12]);

            // Patch Transformations[bone.index][12..14] matching the skeleton's local/world convention.
            const trPos = skel.transOffset + bone.index * 64 + 48;
            writtenOffsets.add(trPos);
            view.setFloat32(trPos, bonePatch.transformationsTranslation[0], true);
            view.setFloat32(trPos + 4, bonePatch.transformationsTranslation[1], true);
            view.setFloat32(trPos + 8, bonePatch.transformationsTranslation[2], true);
            ranges.push([trPos, 12]);

            // Patch TransformationsInverted[bone.index][12..14] = -C_world * inv3x3 (row-vector convention).
            const invBase = skel.invTransOffset + bone.index * 64;
            writtenOffsets.add(invBase + 48);
            view.setFloat32(invBase + 48, bonePatch.invTransformationsTranslation[0], true);
            view.setFloat32(invBase + 52, bonePatch.invTransformationsTranslation[1], true);
            view.setFloat32(invBase + 56, bonePatch.invTransformationsTranslation[2], true);
            ranges.push([invBase + 48, 12]);

            // Patch every exclusive vertex across all LODs:
            // - Skinned (model-space): C_world + (v - C_world) / scaleFactor
            // - Rigid (bone-local):    (v_local - c_local) / scaleFactor (re-centered around bone origin!)
            for (const { off, isSkinned } of exclusiveEntries) {
              ensure(!writtenOffsets.has(off), `Duplicate vertex write at 0x${off.toString(16)}.`);
              writtenOffsets.add(off);
              const vx = beforeView.getFloat32(off, true);
              const vy = beforeView.getFloat32(off + 4, true);
              const vz = beforeView.getFloat32(off + 8, true);
              const [nx, ny, nz] = computeScaledVertexPosition({
                vertex: [vx, vy, vz],
                isSkinned,
                centroidWorld,
                boneWorldBind,
                boneInvWorldBind,
                scaleFactor,
              });
              view.setFloat32(off, nx, true);
              view.setFloat32(off + 4, ny, true);
              view.setFloat32(off + 8, nz, true);
              ranges.push([off, 12]);
            }

            // Re-center local AABB bounds on single-bone rigid DrawableModels so GTA V never frustum-culls
            // the re-centered mesh when flashing at full 1:1 scale around (0,0,0) in bone-local space.
            const rigidModels = rigidModelsByBone.get(bone.index) || [];
            if (rigidModels.length > 0) {
              const cLocal = transformVector(
                [
                  centroidWorld[0] - boneWorldBind.t[0],
                  centroidWorld[1] - boneWorldBind.t[1],
                  centroidWorld[2] - boneWorldBind.t[2],
                ],
                boneInvWorldBind
              );
              for (const rm of rigidModels) {
                const entryCount = rm.geomCount > 1 ? rm.geomCount + 1 : 1;
                if (writtenBoundsOffsets.has(rm.boundsOffset)) continue;
                let allValidAabb = true;
                for (let a = 0; a < entryCount; a++) {
                  const aOff = rm.boundsOffset + a * 32;
                  const bMinX = beforeView.getFloat32(aOff, true);
                  const bMinY = beforeView.getFloat32(aOff + 4, true);
                  const bMinZ = beforeView.getFloat32(aOff + 8, true);
                  const bMaxX = beforeView.getFloat32(aOff + 16, true);
                  const bMaxY = beforeView.getFloat32(aOff + 20, true);
                  const bMaxZ = beforeView.getFloat32(aOff + 24, true);
                  if (
                    !Number.isFinite(bMinX) || !Number.isFinite(bMinY) || !Number.isFinite(bMinZ) ||
                    !Number.isFinite(bMaxX) || !Number.isFinite(bMaxY) || !Number.isFinite(bMaxZ) ||
                    bMinX > bMaxX + 1e-4 || bMinY > bMaxY + 1e-4 || bMinZ > bMaxZ + 1e-4
                  ) {
                    allValidAabb = false;
                    break;
                  }
                }
                if (!allValidAabb) continue;
                writtenBoundsOffsets.add(rm.boundsOffset);
                for (let a = 0; a < entryCount; a++) {
                  const aOff = rm.boundsOffset + a * 32;
                  view.setFloat32(aOff, beforeView.getFloat32(aOff, true) - cLocal[0], true);
                  view.setFloat32(aOff + 4, beforeView.getFloat32(aOff + 4, true) - cLocal[1], true);
                  view.setFloat32(aOff + 8, beforeView.getFloat32(aOff + 8, true) - cLocal[2], true);
                  ranges.push([aOff, 12]);
                  view.setFloat32(aOff + 16, beforeView.getFloat32(aOff + 16, true) - cLocal[0], true);
                  view.setFloat32(aOff + 20, beforeView.getFloat32(aOff + 20, true) - cLocal[1], true);
                  view.setFloat32(aOff + 24, beforeView.getFloat32(aOff + 24, true) - cLocal[2], true);
                  ranges.push([aOff + 16, 12]);
                }
              }
            }

            scaled = true;
            scaledVertexCount = exclusiveEntries.length;
            scaledWorldCentroidBySource.set(mapping.sourceBone.toLowerCase(), centroidWorld);
          }
        }
      } else if (sIdx > 0 && scaledWorldCentroidBySource.has(mapping.sourceBone.toLowerCase())) {
        // Keep any secondary skeleton's matching bone pivot synchronized with the scaled primary vertices.
        const centroidWorld = scaledWorldCentroidBySource.get(mapping.sourceBone.toLowerCase())!;
        const parentIdx = bone.parentIndex;
        if (parentIdx >= 0 && parentIdx < skel.bones.length && skel.transOffset >= 0 && skel.invTransOffset >= 0) {
          const parentInvWorldBind = readAffineMat34(beforeView, skel.invTransOffset + parentIdx * 64);
          const parentWorldBind = parentInvWorldBind ? invertAffineMat34(parentInvWorldBind) : null;
          const boneInvWorldBind = readAffineMat34(beforeView, skel.invTransOffset + bone.index * 64);
          if (parentInvWorldBind && parentWorldBind && boneInvWorldBind) {
            const bonePatch = computeSirenBonePatch({
              parentWorldBind,
              parentInvWorldBind,
              boneInvWorldBind,
              centroidWorld,
              transformationsSpace,
            });
            const boneTransOff = bone.pos + 0x10;
            const trPos = skel.transOffset + bone.index * 64 + 48;
            const invPos = skel.invTransOffset + bone.index * 64 + 48;
            if (!writtenOffsets.has(boneTransOff)) {
              writtenOffsets.add(boneTransOff);
              view.setFloat32(boneTransOff, bonePatch.crBoneTranslation[0], true);
              view.setFloat32(boneTransOff + 4, bonePatch.crBoneTranslation[1], true);
              view.setFloat32(boneTransOff + 8, bonePatch.crBoneTranslation[2], true);
              ranges.push([boneTransOff, 12]);
            }
            if (!writtenOffsets.has(trPos)) {
              writtenOffsets.add(trPos);
              view.setFloat32(trPos, bonePatch.transformationsTranslation[0], true);
              view.setFloat32(trPos + 4, bonePatch.transformationsTranslation[1], true);
              view.setFloat32(trPos + 8, bonePatch.transformationsTranslation[2], true);
              ranges.push([trPos, 12]);
            }
            if (!writtenOffsets.has(invPos)) {
              writtenOffsets.add(invPos);
              view.setFloat32(invPos, bonePatch.invTransformationsTranslation[0], true);
              view.setFloat32(invPos + 4, bonePatch.invTransformationsTranslation[1], true);
              view.setFloat32(invPos + 8, bonePatch.invTransformationsTranslation[2], true);
              ranges.push([invPos, 12]);
            }
          }
        }
      }

      if (sIdx === 0) {
        convertedBonesReport.push({
          sourceBone: bone.name,
          targetBone: targetName,
          oldTag: bone.tag,
          newTag,
          scaled,
          scaledVertexCount,
          centroid,
          ...(scaleSkipReason ? { scaleSkipReason } : {}),
        });
      }
    }

    // 4. In-place BonesMap re-hashing using the exact same allocated 16-byte nodes.
    if (skel.bonesMapOffset > 0 && skel.bonesMapCount > 0 && boneTagUpdates.size > 0) {
      interface MapNode { offset: number; ptrLow: number; tag: number; boneIndex: number }
      const nodes: MapNode[] = [];
      const seenNodes = new Set<number>();

      for (let b = 0; b < skel.bonesMapCount; b++) {
        let ptrLow = beforeView.getUint32(skel.bonesMapOffset + b * 8, true);
        let ptrHigh = beforeView.getUint32(skel.bonesMapOffset + b * 8 + 4, true);
        let guard = 0;
        while (ptrLow !== 0 || ptrHigh !== 0) {
          ensure(guard++ < 512, 'Cycle detected in skeleton BonesMap.');
          const nodeOff = resolvePointer(ptrLow, ptrHigh, systemSize, before.length);
          ensure(nodeOff > 0 && nodeOff + 16 <= systemSize && !seenNodes.has(nodeOff), 'Invalid BonesMap node pointer.');
          seenNodes.add(nodeOff);
          const oldTag = beforeView.getUint32(nodeOff, true);
          const boneIndex = beforeView.getUint32(nodeOff + 4, true);
          const updatedTag = boneTagUpdates.get(boneIndex) ?? oldTag;
          nodes.push({ offset: nodeOff, ptrLow, tag: updatedTag, boneIndex });
          ptrLow = beforeView.getUint32(nodeOff + 8, true);
          ptrHigh = beforeView.getUint32(nodeOff + 12, true);
        }
      }

      const buckets: MapNode[][] = Array.from({ length: skel.bonesMapCount }, () => []);
      for (const node of nodes) {
        buckets[node.tag % skel.bonesMapCount].push(node);
      }

      for (let b = 0; b < skel.bonesMapCount; b++) {
        const list = buckets[b];
        const headPtr = list.length ? list[0].ptrLow : 0;
        const headOff = skel.bonesMapOffset + b * 8;
        if (beforeView.getUint32(headOff, true) !== headPtr || beforeView.getUint32(headOff + 4, true) !== 0) {
          view.setUint32(headOff, headPtr, true);
          view.setUint32(headOff + 4, 0, true);
          ranges.push([headOff, 8]);
        }
        for (let idx = 0; idx < list.length; idx++) {
          const node = list[idx];
          const nextPtr = idx + 1 < list.length ? list[idx + 1].ptrLow : 0;
          const changed =
            beforeView.getUint32(node.offset, true) !== node.tag ||
            beforeView.getUint32(node.offset + 4, true) !== node.boneIndex ||
            beforeView.getUint32(node.offset + 8, true) !== nextPtr ||
            beforeView.getUint32(node.offset + 12, true) !== 0;
          if (changed) {
            view.setUint32(node.offset, node.tag, true);
            view.setUint32(node.offset + 4, node.boneIndex, true);
            view.setUint32(node.offset + 8, nextPtr, true);
            view.setUint32(node.offset + 12, 0, true);
            ranges.push([node.offset, 16]);
          }
        }
      }
    }
  }

  const mergedRanges = mergeDisjointRanges(ranges);
  assertEmergencyRanges(before, bytes, mergedRanges);

  const compressed = deflateSync(bytes, { level: 6 });
  const outputBytes = new Uint8Array(16 + compressed.length);
  outputBytes.set(asset.bytes.subarray(0, 16), 0);
  outputBytes.set(compressed, 16);

  const keptExtras = primarySkeleton.bones
    .filter(b => isElsExtraBone(b.name) && !wantedSourceNames.has(b.name.toLowerCase()))
    .map(b => b.name);

  return {
    file: asset.name,
    outputBytes,
    originalSha256: sha256(asset.bytes),
    outputSha256: sha256(outputBytes),
    approvedRanges: mergedRanges.length,
    convertedBones: convertedBonesReport,
    keptExtras,
  };
}

function decodeUtf8Meta(asset: Asset): string {
  ensure(asset.bytes.length <= 2 * 1024 * 1024 && !(asset.bytes[0] === 255 && asset.bytes[1] === 254), 'META must be bounded UTF-8 XML; UTF-16 is unsupported.');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(asset.bytes);
  ensure(!/<\?xml[^>]*encoding\s*=\s*["'](?!utf-8|UTF-8)[^"']+/i.test(text), 'Only UTF-8 META encoding is supported.');
  return text;
}

const NON_ELS_INSTALL_GUIDE = `Skytool Non-ELS Conversion Output
=================================

1. Replace the original .yft (and _hi.yft if included) in your FiveM resource's stream/ folder.
2. Replace or install carcols.meta, carvariations.meta, and vehicles.meta (if included) in your resource data folder, and make sure fxmanifest.lua loads them:
   data_file 'CARCOLS_FILE' 'carcols.meta'
   data_file 'VEHICLE_VARIATION_FILE' 'carvariations.meta'
   data_file 'VEHICLE_METADATA_FILE' 'vehicles.meta'
3. Remove the vehicle's old ELS XML entry from your ELS vcf.lua / ELS resource so ELS does not toggle extras on this vehicle.
4. Any unconverted extra_N bones remain normal FiveM vehicle extras (toggleable via vMenu / SetVehicleExtra) while converted siren1..sirenN bones flash via native GTA V / FiveM Non-ELS siren controls (Q / LVC / Luxart).

Note: Offline RSC7 allowlist and independent reopening checks passed inside Skytool. Verify in-game behavior on your FiveM server before public deployment.
`;

export async function convertElsToNonElsRequest(input: Uint8Array): Promise<{ bytes: Uint8Array; filename: string }> {
  ensure(input.length <= 96 * 1024 * 1024, 'ELS conversion archive exceeds the 96 MiB compressed budget.');
  let total = 0;
  let count = 0;
  const seenNames = new Set<string>();
  const files = unzipSync(input, {
    filter: file => {
      total += file.originalSize;
      count++;
      ensure(
        isSafeAssetName(file.name) && !seenNames.has(file.name.toLowerCase()) && total <= 320 * 1024 * 1024 && count <= 40,
        'Invalid, duplicate or oversized ELS conversion archive.'
      );
      seenNames.add(file.name.toLowerCase());
      return true;
    },
  });

  ensure(files['manifest.json']?.length > 0 && files['manifest.json'].length <= 128 * 1024, 'Missing or oversized conversion manifest.');
  const manifest = JSON.parse(strFromU8(files['manifest.json'])) as ConvertManifest;
  ensure(
    manifest && manifest.version === 1 && typeof manifest.activeModel === 'string' &&
    Array.isArray(manifest.files) && manifest.files.length > 0 && manifest.files.length < 40,
    'Invalid ELS conversion manifest.'
  );
  ensure(
    new Set(manifest.files.map(n => typeof n === 'string' ? n.toLowerCase() : null)).size === manifest.files.length &&
    manifest.files.every(n => typeof n === 'string' && isSafeAssetName(n) && /\.(yft|ytd|meta)$/i.test(n) && files[n]?.length),
    'Supply valid original YFT/YTD/META files for conversion.'
  );
  ensure(Object.keys(files).length === manifest.files.length + 1, 'Unexpected entries in ELS conversion archive.');
  ensure(Number.isInteger(manifest.sirenSettingId) && manifest.sirenSettingId >= 1 && manifest.sirenSettingId <= 65535, 'Siren setting ID must be between 1 and 65535.');
  ensure(Number.isInteger(manifest.bpm) && manifest.bpm >= 60 && manifest.bpm <= 1200, 'BPM must be between 60 and 1200.');
  ensure(Number.isInteger(manifest.scaleFactor) && manifest.scaleFactor >= 1 && manifest.scaleFactor <= 200, 'Scale factor must be between 1 and 200.');
  ensure(manifest.fivemResourceLayout === undefined || typeof manifest.fivemResourceLayout === 'boolean', 'Invalid FiveM resource packaging mode.');
  ensure(manifest.returnChangedOnly === undefined || typeof manifest.returnChangedOnly === 'boolean', 'Invalid compact delivery flag.');
  ensure(Array.isArray(manifest.mappings) && manifest.mappings.length >= 1 && manifest.mappings.length <= 20, 'Select between 1 and 20 extra bones to convert to Non-ELS sirens.');

  const usedSources = new Set<string>();
  const usedTargets = new Set<number>();
  const normalizedMappings: ElsSirenMapping[] = manifest.mappings.map(m => {
    ensure(m && typeof m.sourceBone === 'string' && isElsExtraBone(m.sourceBone), `Invalid ELS extra bone: ${String(m?.sourceBone)}`);
    const srcLower = m.sourceBone.toLowerCase();
    ensure(!usedSources.has(srcLower), `Duplicate source bone: ${m.sourceBone}`);
    usedSources.add(srcLower);
    ensure(Number.isInteger(m.targetSiren) && m.targetSiren >= 1 && m.targetSiren <= 20, `Invalid target siren slot: ${String(m.targetSiren)}`);
    ensure(!usedTargets.has(m.targetSiren), `Duplicate target siren slot: siren${m.targetSiren}`);
    usedTargets.add(m.targetSiren);
    colorRgb(m.color);
    const seq = m.sequencer === undefined ? defaultSequencerForSiren(m.targetSiren) : m.sequencer;
    ensure(Number.isInteger(seq) && seq >= 0 && seq <= 0xffffffff, `Invalid 32-bit sequencer for siren${m.targetSiren}.`);
    const intensity = m.intensity === undefined ? 3.5 : m.intensity;
    ensure(typeof intensity === 'number' && Number.isFinite(intensity) && intensity >= 0 && intensity <= 8, `Invalid intensity for siren${m.targetSiren}.`);
    return {
      sourceBone: m.sourceBone,
      targetSiren: m.targetSiren,
      color: m.color.toUpperCase(),
      sequencer: seq >>> 0,
      intensity,
      scale: manifest.scaleFactor > 1,
    };
  });

  const assets: Asset[] = manifest.files.map(name => ({ name, bytes: files[name] }));
  const yftAssets = assets.filter(a => /\.yft$/i.test(a.name));
  ensure(
    yftAssets.length >= 1 && yftAssets.length <= 2 &&
    yftAssets.some(a => a.name === manifest.activeModel) &&
    yftAssets.some(a => !/_hi\.yft$/i.test(a.name)) &&
    yftAssets.every(a => vehicleAssetKey(a.name) === vehicleAssetKey(manifest.activeModel)),
    'Supply an unambiguous original base YFT (and optional matching _hi.yft) before converting.'
  );

  // Patch every supplied YFT (base + _hi if present).
  const patchedYfts: PatchedYftResult[] = [];
  for (const yft of yftAssets) {
    patchedYfts.push(await patchYftElsToNonEls(yft, normalizedMappings, manifest.scaleFactor));
  }

  const basePatched = patchedYfts.find(p => p.file === manifest.activeModel) || patchedYfts[0];
  const finalMappings: ElsSirenMapping[] = normalizedMappings.map(m => {
    const info = basePatched.convertedBones.find(b => b.sourceBone.toLowerCase() === m.sourceBone.toLowerCase());
    return { ...m, scale: Boolean(info?.scaled) };
  });

  // Patch or generate carcols.meta, carvariations.meta, and optionally vehicles.meta.
  const modelKey = vehicleAssetKey(manifest.activeModel);
  const metaAssets = assets.filter(a => /\.meta$/i.test(a.name)).map(a => ({ name: a.name, text: decodeUtf8Meta(a) }));

  const existingCarcols = metaAssets.find(m => /<CVehicleModelInfoVarGlobal\b/.test(m.text));
  const existingCarvariations = metaAssets.find(m => /<CVehicleModelInfoVariation\b/.test(m.text));
  const existingVehiclesMeta = metaAssets.find(m => /<CVehicleModelInfo__InitDataList\b/.test(m.text));

  const carcolsName = existingCarcols?.name || 'carcols.meta';
  const carvariationsName = existingCarvariations?.name || 'carvariations.meta';

  // Detect any already-active Non-ELS siren setting for this vehicle so incremental conversions
  // preserve every previously configured siren1..sirenN slot untouched!
  const previousSettingId = extractModelSirenSettingId(existingCarvariations?.text ?? null, modelKey);
  const previousActiveSirens = (existingCarcols && existingCarvariations && previousSettingId)
    ? inspectEmergencyMeta(manifest.activeModel, [
        { name: carcolsName, text: existingCarcols.text },
        { name: carvariationsName, text: existingCarvariations.text },
      ]).lights.filter(l => l.sirenIndex && (l.playback?.sequencer ?? 0) !== 0 && !finalMappings.some(m => m.targetSiren === l.sirenIndex))
    : [];

  const outputCarcols = buildNonElsCarcolsMeta(existingCarcols?.text ?? null, {
    sirenSettingId: manifest.sirenSettingId,
    name: `${modelKey}_nonels`,
    bpm: manifest.bpm,
    scaleFactor: manifest.scaleFactor,
    sirens: finalMappings,
    preserveFromSettingId: previousSettingId ?? manifest.sirenSettingId,
  });
  const outputCarvariations = patchCarvariationsMeta(existingCarvariations?.text ?? null, modelKey, manifest.sirenSettingId);
  const outputVehiclesMeta = existingVehiclesMeta
    ? { name: existingVehiclesMeta.name, text: patchVehiclesMetaFlags(existingVehiclesMeta.text, modelKey) }
    : null;

  // Build output map and independently reopen EVERY patched YFT and META!
  const archive = new Map<string, Uint8Array>();
  for (const p of patchedYfts) archive.set(p.file, p.outputBytes);
  archive.set(carcolsName, strToU8(outputCarcols));
  archive.set(carvariationsName, strToU8(outputCarvariations));
  if (outputVehiclesMeta) archive.set(outputVehiclesMeta.name, strToU8(outputVehiclesMeta.text));

  const reopenAssets: Asset[] = [
    ...patchedYfts.map(p => ({ name: p.file, bytes: p.outputBytes })),
    ...assets.filter(a => /\.ytd$/i.test(a.name)),
    { name: carcolsName, bytes: strToU8(outputCarcols) },
    { name: carvariationsName, bytes: strToU8(outputCarvariations) },
  ];
  const reopenedNative = await inspectNativeBuiltin(reopenAssets, true);
  const activeReopenedModel = reopenedNative.models.find(m => m.file === manifest.activeModel);
  ensure(activeReopenedModel, 'Patched YFT failed independent native reopening.');

  const reopenedBones = new Set(activeReopenedModel.nativeLayout.flatMap(c => c.boneNames).map(b => b.toLowerCase()));
  for (const m of finalMappings) {
    ensure(reopenedBones.has(`siren${m.targetSiren}`), `Converted bone siren${m.targetSiren} did not survive independent YFT reopening.`);
    ensure(!reopenedBones.has(m.sourceBone.toLowerCase()), `Source bone ${m.sourceBone} still present after conversion.`);
  }

  const outputMetaDocs: EmergencyMetaDocument[] = [
    { name: carcolsName, text: outputCarcols },
    { name: carvariationsName, text: outputCarvariations },
  ];
  const reopenedMeta = inspectEmergencyMeta(manifest.activeModel, outputMetaDocs);
  ensure(reopenedMeta.missingFiles.length === 0, `Converted META failed independent reopening: ${reopenedMeta.missingFiles.join(', ')}`);
  for (const m of finalMappings) {
    const slot = reopenedMeta.lights.find(l => l.sirenIndex === m.targetSiren);
    ensure(
      slot && slot.editable && slot.configuration?.editable && slot.color === m.color && slot.playback?.sequencer === m.sequencer,
      `Independent META verification failed for siren${m.targetSiren}.`
    );
  }
  for (const prev of previousActiveSirens) {
    const keptSlot = reopenedMeta.lights.find(l => l.sirenIndex === prev.sirenIndex);
    ensure(
      keptSlot && keptSlot.editable && keptSlot.playback?.sequencer === prev.playback?.sequencer && keptSlot.color === prev.color,
      `Previously configured siren${prev.sirenIndex} was not preserved during incremental conversion.`
    );
  }

  const report = {
    version: 1,
    converter: 'Skytool Bounded Native RSC7 ELS-to-Non-ELS Converter',
    vehicle: modelKey,
    sirenSettingId: manifest.sirenSettingId,
    bpm: manifest.bpm,
    scaleFactor: manifest.scaleFactor,
    convertedSirens: basePatched.convertedBones,
    keptExtras: basePatched.keptExtras,
    models: patchedYfts.map(p => ({
      file: p.file,
      originalSha256: p.originalSha256,
      outputSha256: p.outputSha256,
      approvedByteRanges: p.approvedRanges,
      bytesOutsideRanges: 'identical',
    })),
    metadata: [
      { file: carcolsName, status: existingCarcols ? 'merged' : 'generated', sha256: sha256(outputCarcols) },
      { file: carvariationsName, status: existingCarvariations ? 'updated' : 'generated', sha256: sha256(outputCarvariations) },
      ...(outputVehiclesMeta ? [{ file: outputVehiclesMeta.name, status: 'flags_verified', sha256: sha256(outputVehiclesMeta.text) }] : []),
    ],
    checks: {
      fullResourceAllowlist: 'passed',
      independentNativeReader: reopenedNative.reader || 'Skytool Built-in RSC7 Inspector',
      metadataReopen: 'passed',
      keptExtrasPreserved: basePatched.keptExtras.length,
      OpenIV_GUI: 'not_run',
      CodeWalker_GUI: 'not_run',
      FiveM_runtime: 'not_run',
    },
  };

  if (manifest.fivemResourceLayout === true) {
    const completeAssets = new Map<string, Uint8Array>();
    for (const p of patchedYfts) completeAssets.set(p.file, p.outputBytes);
    if (!manifest.returnChangedOnly) {
      for (const ytd of assets.filter(a => /\.ytd$/i.test(a.name))) completeAssets.set(ytd.name, ytd.bytes);
    }
    for (const meta of assets.filter(a => /\.meta$/i.test(a.name))) completeAssets.set(meta.name, meta.bytes);
    completeAssets.set(carcolsName, strToU8(outputCarcols));
    completeAssets.set(carvariationsName, strToU8(outputCarvariations));
    if (outputVehiclesMeta) completeAssets.set(outputVehiclesMeta.name, strToU8(outputVehiclesMeta.text));
    const boneNames = [...new Set(reopenedNative.models.flatMap(m => m.nativeLayout.flatMap(c => c.boneNames)))];
    ensureCompleteFiveMMetaFiles(completeAssets, {
      modelName: manifest.activeModel,
      boneNames,
      hasEmergencyLights: true,
      sirenSettingId: manifest.sirenSettingId,
      detectedSirenSlots: finalMappings.map(m => m.targetSiren),
    });
    if (manifest.returnChangedOnly) {
      const resourceName = modelKey.replace(/[^a-z0-9_-]/gi, '_') || 'vehicle';
      return {
        bytes: zipSync(Object.fromEntries(completeAssets), { level: 1 }),
        filename: `${resourceName}_non_els_patch.zip`,
      };
    }
    const packaged = packageFiveMResourceEntries(manifest.activeModel, completeAssets);
    return {
      bytes: zipSync(packaged.entries, { level: 1 }),
      filename: `${packaged.resourceName}_non_els_fivem.zip`,
    };
  }

  archive.set('els-conversion-report.json', strToU8(JSON.stringify(report, null, 2)));
  archive.set('NON_ELS_INSTALL.txt', strToU8(NON_ELS_INSTALL_GUIDE));

  const safeFileBase = modelKey.replace(/[^a-z0-9_-]/gi, '_') || 'vehicle';
  return {
    bytes: zipSync(Object.fromEntries(archive), { level: 0 }),
    filename: `${safeFileBase}_non_els.zip`,
  };
}
