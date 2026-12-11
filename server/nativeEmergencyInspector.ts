import { createHash } from 'node:crypto';
import { computeRsc7SegmentSize, inflateRsc7Stream, rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { readDrawableModelLods } from '../src/utils/rsc7Geometry.ts';
import { rgbColor } from '../src/utils/emergencyLights.ts';
import type { NativeDescriptor } from './nativeUv.ts';

export interface EmergencyAsset { name: string; bytes: Uint8Array }

export interface NativeLight {
  address: number;
  length: number;
  owners: number;
  boneNames: string[];
  color: string;
  volumeColor: string;
  bone: string | null;
  flashiness: number;
  flags: number;
  intensity: number;
}

export interface TextureReport {
  name: string;
  address: number;
  length: number;
  width: number;
  height: number;
  levels: number;
  stride: number;
  format: string;
  payloadHash: string;
  identity: string;
  metadata: string;
}

export interface ModelReport {
  file: string;
  sha256: string;
  skeletonFingerprint: string;
  geometries: number;
  nativeLayout: NativeDescriptor[];
  emergencyLights: NativeLight[];
  textureReferences: Array<{ shaderHash: number; samplerHash: number; texture: string; embeddedAddress: number; diffuseReuse: boolean }>;
  embeddedTextures: TextureReport[];
  vertexBuffers: Array<{ address: number; sha256: string }>;
}

export interface DictionaryReport {
  file: string;
  sha256: string;
  textures: TextureReport[];
}

export interface MetaSettingReport {
  file: string;
  settings: Array<{
    id: number;
    bpm: number;
    timeMultiplier: number;
    lights: Array<{ color: string; sequencer: number; multiples: number; flash: boolean; intensity: number }>;
  }>;
}

export interface NativeReport {
  reader?: string;
  emergencyLightsVersion: number;
  emergencyControlsVersion?: number;
  models: ModelReport[];
  inventories: DictionaryReport[];
  metaSettings?: MetaSettingReport[];
}

interface ParsedBone {
  name: string;
  tag: number;
  index: number;
  parentIndex: number;
  translation: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number | null, number | null, number | null];
}

interface ParsedShaderGroup {
  offset: number;
  pointer: number;
  assignments: NativeDescriptor['assignments'];
  textureReferences: ModelReport['textureReferences'];
  embeddedTextures: TextureReport[];
}

const ensure: (value: unknown, message: string) => asserts value = (value, message) => {
  if (!value) throw new Error(message);
};

const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');

const DIFFUSE_SAMPLER_HASHES = new Set([
  rageJoaat('DiffuseSampler'),
  rageJoaat('TextureSampler'),
  rageJoaat('diffuseTex'),
]);

const KNOWN_RAGE_SHADERS = new Set([
  'vehicle_paint1', 'vehicle_paint1_enveff', 'vehicle_paint2', 'vehicle_paint2_enveff',
  'vehicle_paint3', 'vehicle_paint3_enveff', 'vehicle_paint3_livery', 'vehicle_paint3_lvr',
  'vehicle_paint4', 'vehicle_paint4_emissive', 'vehicle_paint4_enveff', 'vehicle_paint5_enveff',
  'vehicle_paint6', 'vehicle_paint6_enveff', 'vehicle_paint7', 'vehicle_paint7_enveff',
  'vehicle_paint8', 'vehicle_paint9', 'vehicle_vehglass', 'vehicle_vehglass_inner',
  'vehicle_vehglass_crack', 'vehicle_lights', 'vehicle_lights_emissive', 'vehicle_lightsemissive',
  'vehicle_dash_emissive', 'vehicle_dash_emissive_opaque', 'vehicle_emissive_opaque',
  'vehicle_emissive_alpha', 'vehicle_interior', 'vehicle_interior2', 'vehicle_badges',
  'vehicle_decal', 'vehicle_decal2', 'vehicle_licenseplate', 'vehicle_tire', 'vehicle_tire_emissive',
  'vehicle_rim', 'vehicle_mesh', 'vehicle_mesh_enveff', 'vehicle_shuts', 'vehicle_generic',
  'vehicle_chrome', 'vehicle_chrome2', 'vehicle_carbon', 'vehicle_track', 'vehicle_track2',
  'default', 'normal', 'normal_spec', 'normal_diff', 'spec', 'spec_reflect',
  'glass', 'cutout', 'alpha', 'emissive', 'emissivestrong',
].flatMap(name => [rageJoaat(name), rageJoaat(`${name}.sps`)]));

function resolvePointer(low: number, high: number, systemSize: number, totalLen: number): number {
  if (high !== 0) return -1;
  const segment = low >>> 28;
  const offset = low & 0x0fffffff;
  if (segment === 5) return offset < systemSize ? offset : -1;
  if (segment === 6) return systemSize + offset < totalLen ? systemSize + offset : -1;
  return -1;
}

function readAscii(bytes: Uint8Array, offset: number, maxLen: number): string {
  if (offset < 0 || offset >= bytes.length) return '';
  const limit = Math.min(bytes.length, offset + maxLen);
  let end = offset;
  while (end < limit && bytes[end] !== 0) {
    const code = bytes[end];
    if (code < 0x20 || code > 0x7e) return '';
    end++;
  }
  if (end === offset) return '';
  let result = '';
  for (let i = offset; i < end; i++) result += String.fromCharCode(bytes[i]);
  return result;
}

function readCStringUtf8(bytes: Uint8Array, offset: number, maxLen: number): string {
  if (offset < 0 || offset >= bytes.length) return '';
  const limit = Math.min(bytes.length, offset + maxLen);
  let end = offset;
  while (end < limit && bytes[end] !== 0) {
    if (bytes[end] < 0x20 || bytes[end] === 0x7f) return '';
    end++;
  }
  if (end === offset) return '';
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(offset, end));
}

function channelByteSize(typeCode: number): number {
  switch (typeCode) {
    case 1:
    case 2:
    case 8:
    case 9:
    case 10:
      return 4;
    case 3:
    case 5:
      return 8;
    case 6:
      return 12;
    case 7:
      return 16;
    default:
      return 0;
  }
}

function mapTextureFormat(formatCode: number, allowUnknown = false): string | null {
  switch (formatCode) {
    case 0x31545844:
    case 71:
    case 72:
      return 'D3DFMT_DXT1';
    case 0x32545844:
    case 0x33545844:
    case 74:
    case 75:
      return 'D3DFMT_DXT3';
    case 0x34545844:
    case 0x35545844:
    case 0x41545844:
    case 77:
    case 78:
      return 'D3DFMT_DXT5';
    case 0x31495441:
      return 'D3DFMT_ATI1';
    case 0x32495441:
      return 'D3DFMT_ATI2';
    case 0x00374342:
    case 0x20374342:
    case 98:
    case 99:
      return 'D3DFMT_BC7';
    case 21:
      return 'D3DFMT_A8R8G8B8';
    case 22:
      return 'D3DFMT_X8R8G8B8';
    case 28:
      return 'D3DFMT_A8';
    case 29:
      return 'D3DFMT_R3G3B2';
    case 31:
      return 'D3DFMT_A2B10G10R10';
    case 32:
      return 'D3DFMT_A8B8G8R8';
    case 33:
      return 'D3DFMT_X8B8G8R8';
    case 34:
      return 'D3DFMT_G16R16';
    case 35:
      return 'D3DFMT_A2R10G10B10';
    case 36:
      return 'D3DFMT_A16B16G16R16';
    case 50:
      return 'D3DFMT_L8';
    case 51:
      return 'D3DFMT_A8L8';
    case 60:
      return 'D3DFMT_V8U8';
    case 81:
      return 'D3DFMT_L16';
    case 111:
      return 'D3DFMT_R16F';
    case 112:
      return 'D3DFMT_G16R16F';
    case 113:
      return 'D3DFMT_A16B16G16R16F';
    case 114:
      return 'D3DFMT_R32F';
    case 115:
      return 'D3DFMT_G32R32F';
    case 116:
      return 'D3DFMT_A32B32G32R32F';
    case 20:
      return 'D3DFMT_R8G8B8';
    case 23:
      return 'D3DFMT_R5G6B5';
    case 24:
      return 'D3DFMT_X1R5G5B5';
    case 25:
      return 'D3DFMT_A1R5G5B5';
    case 26:
      return 'D3DFMT_A4R4G4B4';
    case 87:
    case 91:
      return 'D3DFMT_A8R8G8B8';
    default:
      return allowUnknown && formatCode !== 0 ? `D3DFMT_${formatCode}` : null;
  }
}

function defaultTextureStride(format: string, width: number): number {
  switch (format) {
    case 'D3DFMT_DXT1':
    case 'D3DFMT_ATI1':
      return Math.max(1, Math.ceil(width / 4) * 2);
    case 'D3DFMT_DXT3':
    case 'D3DFMT_DXT5':
    case 'D3DFMT_ATI2':
    case 'D3DFMT_BC7':
      return width;
    case 'D3DFMT_A8R8G8B8':
    case 'D3DFMT_X8R8G8B8':
    case 'D3DFMT_A8B8G8R8':
    case 'D3DFMT_X8B8G8R8':
    case 'D3DFMT_A2B10G10R10':
    case 'D3DFMT_A2R10G10B10':
    case 'D3DFMT_G16R16':
    case 'D3DFMT_G16R16F':
    case 'D3DFMT_R32F':
      return width * 4;
    case 'D3DFMT_R8G8B8':
      return width * 3;
    case 'D3DFMT_A8L8':
    case 'D3DFMT_R5G6B5':
    case 'D3DFMT_X1R5G5B5':
    case 'D3DFMT_A1R5G5B5':
    case 'D3DFMT_A4R4G4B4':
    case 'D3DFMT_V8U8':
    case 'D3DFMT_L16':
    case 'D3DFMT_R16F':
      return width * 2;
    case 'D3DFMT_A16B16G16R16':
    case 'D3DFMT_A16B16G16R16F':
    case 'D3DFMT_G32R32F':
      return width * 8;
    case 'D3DFMT_A32B32G32R32F':
      return width * 16;
    case 'D3DFMT_L8':
    case 'D3DFMT_A8':
    case 'D3DFMT_R3G3B2':
      return width;
    default:
      return width;
  }
}

function calcTextureDataLength(stride: number, height: number, levels: number, depth = 1): number {
  let fullLength = 0;
  let levelLength = stride * height * Math.max(1, depth);
  for (let i = 0; i < levels; i++) {
    fullLength += levelLength;
    levelLength = Math.floor(levelLength / 4);
  }
  return fullLength;
}

function describeTextureAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  pos: number,
  strict = false
): TextureReport | null {
  if (pos < 0 || pos + 0x80 > systemSize) return null;
  const width = view.getUint16(pos + 0x50, true);
  const height = view.getUint16(pos + 0x52, true);
  const depth = view.getUint16(pos + 0x54, true);
  const rawStride = view.getUint16(pos + 0x56, true);
  const formatCode = view.getUint32(pos + 0x58, true);
  const levels = bytes[pos + 0x5d];

  if (
    depth > 256 ||
    width < 1 || width > 8192 ||
    height < 1 || height > 8192 ||
    levels < 1 || levels > 16
  ) {
    return null;
  }

  const format = mapTextureFormat(formatCode, strict && rawStride > 0);
  if (!format) return null;

  const namePtrLow = view.getUint32(pos + 0x28, true);
  const namePtrHigh = view.getUint32(pos + 0x2c, true);
  const dataPtrLow = view.getUint32(pos + 0x70, true);
  const dataPtrHigh = view.getUint32(pos + 0x74, true);

  const nameOffset = resolvePointer(namePtrLow, namePtrHigh, systemSize, bytes.length);
  const dataOffset = resolvePointer(dataPtrLow, dataPtrHigh, systemSize, bytes.length);
  if (nameOffset < 0 || dataOffset < 0) return null;
  if (strict && (dataPtrLow >>> 28) !== 6 && (dataPtrLow >>> 28) !== 5) return null;

  const name = (strict ? readCStringUtf8(bytes, nameOffset, 256) : readAscii(bytes, nameOffset, 256)).trim();
  if (!name) return null;

  const stride = rawStride > 0 ? rawStride : defaultTextureStride(format, width);
  const length = calcTextureDataLength(stride, height, levels, Math.max(1, depth));
  if (length <= 0 || dataOffset + length > bytes.length) return null;

  const payload = bytes.subarray(dataOffset, dataOffset + length);
  const payloadHash = sha256(payload);
  const headerSlice = bytes.subarray(pos + 0x50, Math.min(systemSize, pos + 0x70));
  const metadata = JSON.stringify({
    name,
    width,
    height,
    depth,
    stride,
    levels,
    format,
    headerHash: sha256(headerSlice),
  });
  const identity = JSON.stringify({ metadata, data: payloadHash });

  return {
    name,
    address: dataPtrLow,
    length,
    width,
    height,
    levels,
    stride,
    format,
    payloadHash,
    identity,
    metadata,
  };
}

function readTextureDictionaryAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  dictOffset: number,
  requireStrict: boolean
): TextureReport[] | null {
  if (dictOffset < 0 || dictOffset + 0x40 > systemSize) return null;
  const count = view.getUint16(dictOffset + 0x38, true);
  const capacity = view.getUint16(dictOffset + 0x3a, true);
  if (count > capacity || count > 4096) return null;
  if (count === 0) return [];
  const listOffset = resolvePointer(
    view.getUint32(dictOffset + 0x30, true),
    view.getUint32(dictOffset + 0x34, true),
    systemSize,
    bytes.length
  );
  if (listOffset < 0 || listOffset + count * 8 > systemSize) return null;

  const textures: TextureReport[] = [];
  for (let i = 0; i < count; i++) {
    const entryPos = resolvePointer(
      view.getUint32(listOffset + i * 8, true),
      view.getUint32(listOffset + i * 8 + 4, true),
      systemSize,
      bytes.length
    );
    const texture = describeTextureAt(bytes, view, systemSize, entryPos, true);
    if (!texture) {
      if (requireStrict) throw new Error(`Incomplete or invalid texture descriptor ${i} in dictionary.`);
      return null;
    }
    textures.push(texture);
  }
  return textures;
}

function readSkeletonBonesAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  skeletonOffset: number
): ParsedBone[] | null {
  if (skeletonOffset < 0 || skeletonOffset + 0x68 > systemSize) return null;
  const bonesPtrLow = view.getUint32(skeletonOffset + 0x20, true);
  const bonesPtrHigh = view.getUint32(skeletonOffset + 0x24, true);
  const bonesCount = view.getUint16(skeletonOffset + 0x5e, true);
  if (bonesPtrHigh !== 0 || (bonesPtrLow >>> 28) !== 5 || bonesCount < 1 || bonesCount > 256) return null;
  const bonesOffset = bonesPtrLow & 0x0fffffff;
  if (bonesOffset <= 0 || bonesOffset + bonesCount * 0x50 > systemSize) return null;
  return parseBoneTable(bytes, view, systemSize, bonesOffset, bonesCount);
}

function parseBoneAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  pos: number,
  index: number,
  fromExplicitTable = false
): ParsedBone | null {
  if (pos < 0 || pos + 0x48 > systemSize) return null;
  const namePtrLow = view.getUint32(pos + 0x38, true);
  const namePtrHigh = view.getUint32(pos + 0x3c, true);
  if (namePtrHigh !== 0 || (namePtrLow >>> 28) !== 5) return null;
  const nameOffset = namePtrLow & 0x0fffffff;
  if (nameOffset <= 0 || nameOffset >= systemSize - 1) return null;

  const boneName = (fromExplicitTable ? readCStringUtf8(bytes, nameOffset, 128) : readAscii(bytes, nameOffset, 64)).trim();
  if (!boneName) return null;
  if (!fromExplicitTable && (boneName.length < 2 || !/^[a-zA-Z0-9_][a-zA-Z0-9_.\-\s]{1,58}$/.test(boneName))) return null;

  const qx = view.getFloat32(pos + 0x00, true);
  const qy = view.getFloat32(pos + 0x04, true);
  const qz = view.getFloat32(pos + 0x08, true);
  const qw = view.getFloat32(pos + 0x0c, true);
  const tx = view.getFloat32(pos + 0x10, true);
  const ty = view.getFloat32(pos + 0x14, true);
  const tz = view.getFloat32(pos + 0x18, true);
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz) || Math.abs(tx) > 500 || Math.abs(ty) > 500 || Math.abs(tz) > 500) {
    return null;
  }

  const nextSibling = view.getInt16(pos + 0x30, true);
  const parentIndex = view.getInt16(pos + 0x32, true);
  if (parentIndex < -1 || parentIndex > 512 || nextSibling < -1 || nextSibling > 512) return null;

  const sx = view.getFloat32(pos + 0x20, true);
  const sy = view.getFloat32(pos + 0x24, true);
  const sz = view.getFloat32(pos + 0x28, true);
  const tag = view.getUint16(pos + 0x44, true);

  return {
    name: boneName,
    tag,
    index,
    parentIndex,
    translation: [tx, ty, tz],
    rotation: Number.isFinite(qx) && Number.isFinite(qy) && Number.isFinite(qz) && Number.isFinite(qw) ? [qx, qy, qz, qw] : [0, 0, 0, 1],
    scale: [Number.isFinite(sx) ? sx : null, Number.isFinite(sy) ? sy : null, Number.isFinite(sz) ? sz : null],
  };
}

function parseBoneTable(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  bonesOffset: number,
  bonesCount: number
): ParsedBone[] | null {
  const result: ParsedBone[] = [];
  for (let k = 0; k < bonesCount; k++) {
    const bone = parseBoneAt(bytes, view, systemSize, bonesOffset + k * 0x50, k, true);
    if (!bone) return null;
    result.push(bone);
  }
  return result;
}

function extractPrimarySkeleton(bytes: Uint8Array, view: DataView, systemSize: number): ParsedBone[] {
  for (let sPos = 0; sPos < systemSize - 0x68; sPos += 4) {
    const parsed = readSkeletonBonesAt(bytes, view, systemSize, sPos);
    if (parsed && parsed.length >= 2) return parsed;
  }
  let best: ParsedBone[] = [];
  const visited = new Set<number>();
  for (let pos = 0; pos < systemSize - 0x50; pos += 4) {
    if (visited.has(pos)) continue;
    const first = parseBoneAt(bytes, view, systemSize, pos, 0);
    if (!first) continue;
    visited.add(pos);
    const table: ParsedBone[] = [first];
    for (let k = 1; k < 256; k++) {
      const next = pos + k * 0x50;
      if (next + 0x48 > systemSize) break;
      const bone = parseBoneAt(bytes, view, systemSize, next, k);
      if (!bone) break;
      visited.add(next);
      table.push(bone);
    }
    if (table.length > best.length) best = table;
  }
  return best;
}

function readTextureNameFromStruct(bytes: Uint8Array, view: DataView, systemSize: number, texStructOffset: number): string {
  if (texStructOffset <= 0 || texStructOffset + 0x28 > systemSize) return '';
  const candidateOffsets = [0x28, 0x20, 0x30, 0x18, 0x38, 0x10, 0x40, 0x48];
  for (const off of candidateOffsets) {
    if (texStructOffset + off + 8 > systemSize) continue;
    const ptrLow = view.getUint32(texStructOffset + off, true);
    const ptrHigh = view.getUint32(texStructOffset + off + 4, true);
    if (ptrHigh !== 0 || (ptrLow >>> 28) !== 5) continue;
    const strOffset = ptrLow & 0x0fffffff;
    if (strOffset <= 0 || strOffset >= systemSize - 2) continue;
    const str = readAscii(bytes, strOffset, 128).trim();
    if (str && /^[a-zA-Z0-9_.\-\s@#/]+$/.test(str)) {
      return str.replace(/^pack:\//i, '').replace(/\.(dds|png|tga|tif|bmp)$/i, '').trim();
    }
  }
  return '';
}

function parseShaderGroupAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  pos: number
): ParsedShaderGroup | null {
  if (pos < 0 || pos + 0x20 > systemSize) return null;
  const shadersPtrLow = view.getUint32(pos + 0x10, true);
  const shadersPtrHigh = view.getUint32(pos + 0x14, true);
  const count = view.getUint16(pos + 0x18, true);
  const cap = view.getUint16(pos + 0x1a, true);
  if (shadersPtrHigh !== 0 || (shadersPtrLow >>> 28) !== 5 || count < 1 || count > 512 || cap < count || cap > 512) {
    return null;
  }
  const shadersArrOffset = shadersPtrLow & 0x0fffffff;
  if (shadersArrOffset <= 0 || shadersArrOffset + count * 8 > systemSize) return null;

  // Read optional shader-local TextureDictionary at +0x08.
  const texDictPtrLow = view.getUint32(pos + 0x08, true);
  const texDictPtrHigh = view.getUint32(pos + 0x0c, true);
  const texDictOffset = resolvePointer(texDictPtrLow, texDictPtrHigh, systemSize, bytes.length);
  const dictTextures = texDictOffset >= 0 ? (readTextureDictionaryAt(bytes, view, systemSize, texDictOffset, false) || []) : [];

  const embeddedByAddress = new Map<number, TextureReport>();
  for (const tex of dictTextures) embeddedByAddress.set(tex.address, tex);

  const resolveEmbeddedAddress = (texOffset: number, texName: string): number => {
    const direct = describeTextureAt(bytes, view, systemSize, texOffset, true);
    if (direct) {
      embeddedByAddress.set(direct.address, direct);
      return direct.address;
    }
    const matches = dictTextures.filter(t => t.name.toLowerCase() === texName.toLowerCase());
    if (matches.length > 1) throw new Error(`Ambiguous shader-local embedded texture: ${texName}`);
    return matches[0]?.address ?? 0;
  };

  const assignments: NativeDescriptor['assignments'] = [];
  const textureReferences: ModelReport['textureReferences'] = [];

  for (let sIdx = 0; sIdx < count; sIdx++) {
    const sPtrLow = view.getUint32(shadersArrOffset + sIdx * 8, true);
    const sPtrHigh = view.getUint32(shadersArrOffset + sIdx * 8 + 4, true);
    if (sPtrHigh !== 0 || (sPtrLow >>> 28) !== 5) return null;
    const sOffset = sPtrLow & 0x0fffffff;
    if (sOffset <= 0 || sOffset + 32 > systemSize) return null;

    const paramsPtrLow = view.getUint32(sOffset + 0x00, true);
    const paramsPtrHigh = view.getUint32(sOffset + 0x04, true);
    const nameHash = view.getUint32(sOffset + 0x08, true);
    const paramCount = bytes[sOffset + 0x10];
    const fileNameHash = view.getUint32(sOffset + 0x18, true);

    if (paramCount === 0 && !KNOWN_RAGE_SHADERS.has(nameHash) && !KNOWN_RAGE_SHADERS.has(fileNameHash)) {
      return null;
    }
    if (paramsPtrHigh !== 0 || (paramCount > 0 && (paramsPtrLow >>> 28) !== 5) || paramCount > 128) {
      return null;
    }

    const paramsOffset = paramsPtrLow & 0x0fffffff;
    let vectorDataSize = 0;
    if (paramCount > 0) {
      if (paramsOffset <= 0 || paramsOffset + paramCount * 16 > systemSize) return null;
      for (let p = 0; p < paramCount; p++) vectorDataSize += bytes[paramsOffset + p * 16] * 16;
      const hashesOffset = paramsOffset + paramCount * 16 + vectorDataSize;
      if (hashesOffset + paramCount * 4 > systemSize) return null;
    }

    const hashesOffset = paramsOffset + paramCount * 16 + vectorDataSize;
    const shaderHash = fileNameHash || nameHash;
    const textures: Array<{ samplerHash: number; texture: string; embeddedAddress: number }> = [];

    for (let p = 0; p < paramCount; p++) {
      const pPos = paramsOffset + p * 16;
      const dataType = bytes[pPos];
      const dPtrLow = view.getUint32(pPos + 8, true);
      const dPtrHigh = view.getUint32(pPos + 12, true);
      const samplerHash = view.getUint32(hashesOffset + p * 4, true);

      if (dataType === 0 && dPtrHigh === 0 && (dPtrLow >>> 28) === 5) {
        const texOffset = dPtrLow & 0x0fffffff;
        const direct = describeTextureAt(bytes, view, systemSize, texOffset, true);
        const texName = direct ? direct.name : readTextureNameFromStruct(bytes, view, systemSize, texOffset);
        if (!texName) continue;
        const embeddedAddress = direct ? (embeddedByAddress.set(direct.address, direct), direct.address) : resolveEmbeddedAddress(texOffset, texName);
        textures.push({ samplerHash, texture: texName, embeddedAddress });
      }
    }

    assignments.push({ index: sIdx, shaderHash, textures });
    for (const tex of textures) {
      const diffuseReuse = textures.some(other =>
        DIFFUSE_SAMPLER_HASHES.has(other.samplerHash)
        && other.texture.toLowerCase() === tex.texture.toLowerCase()
        && other.embeddedAddress === tex.embeddedAddress
      );
      textureReferences.push({
        shaderHash,
        samplerHash: tex.samplerHash,
        texture: tex.texture,
        embeddedAddress: tex.embeddedAddress,
        diffuseReuse,
      });
    }
  }

  return {
    offset: pos,
    pointer: (0x50000000 | pos) >>> 0,
    assignments,
    textureReferences,
    embeddedTextures: [...embeddedByAddress.values()],
  };
}

interface ParsedGeometryDescriptor {
  geometryPtr: number;
  vertexBufferPtr: number;
  dataAddresses: number[];
  vDataOffset: number;
  vertices: number;
  stride: number;
  channels: Array<{ channel: number; offset: number; type: number }>;
  indicesPtr: number;
  iDataOffset: number;
  indexCount: number;
  boneIdsOffset: number;
  boneIdsCount: number;
}

function parseGeometryDescriptorAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  geomPtrLow: number
): ParsedGeometryDescriptor | null {
  const pos = geomPtrLow & 0x0fffffff;
  if (pos < 0 || pos + 144 > systemSize) return null;
  const vbPtrLow = view.getUint32(pos + 0x18, true);
  const vbPtrHigh = view.getUint32(pos + 0x1c, true);
  const ibPtrLow = view.getUint32(pos + 0x38, true);
  const ibPtrHigh = view.getUint32(pos + 0x3c, true);
  if (vbPtrHigh !== 0 || ibPtrHigh !== 0 || (vbPtrLow >>> 28) !== 5 || (ibPtrLow >>> 28) !== 5) return null;

  const indicesCount = view.getUint32(pos + 0x58, true);
  const trianglesCount = view.getUint32(pos + 0x5c, true);
  const verticesCount16 = view.getUint16(pos + 0x60, true);
  const geomStride = view.getUint16(pos + 0x70, true);
  if (
    indicesCount < 3 ||
    indicesCount % 3 !== 0 ||
    (trianglesCount !== 0 && indicesCount !== trianglesCount * 3) ||
    (geomStride !== 0 && (geomStride < 12 || geomStride > 160))
  ) {
    return null;
  }

  const vbOffset = vbPtrLow & 0x0fffffff;
  const ibOffset = ibPtrLow & 0x0fffffff;
  if (vbOffset + 0x40 > bytes.length || ibOffset + 0x20 > bytes.length) return null;

  const stride = view.getUint16(vbOffset + 0x08, true);
  const vbVertCount = view.getUint32(vbOffset + 0x18, true);
  const dataPtr1Low = view.getUint32(vbOffset + 0x10, true);
  const dataPtr1High = view.getUint32(vbOffset + 0x14, true);
  const dataPtr2Low = view.getUint32(vbOffset + 0x20, true);
  const dataPtr2High = view.getUint32(vbOffset + 0x24, true);
  const fvfPtrLow = view.getUint32(vbOffset + 0x30, true);
  const fvfPtrHigh = view.getUint32(vbOffset + 0x34, true);

  if (stride < 12 || stride > 160 || (geomStride !== 0 && stride !== geomStride)) return null;
  const vertices = vbVertCount > 0 ? vbVertCount : verticesCount16;
  if (
    vertices < 3 ||
    vertices > 1000000 ||
    (verticesCount16 !== 0 && verticesCount16 !== 0xffff && (vertices & 0xffff) !== verticesCount16)
  ) {
    return null;
  }

  const dataAddresses: number[] = [];
  let vDataOffset = -1;
  for (const [low, high] of [[dataPtr1Low, dataPtr1High], [dataPtr2Low, dataPtr2High]] as const) {
    if (low === 0 && high === 0) continue;
    const resolved = resolvePointer(low, high, systemSize, bytes.length);
    if (resolved < 0 || resolved + vertices * stride > bytes.length) return null;
    if (vDataOffset < 0) vDataOffset = resolved;
    if (!dataAddresses.includes(low)) dataAddresses.push(low);
  }
  if (vDataOffset < 0 || !dataAddresses.length) return null;

  if (view.getUint32(ibOffset + 0x08, true) !== indicesCount) return null;
  const ibDataPtrLow = view.getUint32(ibOffset + 0x10, true);
  const ibDataPtrHigh = view.getUint32(ibOffset + 0x14, true);
  const iDataOffset = resolvePointer(ibDataPtrLow, ibDataPtrHigh, systemSize, bytes.length);
  if (iDataOffset < 0 || iDataOffset + indicesCount * 2 > bytes.length) return null;

  const fvfOffset = resolvePointer(fvfPtrLow, fvfPtrHigh, systemSize, bytes.length);
  if (fvfOffset < 0 || fvfOffset + 16 > bytes.length) return null;
  if (view.getUint16(fvfOffset + 4, true) !== stride) return null;

  const fvfFlags = view.getUint32(fvfOffset, true);
  const sizesLow = view.getUint32(fvfOffset + 8, true);
  const sizesHigh = view.getUint32(fvfOffset + 12, true);
  const sizesBig = (BigInt(sizesHigh) << 32n) | BigInt(sizesLow >>> 0);
  const channels: Array<{ channel: number; offset: number; type: number }> = [];
  let running = 0;
  for (let ch = 0; ch < 16; ch++) {
    if ((fvfFlags & (1 << ch)) === 0) continue;
    const type = Number((sizesBig >> BigInt(ch * 4)) & 0xfn);
    const size = channelByteSize(type);
    channels.push({ channel: ch, offset: running, type });
    running += size;
  }
  if (running !== stride) return null;

  const boneIdsPtrLow = view.getUint32(pos + 0x68, true);
  const boneIdsPtrHigh = view.getUint32(pos + 0x6c, true);
  const boneIdsCount = view.getUint16(pos + 0x72, true);
  const boneIdsOffset = resolvePointer(boneIdsPtrLow, boneIdsPtrHigh, systemSize, bytes.length);

  return {
    geometryPtr: geomPtrLow,
    vertexBufferPtr: vbPtrLow,
    dataAddresses,
    vDataOffset,
    vertices,
    stride,
    channels,
    indicesPtr: ibDataPtrLow,
    iDataOffset,
    indexCount: indicesCount,
    boneIdsOffset,
    boneIdsCount,
  };
}

function resolveUsedBoneNames(
  bytes: Uint8Array,
  view: DataView,
  geom: ParsedGeometryDescriptor,
  modelBoneIndex: number,
  bones: ParsedBone[]
): string[] {
  const maxBones = Math.max(1, bones.length);
  let palette: Uint16Array | null = null;
  if (geom.boneIdsOffset >= 0 && geom.boneIdsCount > 0 && geom.boneIdsOffset + geom.boneIdsCount <= bytes.length) {
    let useUint16 = false;
    if (geom.boneIdsOffset + geom.boneIdsCount * 2 <= bytes.length) {
      let allValid = true;
      let allHighZero = true;
      for (let k = 0; k < geom.boneIdsCount; k++) {
        const value = view.getUint16(geom.boneIdsOffset + k * 2, true);
        if (value >= maxBones) { allValid = false; break; }
        if (bytes[geom.boneIdsOffset + k * 2 + 1] !== 0) allHighZero = false;
      }
      if (allValid && allHighZero && (geom.boneIdsCount === 1 || (bytes[geom.boneIdsOffset + 1] === 0 && bytes[geom.boneIdsOffset + 2] > 0))) {
        useUint16 = true;
      }
    }
    palette = new Uint16Array(geom.boneIdsCount);
    for (let k = 0; k < geom.boneIdsCount; k++) {
      const raw = useUint16 ? view.getUint16(geom.boneIdsOffset + k * 2, true) : bytes[geom.boneIdsOffset + k];
      palette[k] = raw < maxBones ? raw : 0;
    }
  }

  const blendIdxChannel = geom.channels.find(ch => ch.channel === 2);
  const blendWtChannel = geom.channels.find(ch => ch.channel === 1);
  const used = new Set<number>();

  if (palette && palette.length === 1) {
    used.add(palette[0]);
  } else if (blendIdxChannel && blendIdxChannel.offset + 4 <= geom.stride) {
    const visitedVertices = new Uint8Array(geom.vertices);
    const maxPalette = palette ? palette.length : maxBones;
    for (let i = 0; i < geom.indexCount; i++) {
      const vertex = view.getUint16(geom.iDataOffset + i * 2, true);
      if (vertex >= geom.vertices || visitedVertices[vertex]) continue;
      visitedVertices[vertex] = 1;
      const base = geom.vDataOffset + vertex * geom.stride;
      const idx0 = bytes[base + blendIdxChannel.offset];
      const idx1 = bytes[base + blendIdxChannel.offset + 1];
      const idx2 = bytes[base + blendIdxChannel.offset + 2];
      const idx3 = bytes[base + blendIdxChannel.offset + 3];
      let paletteIdx = idx0 < maxPalette ? idx0 : 0;
      const onlyLane0 = idx0 > 0 && idx0 < maxPalette && idx1 === 0 && idx2 === 0 && idx3 === 0;
      const allSame = idx0 < maxPalette && idx0 === idx1 && idx0 === idx2 && idx0 === idx3;
      if (!onlyLane0 && !allSame && blendWtChannel && blendWtChannel.offset + 4 <= geom.stride) {
        let bestWeight = -1;
        for (let lane = 0; lane < 4; lane++) {
          const w = bytes[base + blendWtChannel.offset + lane];
          const cand = bytes[base + blendIdxChannel.offset + lane];
          if (w > bestWeight && cand < maxPalette) {
            bestWeight = w;
            paletteIdx = cand;
          }
        }
      } else if (paletteIdx >= maxPalette) {
        for (let lane = 1; lane < 4; lane++) {
          const cand = bytes[base + blendIdxChannel.offset + lane];
          if (cand < maxPalette) { paletteIdx = cand; break; }
        }
      }
      const boneIdx = palette ? palette[paletteIdx < palette.length ? paletteIdx : 0] : paletteIdx;
      used.add(boneIdx < maxBones ? boneIdx : modelBoneIndex);
    }
  } else {
    used.add(modelBoneIndex);
  }

  if (!used.size) used.add(modelBoneIndex);
  return [...used].sort((a, b) => a - b).map(idx => bones[idx]?.name ?? `bone_${idx}`);
}

function readLightAttributesListAt(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  listHeaderOffset: number
): Array<{ address: number; offset: number; boneId: number; color: string; volumeColor: string; flashiness: number; flags: number; intensity: number }> {
  if (listHeaderOffset < 0 || listHeaderOffset + 12 > systemSize) return [];
  const ptrLow = view.getUint32(listHeaderOffset, true);
  const ptrHigh = view.getUint32(listHeaderOffset + 4, true);
  const count = view.getUint16(listHeaderOffset + 8, true);
  const capacity = view.getUint16(listHeaderOffset + 10, true);
  if (ptrHigh !== 0 || (ptrLow >>> 28) !== 5 || count < 1 || count > 512 || capacity < count || capacity > 512) return [];
  const dataOffset = ptrLow & 0x0fffffff;
  if (dataOffset <= 0 || dataOffset + count * 168 > systemSize) return [];

  const results: Array<{ address: number; offset: number; boneId: number; color: string; volumeColor: string; flashiness: number; flags: number; intensity: number }> = [];
  for (let i = 0; i < count; i++) {
    const at = dataOffset + i * 168;
    const px = view.getFloat32(at + 0x08, true);
    const py = view.getFloat32(at + 0x0c, true);
    const pz = view.getFloat32(at + 0x10, true);
    const intensity = view.getFloat32(at + 0x1c, true);
    const type = bytes[at + 0x26];
    if (
      !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) ||
      Math.abs(px) > 1000 || Math.abs(py) > 1000 || Math.abs(pz) > 1000 ||
      !Number.isFinite(intensity) || intensity < 0 || intensity > 10000 ||
      type > 8
    ) {
      return [];
    }
    const r = bytes[at + 0x18], g = bytes[at + 0x19], b = bytes[at + 0x1a];
    const flashiness = bytes[at + 0x1b];
    const flags = view.getUint32(at + 0x20, true);
    const boneId = view.getUint16(at + 0x24, true);
    const vr = bytes[at + 0x54], vg = bytes[at + 0x55], vb = bytes[at + 0x56];
    results.push({
      address: (0x50000000 | at) >>> 0,
      offset: at,
      boneId,
      color: rgbColor(r, g, b),
      volumeColor: rgbColor(vr, vg, vb),
      flashiness,
      flags,
      intensity,
    });
  }
  return results;
}

async function decompressRsc7Asset(asset: EmergencyAsset, isYft: boolean): Promise<{ bytes: Uint8Array; view: DataView; systemSize: number }> {
  ensure(asset.bytes.length > 16, `Incomplete RSC7 header: ${asset.name}`);
  const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
  ensure(header.getUint32(0, true) === 0x37435352 && (!isYft || header.getUint32(4, true) === 162), `Invalid or unsupported PC RSC7 header: ${asset.name}`);
  const systemSize = computeRsc7SegmentSize(header.getUint32(8, true));
  const graphicsSize = computeRsc7SegmentSize(header.getUint32(12, true));
  const totalSize = systemSize + graphicsSize;
  const maxBudget = (isYft ? 128 : 512) * 1024 * 1024;
  ensure(totalSize > 0 && totalSize <= maxBudget, `Native resource exceeds its complete-resource budget: ${asset.name}`);
  const inflated = await inflateRsc7Stream(asset.bytes, totalSize, maxBudget);
  ensure(inflated?.length === totalSize, `Original resource is incomplete: ${asset.name}`);
  const bytes = inflated.slice();
  return { bytes, view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), systemSize };
}

export async function inspectDictionaryBuiltin(asset: EmergencyAsset): Promise<DictionaryReport> {
  const { bytes, view, systemSize } = await decompressRsc7Asset(asset, false);
  const textures = readTextureDictionaryAt(bytes, view, systemSize, 0, true);
  ensure(textures, `Cannot independently open original YTD: ${asset.name}`);
  const seen = new Set<string>();
  for (const texture of textures) {
    const key = texture.name.toLowerCase();
    ensure(!seen.has(key), `Incomplete or ambiguous original dictionary: ${asset.name}`);
    seen.add(key);
  }
  return { file: asset.name, sha256: sha256(asset.bytes), textures };
}

export async function inspectModelBuiltin(asset: EmergencyAsset): Promise<ModelReport> {
  const { bytes, view, systemSize } = await decompressRsc7Asset(asset, true);
  const primaryBones = extractPrimarySkeleton(bytes, view, systemSize);
  const skeletonFingerprint = sha256(JSON.stringify(primaryBones));

  // Discover all valid grmModel blocks.
  interface DiscoveredModel {
    offset: number;
    shaderMapPtrLow: number;
    modelBoneIndex: number;
    slots: Array<{ slot: number; shaderIndex: number; geom: ParsedGeometryDescriptor }>;
  }
  const modelsByOffset = new Map<number, DiscoveredModel>();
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
    ) {
      continue;
    }
    const geomsArrOffset = geomsPtrLow & 0x0fffffff;
    const shaderMapOffset = shaderMapPtrLow & 0x0fffffff;
    if (
      geomsArrOffset <= 0 || geomsArrOffset + geomCount * 8 > systemSize ||
      shaderMapOffset <= 0 || shaderMapOffset + geomCount * 2 > systemSize
    ) {
      continue;
    }

    const rawBoneIdx = mPos + 0x2c <= systemSize ? view.getUint16(mPos + 0x2a, true) : 0;
    const modelBoneIndex = primaryBones.length > 0 && rawBoneIdx < primaryBones.length ? rawBoneIdx : 0;
    const slots: DiscoveredModel['slots'] = [];
    let valid = true;
    for (let slot = 0; slot < geomCount; slot++) {
      const gPtrLow = view.getUint32(geomsArrOffset + slot * 8, true);
      const gPtrHigh = view.getUint32(geomsArrOffset + slot * 8 + 4, true);
      const shaderIndex = view.getUint16(shaderMapOffset + slot * 2, true);
      if (gPtrHigh !== 0 || (gPtrLow >>> 28) !== 5 || shaderIndex >= 512) { valid = false; break; }
      const geom = parseGeometryDescriptorAt(bytes, view, systemSize, gPtrLow);
      if (geom) slots.push({ slot, shaderIndex, geom });
    }
    if (valid && slots.length > 0 && slots.length >= Math.floor(geomCount * 0.6)) {
      modelsByOffset.set(mPos, { offset: mPos, shaderMapPtrLow, modelBoneIndex, slots });
    }
  }

  // Discover DrawableBase structures and their ShaderGroups & Skeletons.
  const lodGroups = readDrawableModelLods(view, systemSize, new Set(modelsByOffset.keys()));
  const drawableOffsets = [...new Set(lodGroups.map(group => group.drawableOffset))];
  const fragRootDrawableOffset = resolvePointer(view.getUint32(0x30, true), view.getUint32(0x34, true), systemSize, bytes.length);
  if (fragRootDrawableOffset >= 0 && fragRootDrawableOffset + 0xa8 <= systemSize && !drawableOffsets.includes(fragRootDrawableOffset)) {
    const sgOff = resolvePointer(view.getUint32(fragRootDrawableOffset + 0x10, true), view.getUint32(fragRootDrawableOffset + 0x14, true), systemSize, bytes.length);
    if (sgOff >= 0 && parseShaderGroupAt(bytes, view, systemSize, sgOff)) {
      drawableOffsets.unshift(fragRootDrawableOffset);
    }
  }

  const shaderGroupsByOffset = new Map<number, ParsedShaderGroup>();
  const drawableShaderGroup = new Map<number, ParsedShaderGroup>();
  const drawableSkeleton = new Map<number, ParsedBone[]>();

  for (const dOff of drawableOffsets) {
    const sgOff = resolvePointer(view.getUint32(dOff + 0x10, true), view.getUint32(dOff + 0x14, true), systemSize, bytes.length);
    if (sgOff >= 0) {
      let group = shaderGroupsByOffset.get(sgOff);
      if (!group) {
        group = parseShaderGroupAt(bytes, view, systemSize, sgOff) || undefined;
        if (group) shaderGroupsByOffset.set(sgOff, group);
      }
      if (group) drawableShaderGroup.set(dOff, group);
    }
    const skelOff = resolvePointer(view.getUint32(dOff + 0x18, true), view.getUint32(dOff + 0x1c, true), systemSize, bytes.length);
    if (skelOff >= 0) {
      const skelBones = readSkeletonBonesAt(bytes, view, systemSize, skelOff);
      if (skelBones) drawableSkeleton.set(dOff, skelBones);
    }
  }

  // Fallback for minimal fixtures without a DrawableBase wrapper: scan for the best grmShaderGroup.
  let rootShaderGroup: ParsedShaderGroup | undefined =
    (fragRootDrawableOffset >= 0 ? drawableShaderGroup.get(fragRootDrawableOffset) : undefined) ||
    [...shaderGroupsByOffset.values()].sort((a, b) => b.assignments.length - a.assignments.length)[0];

  if (!rootShaderGroup) {
    let bestGroup: ParsedShaderGroup | undefined;
    for (let pos = 0; pos < Math.min(systemSize, bytes.length) - 0x20; pos += 4) {
      const candidate = parseShaderGroupAt(bytes, view, systemSize, pos);
      if (candidate && (!bestGroup || candidate.assignments.length > bestGroup.assignments.length)) {
        bestGroup = candidate;
      }
    }
    if (bestGroup) {
      shaderGroupsByOffset.set(bestGroup.offset, bestGroup);
      rootShaderGroup = bestGroup;
    }
  }

  const modelToDrawable = new Map<number, number>();
  for (const group of lodGroups) {
    for (const modelOffset of group.modelOffsets) {
      if (!modelToDrawable.has(modelOffset)) modelToDrawable.set(modelOffset, group.drawableOffset);
    }
  }

  const nativeLayout: NativeDescriptor[] = [];
  const seenDescriptorIds = new Set<string>();
  const vertexBuffersByAddress = new Map<number, string>();

  const orderedModels = drawableOffsets.length
    ? [
        ...new Set([
          ...lodGroups.flatMap(g => g.modelOffsets),
          ...modelsByOffset.keys(),
        ]),
      ]
    : [...modelsByOffset.keys()];

  for (const modelOffset of orderedModels) {
    const model = modelsByOffset.get(modelOffset);
    if (!model) continue;
    const dOff = modelToDrawable.get(modelOffset);
    const group = (dOff !== undefined ? drawableShaderGroup.get(dOff) : undefined) || rootShaderGroup;
    const bones = (dOff !== undefined ? drawableSkeleton.get(dOff) : undefined) || primaryBones;
    if (!group) continue;

    for (const { slot, shaderIndex, geom } of model.slots) {
      const id = `${model.shaderMapPtrLow.toString(16)}:${slot}`;
      if (seenDescriptorIds.has(id)) continue;
      seenDescriptorIds.add(id);

      const boneNames = resolveUsedBoneNames(bytes, view, geom, model.modelBoneIndex, bones);
      const bone = bones[model.modelBoneIndex]?.name ?? `bone_${model.modelBoneIndex}`;

      nativeLayout.push({
        id,
        drawable: group.pointer,
        geometry: geom.geometryPtr,
        shaderMapping: model.shaderMapPtrLow,
        slot,
        shaderIndex,
        bone,
        boneNames,
        vertexBuffer: geom.vertexBufferPtr,
        dataAddresses: geom.dataAddresses,
        vertices: geom.vertices,
        stride: geom.stride,
        channels: geom.channels,
        indices: geom.indicesPtr,
        indexCount: geom.indexCount,
        assignments: group.assignments,
      });

      for (const addr of geom.dataAddresses) {
        if (!vertexBuffersByAddress.has(addr)) {
          const at = resolvePointer(addr, 0, systemSize, bytes.length);
          if (at >= 0 && at + geom.vertices * geom.stride <= bytes.length) {
            vertexBuffersByAddress.set(addr, sha256(bytes.subarray(at, at + geom.vertices * geom.stride)));
          }
        }
      }
    }
  }

  // Collect all textureReferences and embeddedTextures across discovered ShaderGroups.
  const textureReferences: ModelReport['textureReferences'] = [];
  const embeddedByAddress = new Map<number, TextureReport>();
  for (const group of shaderGroupsByOffset.values()) {
    textureReferences.push(...group.textureReferences);
    for (const tex of group.embeddedTextures) embeddedByAddress.set(tex.address, tex);
  }

  // Collect native LightAttributes from FragType (+0xF0) and every Drawable (+0xB0).
  const rawLights: Array<{
    light: ReturnType<typeof readLightAttributesListAt>[number];
    bones: ParsedBone[];
  }> = [];
  for (const light of readLightAttributesListAt(bytes, view, systemSize, 0xf0)) {
    rawLights.push({ light, bones: primaryBones });
  }
  for (const dOff of drawableOffsets) {
    const bones = drawableSkeleton.get(dOff) || primaryBones;
    for (const light of readLightAttributesListAt(bytes, view, systemSize, dOff + 0xb0)) {
      rawLights.push({ light, bones });
    }
  }

  const lightsByAddress = new Map<number, Array<{ light: ReturnType<typeof readLightAttributesListAt>[number]; bones: ParsedBone[] }>>();
  for (const entry of rawLights) {
    const existing = lightsByAddress.get(entry.light.address) || [];
    existing.push(entry);
    lightsByAddress.set(entry.light.address, existing);
  }

  const emergencyLights: NativeLight[] = [];
  for (const [address, entries] of lightsByAddress) {
    const first = entries[0];
    const resolveBoneByTag = (bones: ParsedBone[], tag: number): string | null => {
      const matches = bones.filter(b => b.tag === tag);
      return matches.length === 1 ? matches[0].name : null;
    };
    const bone = resolveBoneByTag(first.bones, first.light.boneId);
    const boneNames = [...new Set(entries.map(e => resolveBoneByTag(e.bones, e.light.boneId)).filter((n): n is string => Boolean(n)))];
    emergencyLights.push({
      address,
      length: 168,
      owners: entries.length,
      boneNames,
      color: first.light.color,
      volumeColor: first.light.volumeColor,
      bone,
      flashiness: first.light.flashiness,
      flags: first.light.flags,
      intensity: first.light.intensity,
    });
  }

  const distinctGeometries = new Set(nativeLayout.map(c => c.geometry).filter(Boolean)).size;

  return {
    file: asset.name,
    sha256: sha256(asset.bytes),
    skeletonFingerprint,
    geometries: distinctGeometries,
    nativeLayout,
    emergencyLights,
    textureReferences,
    embeddedTextures: [...embeddedByAddress.values()],
    vertexBuffers: [...vertexBuffersByAddress.entries()].map(([address, hash]) => ({ address, sha256: hash })),
  };
}

interface SimpleXmlNode {
  name: string;
  attrs: Map<string, string>;
  children: SimpleXmlNode[];
}

function parseIndependentMetaXml(text: string): SimpleXmlNode {
  ensure(text.length <= 2 * 1024 * 1024 && !/<!DOCTYPE|<!ENTITY/i.test(text), 'META exceeds independent reader budget or uses unsupported DTD.');
  const root: SimpleXmlNode = { name: '', attrs: new Map(), children: [] };
  const stack = [root];
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
  let end = 0;
  let match: RegExpExecArray | null;
  let nodes = 0;
  while ((match = tokens.exec(text))) {
    ensure(match.index === end, 'Malformed META XML.');
    const token = match[0];
    end = tokens.lastIndex;
    if (token.startsWith('<!--') || token.startsWith('<?') || !token.startsWith('<') || token.startsWith('<![CDATA[')) continue;
    const close = /^<\/([\w:.-]+)\s*>$/.exec(token);
    if (close) {
      ensure(stack.length >= 2 && stack.pop()!.name === close[1], 'Malformed META XML closing tag.');
      continue;
    }
    const tag = /^<([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?)>$/.exec(token);
    ensure(tag && ++nodes <= 250000 && stack.length <= 64, 'Malformed or excessive META XML.');
    const node: SimpleXmlNode = { name: tag[1], attrs: new Map(), children: [] };
    const attrRe = /\s+([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
    let attr: RegExpExecArray | null;
    while ((attr = attrRe.exec(tag[2]))) node.attrs.set(attr[1], attr[3]);
    stack[stack.length - 1].children.push(node);
    if (!tag[3]) stack.push(node);
  }
  ensure(end === text.length && stack.length === 1 && root.children.length === 1, 'Malformed META XML document.');
  return root.children[0];
}

function parseMetaUint32(raw?: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (/^0x[\da-f]+$/i.test(trimmed)) return parseInt(trimmed.slice(2), 16) >>> 0;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return 0;
  return parsed >>> 0;
}

export function inspectMetaSettingsBuiltin(asset: EmergencyAsset): MetaSettingReport {
  ensure(asset.bytes.length <= 2 * 1024 * 1024, 'META exceeds independent reader budget.');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(asset.bytes);
  const root = parseIndependentMetaXml(text);
  if (root.name !== 'CVehicleModelInfoVarGlobal') return { file: asset.name, settings: [] };
  const sirensNode = root.children.find(c => c.name === 'Sirens');
  const settingItems = sirensNode?.children.filter(c => c.name === 'Item') || [];
  const childVal = (node: SimpleXmlNode | undefined, name: string) => node?.children.find(c => c.name === name)?.attrs.get('value');

  const settings = settingItems.map(item => {
    const idRaw = childVal(item, 'id');
    ensure(idRaw !== undefined, 'Missing original META setting ID.');
    const id = parseMetaUint32(idRaw);
    const bpm = parseMetaUint32(childVal(item, 'sequencerBpm'));
    const timeMultiplierRaw = childVal(item, 'timeMultiplier');
    const timeMultiplier = timeMultiplierRaw !== undefined ? Number(timeMultiplierRaw) : 1;
    const lightsNode = item.children.find(c => c.name === 'sirens');
    const lightItems = lightsNode?.children.filter(c => c.name === 'Item') || [];
    const lights = lightItems.map(entry => {
      const colorVal = parseMetaUint32(childVal(entry, 'color'));
      const flashiness = entry.children.find(c => c.name === 'flashiness');
      const sequencer = parseMetaUint32(childVal(flashiness, 'sequencer'));
      const multiples = parseMetaUint32(childVal(flashiness, 'multiples'));
      const flashRaw = (childVal(entry, 'flash') || '').trim().toLowerCase();
      const intensityRaw = childVal(entry, 'intensity');
      return {
        color: '#' + (colorVal & 0xffffff).toString(16).padStart(6, '0').toUpperCase(),
        sequencer,
        multiples,
        flash: flashRaw === 'true',
        intensity: intensityRaw !== undefined ? Number(intensityRaw) : 0,
      };
    });
    return { id, bpm, timeMultiplier, lights };
  });

  return { file: asset.name, settings };
}

export async function inspectNativeBuiltin(assets: EmergencyAsset[], includeMeta = false): Promise<NativeReport> {
  let completeResourceBytes = 0;
  for (const asset of assets.filter(a => /\.(yft|ytd)$/i.test(a.name))) {
    ensure(asset.bytes.length > 16, `Incomplete RSC7 header: ${asset.name}`);
    const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
    ensure(header.getUint32(0, true) === 0x37435352 && (!/\.yft$/i.test(asset.name) || header.getUint32(4, true) === 162), `Invalid or unsupported PC RSC7 header: ${asset.name}`);
    const size = computeRsc7SegmentSize(header.getUint32(8, true)) + computeRsc7SegmentSize(header.getUint32(12, true));
    ensure(size > 0 && size <= (/\.yft$/i.test(asset.name) ? 128 : 512) * 1024 * 1024, 'Native resource budget exceeded.');
    completeResourceBytes += size;
    ensure(completeResourceBytes <= 768 * 1024 * 1024, 'Combined native resource budget exceeded.');
  }

  const models: ModelReport[] = [];
  for (const asset of assets.filter(a => /\.yft$/i.test(a.name))) {
    models.push(await inspectModelBuiltin(asset));
  }

  const inventories: DictionaryReport[] = [];
  for (const asset of assets.filter(a => /\.ytd$/i.test(a.name))) {
    inventories.push(await inspectDictionaryBuiltin(asset));
  }

  const metaSettings: MetaSettingReport[] | undefined = includeMeta
    ? assets.filter(a => /\.meta$/i.test(a.name)).map(inspectMetaSettingsBuiltin)
    : undefined;

  return {
    reader: 'Skytool Built-in RSC7 Inspector',
    emergencyLightsVersion: 2,
    emergencyControlsVersion: 1,
    models,
    inventories,
    metaSettings,
  };
}
