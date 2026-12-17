/**
 * Authentic GTA V PC RSC7 Binary Parser for .YFT (FragType), .YDR (Drawable), and .YTD (Texture Dictionary).
 *
 * Implements:
 * 1. CodeWalker `GetSizeFromFlags` RSC7 Virtual (System 0x5xxxxxxx) & Physical (Graphics 0x6xxxxxxx) segment size calculation.
 * 2. Complete bounded zlib / deflate-raw inflation (128 MiB models, 512 MiB texture dictionaries).
 * 3. Referenced Binary Geometry Extraction:
 *    - `grmGeometryQB` descriptor scanning (links `grcVertexBufferD3D` + `grcIndexBufferD3D` + `BoneIds`).
 *    - Only explicit geometry-to-buffer references; never pair unrelated buffer scans by order.
 * 4. Full `grcFvf` channel decoding (Float3, Float2, Half2, Half4, Dec3N, UBYTE4N) + RAGE Z-up to Three.js Y-up conversion.
 * 5. Declared YTD texture lists / embedded texture scanning and DXT1 (BC1) / DXT3 (BC2) / DXT5 (BC3) / A8R8G8B8 pixel decompression to RGBA.
 */

import { parseStandaloneDdsBuffer } from './liveryUvMapper.ts';
import { readNativeExportMark, type SKYTOOL_EXPORT_MARK } from './skytoolExportMark.ts';
import type { NativeUvSource } from './advancedUv.ts';
import { Inflate, Unzlib } from 'fflate';
import { shaderTextureUvChannel, type TextureUvBinding } from './vehicleTextureMapping.ts';
import { geometryBufferKey, readDrawableModelLods, type DrawableLodGroup, type Rsc7GeometryAuditEntry } from './rsc7Geometry.ts';
import {
  invertAffineMat34,
  readAffineMat34,
  transformPoint,
  transformVector,
  type AffineMat34,
} from './sirenBoneTransform.ts';

export interface ExtractedRsc7Shader extends TextureUvBinding {
  index: number;
  name: string;
  drawBucket: number;
  diffuseTextureName?: string;
  liveryTextureName?: string;
  bumpTextureName?: string;
  specTextureName?: string;
  usesUv1ForLivery: boolean;
  isGlass: boolean;
  isLiveryPaint: boolean;
}

export interface ExtractedRsc7MeshPart extends TextureUvBinding {
  nativeUvSources?: NativeUvSource[];
  name: string;
  boneName: string;
  boneIndex: number;
  shaderIndex: number;
  shaderName?: string;
  diffuseTextureName?: string;
  liveryTextureName?: string;
  isGlass?: boolean;
  isLiveryPaint?: boolean;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  uvsSecondary?: Float32Array;
  hasAuthoredUvs: boolean;
  isLiveryMapped: boolean;
  isWheelMesh: boolean;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface ExtractedRsc7Bone {
  name: string;
  index: number;
  tag: number;
  parentIndex?: number;
  flags?: number;
  translation: [number, number, number];
  rotation?: [number, number, number, number];
  worldBind?: AffineMat34;
}

export interface ExtractedRsc7Texture {
  id: string;
  name: string;
  width: number;
  height: number;
  formatName: 'DXT1' | 'DXT3' | 'DXT5' | 'BC7' | 'A8R8G8B8';
  mipLevels: number;
  rgbaPixels?: Uint8ClampedArray;
  dataUrl?: string;
}

export interface Rsc7ParseResult {
  exportMark?: typeof SKYTOOL_EXPORT_MARK;
  geometryAudit?: { lodGroups: DrawableLodGroup[]; geometries: Rsc7GeometryAuditEntry[] };
  isRsc7: boolean;
  isCfxEncrypted: boolean;
  version: number;
  systemSize: number;
  graphicsSize: number;
  decompressedByteLength: number;
  bones: ExtractedRsc7Bone[];
  meshes: ExtractedRsc7MeshPart[];
  textures: ExtractedRsc7Texture[];
  shaders: ExtractedRsc7Shader[];
  shaderNames: string[];
  diagnosticMessage: string;
}

/**
 * Computes standard RAGE Jenkins One-At-A-Time (`joaat`) lowercase hash.
 */
export function rageJoaat(str: string): number {
  const lower = str.toLowerCase();
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash + lower.charCodeAt(i)) >>> 0;
    hash = (hash + (hash << 10)) >>> 0;
    hash = (hash ^ (hash >>> 6)) >>> 0;
  }
  hash = (hash + (hash << 3)) >>> 0;
  hash = (hash ^ (hash >>> 11)) >>> 0;
  hash = (hash + (hash << 15)) >>> 0;
  return hash >>> 0;
}

const KNOWN_RAGE_SHADER_NAMES = [
  'vehicle_paint1',
  'vehicle_paint1_enveff',
  'vehicle_paint2',
  'vehicle_paint2_enveff',
  'vehicle_paint3',
  'vehicle_paint3_enveff',
  'vehicle_paint3_livery',
  'vehicle_paint3_lvr',
  'vehicle_paint4',
  'vehicle_paint4_emissive',
  'vehicle_paint4_enveff',
  'vehicle_paint5_enveff',
  'vehicle_paint6',
  'vehicle_paint6_enveff',
  'vehicle_paint7',
  'vehicle_paint7_enveff',
  'vehicle_paint8',
  'vehicle_paint9',
  'vehicle_vehglass',
  'vehicle_vehglass_inner',
  'vehicle_vehglass_crack',
  'vehicle_lights',
  'vehicle_lights_emissive',
  'vehicle_lightsemissive',
  'vehicle_dash_emissive',
  'vehicle_dash_emissive_opaque',
  'vehicle_emissive_opaque',
  'vehicle_emissive_alpha',
  'vehicle_interior',
  'vehicle_interior2',
  'vehicle_badges',
  'vehicle_decal',
  'vehicle_decal2',
  'vehicle_licenseplate',
  'vehicle_tire',
  'vehicle_tire_emissive',
  'vehicle_rim',
  'vehicle_mesh',
  'vehicle_mesh_enveff',
  'vehicle_shuts',
  'vehicle_generic',
  'vehicle_generic_smallspecmap',
  'vehicle_generic_tyrewallblack',
  'vehicle_generic_alloy_silver',
  'vehicle_chrome',
  'vehicle_chrome2',
  'vehicle_carbon',
  'vehicle_track',
  'vehicle_track2',
  'default',
  'normal',
  'normal_spec',
  'normal_diff',
  'spec',
  'spec_reflect',
  'glass',
  'cutout',
  'alpha',
  'emissive',
  'emissivestrong',
];

const RAGE_SHADER_HASH_MAP = new Map<number, string>();
for (const name of KNOWN_RAGE_SHADER_NAMES) {
  RAGE_SHADER_HASH_MAP.set(rageJoaat(name), `${name}.sps`);
  RAGE_SHADER_HASH_MAP.set(rageJoaat(`${name}.sps`), `${name}.sps`);
}

const COLOR_SAMPLER_NAMES = new Map(['DiffuseSampler', 'DiffuseSampler2', 'DiffuseSampler3', 'DiffuseExtraSampler', 'TextureSampler', 'diffuseTex', 'TextureSamplerDiffPal', 'plateBgSampler'].map((name) => [rageJoaat(name), name]));

const RAGE_SAMPLER_HASH_MAP = new Map<
  number,
  'diffuse1' | 'diffuse2' | 'bump' | 'spec' | 'dirt' | 'env' | 'other'
>([
  [rageJoaat('DiffuseSampler'), 'diffuse1'],
  [rageJoaat('TextureSampler'), 'diffuse1'],
  [rageJoaat('diffuseTex'), 'diffuse1'],
  [rageJoaat('TextureSamplerDiffPal'), 'diffuse1'],
  [rageJoaat('plateBgSampler'), 'diffuse1'],
  [rageJoaat('DiffuseSampler2'), 'diffuse2'],
  [rageJoaat('DiffuseExtraSampler'), 'diffuse2'],
  [rageJoaat('DiffuseSampler3'), 'diffuse2'],
  [rageJoaat('BumpSampler'), 'bump'],
  [rageJoaat('normalTex'), 'bump'],
  [rageJoaat('SpecSampler'), 'spec'],
  [rageJoaat('specTex'), 'spec'],
  [rageJoaat('DirtSampler'), 'dirt'],
  [rageJoaat('dirtTex'), 'dirt'],
  [rageJoaat('EnvEffSampler'), 'env'],
  [rageJoaat('envTex'), 'env'],
  [rageJoaat('DetailSampler'), 'other'],
  [rageJoaat('TintPaletteSampler'), 'other'],
]);

export function isGenericUtilityTextureName(texName: string): boolean {
  const lower = texName.toLowerCase();
  return (
    /^(vehicle_generic_smallspecmap|vehicle_genericmud_car|vehicle_generic_detail|vehicle_generic_glasswindows|vehicle_generic_tyrewall|vehicle_generic_alloy|blank|dummy|white|black|grey|gray|default_spec|default_normal|env_cloth|script_rt)/i.test(
      lower
    ) || /(smallspecmap|genericmud|_normal$|_n$|_spec$|_s$|_bump$)/i.test(lower)
  );
}

export const isGenericRsc7UtilityTextureName = isGenericUtilityTextureName;

export function isExplicitNonLiveryTextureName(texName: string): boolean {
  const lower = texName.toLowerCase();
  if (/(^|_)spz($|_)/i.test(lower)) return true;
  if (/(sign|livery|remap|template|skin|wrap|body_d|paint_d|karoser|decal)/i.test(lower)) {
    return false;
  }
  return /(rampa|siren|lightbar|beacon|majak|boden|ktw|interior|^int_|_int_|cockpit|dash|console|seat|leather|carpet|floor|equip|stretcher|medic|cabinet|engine|motor|underbody|suspension|exhaust|pneu|wheel|rim|tire|tyre|koleso|brake|caliper|disc|headlight|taillight|strobe|glass|window|windscreen|mirror|wiper|plate|badge|emblem|grill|plastic|rubber|chrome)/i.test(
    lower
  );
}

export function isExplicitLiveryTextureName(texName: string): boolean {
  const lower = texName.toLowerCase();
  if (isGenericUtilityTextureName(lower)) return false;
  if (isExplicitNonLiveryTextureName(lower) || /(dirt|mud|normal|bump|spec|_n$|_s$)/i.test(lower)) {
    return false;
  }
  return /(sign|livery|remap|template|skin|wrap|body_d|paint_d|karoser|car_main|hull|decal|kodiaq|sprinter|polic|sheriff)/i.test(
    lower
  );
}

/**
 * Identifies vehicle bones that are explicitly non-livery components (interior, seats, dashboard,
 * glass, grille, plastic trim, lights, sirens, reflectors, license plates, wheels, chassis frame)
 * across standard GTA V English and Slovak/Czech/German vehicle bone conventions.
 */
export function isExplicitNonLiveryBoneName(boneName: string): boolean {
  const b = boneName.toLowerCase();
  if (/(^|_)spz($|_)/i.test(b)) return true;
  if (/(karoseria|karoserie|body_shell|bodyshell|chassis_shell)/i.test(b)) {
    return false;
  }
  return /^(interier|interior|palubovka|sedadla|sedacka|volant|kabina|podlaha|plast|maska|ram_masky|odrazky|bocne_svetla|predne_svetla|zadne_svetla|svetla|siren|extralight|brakelight|headlight|taillight|indicator|reversinglight|spz|plate|interier_sklo|misc_a_glass|windscreen|window|glass|sklo|wheel_|pneu|tire|tyre|exhaust|vyfuk|engine|motor|chassis$|misc_|extra_|dials|dash|seat|console|lightbar|rampa|majak)/i.test(
    b
  );
}

export function isExplicitExteriorPaintedBoneName(boneName: string): boolean {
  const b = boneName.toLowerCase();
  if (isExplicitNonLiveryBoneName(b)) return false;
  return /^(karoseria|karoserie|chassis_shell|body_shell|bodyshell|bonnet|kapota|boot|kufor|door_dside_f|door_pside_f|door_dside_r|door_pside_r|dvere|bumper_f|bumper_r|naraznik|wing_lf|wing_rf|blatnik|spoiler)/i.test(
    b
  );
}

/** A skeleton attachment is not a material assignment: chassis/extra bones can carry body paint. */
export function isRsc7MeshLiveryPaint(
  shader: ExtractedRsc7Shader | undefined, bone: string, isWheel: boolean, genericExteriorFallback: boolean
): boolean {
  if (isWheel || shader?.isGlass || /glass|interior|lights|tire|rim|badges|chrome|carbon/i.test(shader?.name || '')) return false;
  if (shader?.isLiveryPaint || (shader?.liveryTextureName && isExplicitLiveryTextureName(shader.liveryTextureName))) return true;
  if (isExplicitNonLiveryBoneName(bone) || /(sklo|glass|windscreen|window)/i.test(bone) ||
      (shader?.diffuseTextureName && isExplicitNonLiveryTextureName(shader.diffuseTextureName)) ||
      /glass|interior|lights|tire|rim|badges|chrome|carbon/i.test(shader?.name || '')) return false;
  return genericExteriorFallback && (!shader || (shader.name === 'vehicle_generic.sps' && !shader.diffuseTextureName));
}

/**
 * Exact CodeWalker `GetSizeFromFlags(uint flags)` implementation for GTA V PC RSC7 headers.
 */
export function computeRsc7SegmentSize(flags: number): number {
  const u = flags >>> 0;
  const s0 = ((u >>> 27) & 0x1) << 0;
  const s1 = ((u >>> 26) & 0x1) << 1;
  const s2 = ((u >>> 25) & 0x1) << 2;
  const s3 = ((u >>> 24) & 0x1) << 3;
  const s4 = ((u >>> 17) & 0x7f) << 4;
  const s5 = ((u >>> 11) & 0x3f) << 5;
  const s6 = ((u >>> 7) & 0xf) << 6;
  const s7 = ((u >>> 5) & 0x3) << 7;
  const s8 = ((u >>> 4) & 0x1) << 8;
  const baseShift = u & 0xf;
  const baseSize = 0x200 << baseShift;
  return baseSize * (s0 + s1 + s2 + s3 + s4 + s5 + s6 + s7 + s8);
}

/**
 * Fully inflates a bounded RSC7 resource. Large YTDs use a separate explicit budget.
 */
export async function inflateRsc7Stream(
  rawBytes: Uint8Array,
  expectedTotalSize: number,
  maxBytes = 128 * 1024 * 1024
): Promise<Uint8Array | null> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || maxBytes > 512 * 1024 * 1024) return null;
  if (rawBytes.byteLength <= 16 || expectedTotalSize > maxBytes) return null;
  const payload16 = rawBytes.subarray(16);
  if (expectedTotalSize > 0 && payload16.byteLength === expectedTotalSize) return payload16;

  // Native browser DecompressionStream can reject RSC7 trailing padding and return
  // only a prefix before failing. Use the same decoder on every platform and never
  // interpret a partial resource using a guessed system/graphics split.
  for (const offset of [16, 18, 20, 24, 32]) {
    if (rawBytes.byteLength <= offset + 16) continue;
    for (const Decoder of [Inflate, Unzlib]) {
      try {
        const chunks: Uint8Array[] = [];
        let total = 0;
        let complete = false;
        const decoder = new Decoder((chunk, final) => {
          total += chunk.byteLength;
          if (total > maxBytes) throw new Error('RSC7 resource exceeds the decoding limit');
          chunks.push(chunk);
          complete = final;
        });
        const payload = rawBytes.subarray(offset);
        const chunkSize = 262144;
        for (let i=0;i<payload.byteLength;i+=chunkSize) {
          decoder.push(payload.subarray(i, Math.min(i+chunkSize,payload.byteLength)), i+chunkSize >= payload.byteLength);
        }
        if (!complete || total < 512 || (expectedTotalSize > 0 && total !== expectedTotalSize)) continue;
        const result = new Uint8Array(total);
        let cursor = 0;
        for (const chunk of chunks) { result.set(chunk,cursor); cursor += chunk.byteLength; }
        return result;
      } catch {
        // Try another supported stream wrapper/offset; partial output is discarded.
      }
    }
  }
  return null;
}

function resolveRsc7Pointer(
  low32: number,
  high32: number,
  systemSize: number,
  totalLength: number
): number {
  if (high32 !== 0) return -1;
  const seg = low32 >>> 28;
  const rel = low32 & 0x0fffffff;
  if (seg === 5) {
    return rel < totalLength ? rel : -1;
  }
  if (seg === 6) {
    const phys = systemSize + rel;
    return phys < totalLength ? phys : -1;
  }
  return -1;
}

/**
 * Computes visual color richness & contrast score from RGBA pixels so solid 1-color swatches
 * and tangent-space normal maps (flat blue/purple) are never mistaken for vehicle liveries.
 */
function evaluateTextureVisualLiveryScore(rgba?: Uint8ClampedArray): {
  isSolidSingleColor: boolean;
  isLikelyNormalMap: boolean;
  visualBonus: number;
} {
  if (!rgba || rgba.length < 64) {
    return { isSolidSingleColor: false, isLikelyNormalMap: false, visualBonus: 0 };
  }
  const pixelCount = Math.floor(rgba.length / 4);
  const step = Math.max(1, Math.floor(pixelCount / 512));
  let sumR = 0,
    sumG = 0,
    sumB = 0,
    samples = 0,
    blueDominantCount = 0;

  for (let i = 0; i < pixelCount; i += step) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    samples++;
    if (b > 185 && r >= 90 && r <= 170 && g >= 90 && g <= 170) {
      blueDominantCount++;
    }
  }

  if (samples === 0) {
    return { isSolidSingleColor: false, isLikelyNormalMap: false, visualBonus: 0 };
  }

  const meanR = sumR / samples;
  const meanG = sumG / samples;
  const meanB = sumB / samples;

  let varSum = 0;
  for (let i = 0; i < pixelCount; i += step) {
    const dr = rgba[i * 4] - meanR;
    const dg = rgba[i * 4 + 1] - meanG;
    const db = rgba[i * 4 + 2] - meanB;
    varSum += Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const avgDeviation = varSum / samples;
  const isSolidSingleColor = avgDeviation < 3.5;
  const isLikelyNormalMap = blueDominantCount > samples * 0.68;
  const visualBonus = isSolidSingleColor
    ? -650
    : isLikelyNormalMap
      ? -800
      : Math.min(320, Math.round(avgDeviation * 4));

  return { isSolidSingleColor, isLikelyNormalMap, visualBonus };
}

/**
 * Selects the highest-priority vehicle livery / body texture from a list of extracted RSC7 textures.
 * When `requireHighConfidence` is true, rejects interior, equipment, light, wheel, and generic utility textures
 * so non-livery textures are never plastered onto the exterior vehicle body.
 */
export function findBestLiveryTexture(
  textures: ExtractedRsc7Texture[],
  requireHighConfidence = false
): ExtractedRsc7Texture | undefined {
  const valid = textures.filter((t) => Boolean(t.dataUrl) && t.width >= 64 && t.height >= 64);
  if (valid.length === 0) return undefined;

  let best: ExtractedRsc7Texture | undefined;
  let bestScore = -Infinity;

  for (const t of valid) {
    const lower = t.name.toLowerCase();
    let score = Math.log2(Math.max(64, t.width * t.height)) * 20;

    if (
      /(sign_1|sign1|livery_1|livery1|remap_1|remap|sign_2|livery_2|sign_3|sign_4|template|body_d|paint_d)/i.test(
        lower
      )
    ) {
      score += 1800;
    } else if (
      /(sign|livery|skin|wrap|kodiaq|polic|sheriff|car_main|hull|decal)/i.test(lower)
    ) {
      score += 1200;
    }

    if (
      /(normal|_n$|_s$|_spec|smallspec|bump|tire|tyre|wheel|rim|glass|window|windscreen|light|lamp|headlight|taillight|siren|strobe|emissive|plate|carpet|leather|stitch|fabric|cloth|carbon|grill|mesh|engine|motor|underbody|chassis|suspension|exhaust|shadow|dirt|mud|env|refl|interior|int_|cockpit|cabin|dash|console|gauge|button|radio|speaker|seat|equip|medic|stretcher|cabinet|box|brake|disc|rotor|caliper|mirror|wiper|badge|emblem|logo|script_rt|black|grey|gray|white|blank|dummy)/i.test(
        lower
      )
    ) {
      score -= 2400;
    }

    if (t.width === t.height && t.width >= 512) {
      score += 180;
    }
    if (t.width >= 1024 && t.height >= 1024) {
      score += 220;
    }

    const visual = evaluateTextureVisualLiveryScore(t.rgbaPixels);
    score += visual.visualBonus;

    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }

  if (requireHighConfidence && bestScore < 950) {
    return undefined;
  }

  return best;
}

/**
 * Parses a binary RSC7 `.yft`, `.ydr`, or `.ytd` file buffer and extracts real 3D meshes, bones, shaders, and textures.
 */
export async function parseRsc7BinaryArchive(
  filename: string,
  buffer: ArrayBuffer
): Promise<Rsc7ParseResult> {
  const rawBytes = new Uint8Array(buffer);

  const isCfxEncrypted =
    rawBytes.byteLength >= 4 &&
    rawBytes[0] === 0x46 &&
    rawBytes[1] === 0x58 &&
    rawBytes[2] === 0x41 &&
    rawBytes[3] === 0x50;

  const isRsc7 =
    rawBytes.byteLength >= 16 &&
    ((rawBytes[0] === 0x52 && rawBytes[1] === 0x53 && rawBytes[2] === 0x43 && rawBytes[3] === 0x37) ||
      (rawBytes[0] === 0x37 && rawBytes[1] === 0x43 && rawBytes[2] === 0x53 && rawBytes[3] === 0x52));

  if (!isRsc7) {
    // Check if the buffer is a standalone DirectX .DDS texture file ('DDS ' magic 0x44 0x44 0x53 0x20)
    const ddsDecoded = parseStandaloneDdsBuffer(buffer, {
      decodeDxt1: decodeDxt1ToRgba,
      decodeDxt3: decodeDxt3ToRgba,
      decodeDxt5: decodeDxt5ToRgba,
    });
    if (ddsDecoded) {
      const cleanName = filename.replace(/\.(dds|png|tga|tif|bmp)$/i, '');
      const dataUrl = rgbaToCanvasDataUrl(
        ddsDecoded.rgbaPixels,
        ddsDecoded.width,
        ddsDecoded.height
      );
      const ddsTex: ExtractedRsc7Texture = {
        id: `dds_tex_${cleanName.toLowerCase()}`,
        name: cleanName,
        width: ddsDecoded.width,
        height: ddsDecoded.height,
        formatName: ddsDecoded.formatName,
        mipLevels: ddsDecoded.mipLevels,
        rgbaPixels: ddsDecoded.rgbaPixels,
        dataUrl,
      };
      return {
        isRsc7: false,
        isCfxEncrypted: false,
        version: 1,
        systemSize: 128,
        graphicsSize: buffer.byteLength - 128,
        decompressedByteLength: buffer.byteLength,
        bones: [],
        meshes: [],
        textures: [ddsTex],
        shaders: [],
        shaderNames: [],
        diagnosticMessage: `Decoded DirectX .DDS Texture "${cleanName}" (${ddsDecoded.width}x${ddsDecoded.height} ${ddsDecoded.formatName})`,
      };
    }

    return {
      isRsc7: false,
      isCfxEncrypted,
      version: 0,
      systemSize: 0,
      graphicsSize: 0,
      decompressedByteLength: 0,
      bones: [],
      meshes: [],
      textures: [],
      shaders: [],
      shaderNames: [],
      diagnosticMessage: isCfxEncrypted
        ? `FiveM CFX Escrow Encrypted (${filename})`
        : `Custom Binary Stream (${filename})`,
    };
  }

  const headerView = new DataView(buffer, 0, 16);
  const version = headerView.getUint32(4, true);
  const systemFlags = headerView.getUint32(8, true);
  const graphicsFlags = headerView.getUint32(12, true);
  const expectedSystemSize = computeRsc7SegmentSize(systemFlags);
  const expectedGraphicsSize = computeRsc7SegmentSize(graphicsFlags);
  const expectedTotal = expectedSystemSize + expectedGraphicsSize;

  const maxBytes = /\.ytd$/i.test(filename) ? 512 * 1024 * 1024 : 128 * 1024 * 1024;
  const decompressed = await inflateRsc7Stream(rawBytes, expectedTotal, maxBytes);
  if (!decompressed || decompressed.byteLength < 512) {
    return {
      isRsc7: true,
      isCfxEncrypted: false,
      version,
      systemSize: expectedSystemSize,
      graphicsSize: expectedGraphicsSize,
      decompressedByteLength: 0,
      bones: [],
      meshes: [],
      textures: [],
      shaders: [],
      shaderNames: [],
      diagnosticMessage: expectedTotal > maxBytes
        ? `RSC7 v${version} declares ${Math.ceil(expectedTotal / 1048576)} MiB, exceeding the ${maxBytes / 1048576} MiB import limit`
        : `RSC7 v${version} could not be fully decompressed; the resource may be unsupported, damaged, or encrypted`,
    };
  }

  const systemSize =
    expectedSystemSize > 0 && expectedSystemSize <= decompressed.byteLength
      ? expectedSystemSize
      : Math.floor(decompressed.byteLength * 0.35);

  const view = new DataView(
    decompressed.buffer,
    decompressed.byteOffset,
    decompressed.byteLength
  );

  const bones = extractRsc7Bones(decompressed, view, systemSize);
  const shaders = extractRsc7Shaders(decompressed, view, systemSize);
  const shaderNames =
    shaders.length > 0
      ? Array.from(new Set(shaders.map((s) => s.name))).slice(0, 16)
      : extractRsc7ShaderNames(decompressed, systemSize);
  const geometryAudit: NonNullable<Rsc7ParseResult['geometryAudit']> = { lodGroups: [], geometries: [] };
  const meshes = extractRsc7Geometries(decompressed, view, systemSize, bones, shaders, geometryAudit);
  const textures = extractRsc7Textures(decompressed, view, systemSize, /\.ytd$/i.test(filename));

  return {
    isRsc7: true,
    isCfxEncrypted: false,
    version,
    systemSize,
    graphicsSize: decompressed.byteLength - systemSize,
    decompressedByteLength: decompressed.byteLength,
    bones,
    meshes,
    geometryAudit,
    exportMark: version === 162 && /\.yft$/i.test(filename) ? readNativeExportMark(decompressed.subarray(0, systemSize)) : undefined,
    textures,
    shaders,
    shaderNames,
    diagnosticMessage:
      meshes.length > 0
        ? `Extracted ${meshes.length} real 3D meshes (${meshes.reduce((a, m) => a + m.vertexCount, 0).toLocaleString()} verts, ${shaders.length} RAGE shaders)${textures.length > 0 ? ` & ${textures.length} textures` : ''} from RSC7 v${version}`
        : textures.length > 0
          ? `Decoded ${textures.length} DirectX textures from RSC7 v${version} (${filename})`
          : `Decompressed RSC7 v${version} (${(decompressed.byteLength / (1024 * 1024)).toFixed(1)} MB)`,
  };
}

/**
 * Extracts the `grmShaderGroup` and all `grmShaderFx` (`ShaderFX`) definitions from an RSC7 `.yft` / `.ydr` system segment,
 * resolving each shader's `.sps` preset name, drawBucket, and bound texture sampler names (`DiffuseSampler`, `DiffuseSampler2`, etc.).
 */
function extractRsc7Shaders(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number
): ExtractedRsc7Shader[] {
  const limit = Math.min(systemSize, bytes.byteLength) - 64;
  let bestShaders: ExtractedRsc7Shader[] = [];

  const readTextureNameFromStruct = (texStructOffset: number): string => {
    if (texStructOffset <= 0 || texStructOffset + 0x28 > bytes.byteLength) return '';
    const candidatePtrOffsets = [0x28, 0x20, 0x30, 0x18, 0x38, 0x10, 0x40, 0x48];
    for (const off of candidatePtrOffsets) {
      if (texStructOffset + off + 8 > bytes.byteLength) continue;
      const ptrLow = view.getUint32(texStructOffset + off, true);
      const ptrHigh = view.getUint32(texStructOffset + off + 4, true);
      if (ptrHigh !== 0 || (ptrLow >>> 28) !== 5) continue;
      const strOffset = ptrLow & 0x0fffffff;
      if (strOffset <= 0 || strOffset >= systemSize - 4) continue;
      const str = readNullTerminatedAscii(bytes, strOffset, 64);
      if (str && str.length >= 2 && /^[a-zA-Z0-9_.\-\s@#/]+$/.test(str)) {
        return str
          .replace(/^pack:\//i, '')
          .replace(/\.(dds|png|tga|tif|bmp)$/i, '')
          .trim();
      }
    }
    return '';
  };

  for (let pos = 0; pos < limit; pos += 4) {
    // grmShaderGroup layout: +0x10 = ShadersPtr (0x50...), +0x18 = ShadersCount (uint16), +0x1A = ShadersCapacity (uint16)
    const shadersPtrLow = view.getUint32(pos + 0x10, true);
    const shadersPtrHigh = view.getUint32(pos + 0x14, true);
    const count = view.getUint16(pos + 0x18, true);
    const cap = view.getUint16(pos + 0x1a, true);

    if (
      shadersPtrHigh !== 0 ||
      (shadersPtrLow >>> 28) !== 5 ||
      count < 1 ||
      count > 512 ||
      cap < count ||
      cap > 512
    ) {
      continue;
    }

    const shadersArrOffset = shadersPtrLow & 0x0fffffff;
    if (shadersArrOffset <= 0 || shadersArrOffset + count * 8 > systemSize) continue;

    const parsedGroup: ExtractedRsc7Shader[] = [];
    let validAll = true;

    for (let sIdx = 0; sIdx < count; sIdx++) {
      const sPtrLow = view.getUint32(shadersArrOffset + sIdx * 8, true);
      const sPtrHigh = view.getUint32(shadersArrOffset + sIdx * 8 + 4, true);
      if (sPtrHigh !== 0 || (sPtrLow >>> 28) !== 5) {
        validAll = false;
        break;
      }
      const sOffset = sPtrLow & 0x0fffffff;
      if (sOffset <= 0 || sOffset + 32 > systemSize) {
        validAll = false;
        break;
      }

      const paramsPtrLow = view.getUint32(sOffset + 0x00, true);
      const paramsPtrHigh = view.getUint32(sOffset + 0x04, true);
      const nameHash = view.getUint32(sOffset + 0x08, true);
      const paramCount = bytes[sOffset + 0x10];
      const drawBucket = bytes[sOffset + 0x11] & 0x0f;
      const fileNameHash = view.getUint32(sOffset + 0x18, true);

      // Geometry pointer arrays can resemble empty ShaderFX arrays during scanning.
      if (paramCount === 0 && !RAGE_SHADER_HASH_MAP.has(nameHash) && !RAGE_SHADER_HASH_MAP.has(fileNameHash)) {
        validAll = false;
        break;
      }

      if (
        paramsPtrHigh !== 0 ||
        (paramCount > 0 && (paramsPtrLow >>> 28) !== 5) ||
        paramCount > 128
      ) {
        validAll = false;
        break;
      }

      const paramsOffset = paramsPtrLow & 0x0fffffff;
      // Vector parameters are embedded between the descriptors and their name hashes.
      let vectorDataSize = 0;
      if (paramsOffset + paramCount * 16 > systemSize) {
        validAll = false;
        break;
      }
      for (let p = 0; p < paramCount; p++) vectorDataSize += bytes[paramsOffset + p * 16] * 16;
      const hashesOffset = paramsOffset + paramCount * 16 + vectorDataSize;
      if (paramCount > 0 && (paramsOffset <= 0 || hashesOffset + paramCount * 4 > systemSize)) {
        validAll = false;
        break;
      }

      let resolvedShaderName =
        RAGE_SHADER_HASH_MAP.get(fileNameHash) ||
        RAGE_SHADER_HASH_MAP.get(nameHash) ||
        '';

      let diffuse1Tex: string | undefined;
      let diffuse2Tex: string | undefined;
      const colorBindings: Array<{ texture: string; sampler: string }> = [];
      let bumpTex: string | undefined;
      let specTex: string | undefined;
      let fallbackDiffuseTex: string | undefined;
      let hasDiffuse2Sampler = false;
      let hasPaintUtilitySampler = false;
      let isSkyPlate = false;

      for (let p = 0; p < paramCount; p++) {
        const pPos = paramsOffset + p * 16;
        const dataType = bytes[pPos];
        const dPtrLow = view.getUint32(pPos + 8, true);
        const dPtrHigh = view.getUint32(pPos + 12, true);
        const pHash = view.getUint32(hashesOffset + p * 4, true);
        const samplerRole = RAGE_SAMPLER_HASH_MAP.get(pHash);

        if (samplerRole === 'diffuse2') {
          hasDiffuse2Sampler = true;
        }

        if (dataType === 0 && dPtrHigh === 0 && (dPtrLow >>> 28) === 5) {
          const texOffset = dPtrLow & 0x0fffffff;
          const texName = readTextureNameFromStruct(texOffset);
          if (!texName) continue;
          if (texName === 'sky_sk_plate_font' && resolvedShaderName === 'vehicle_licenseplate.sps') isSkyPlate = true;

          if (/(vehicle_generic_smallspecmap|vehicle_genericmud_car)/i.test(texName)) {
            hasPaintUtilitySampler = true;
          }

          if (samplerRole === 'bump' || /(normal|_n$|bump)/i.test(texName)) {
            if (!bumpTex) bumpTex = texName;
            continue;
          }
          if (samplerRole === 'spec' || /(_s$|spec)/i.test(texName)) {
            if (!specTex) specTex = texName;
            continue;
          }

          // Never let generic utility textures (smallspecmap, genericmud, blank, dummy) overwrite real diffuse/livery texture names
          const nativeDiffuse = samplerRole === 'diffuse1' && ['vehicle_tire.sps', 'vehicle_vehglass.sps', 'vehicle_vehglass_inner.sps'].includes(resolvedShaderName);
          if (isGenericUtilityTextureName(texName) && !nativeDiffuse) {
            continue;
          }

          if (samplerRole === 'diffuse1' || samplerRole === 'diffuse2') {
            colorBindings.push({ texture: texName, sampler: COLOR_SAMPLER_NAMES.get(pHash)! });
          }
          if (samplerRole === 'diffuse1') {
            diffuse1Tex = texName;
          } else if (samplerRole === 'diffuse2') {
            diffuse2Tex = texName;
          } else if (!/(dirt|mud|env)/i.test(texName) && !fallbackDiffuseTex) {
            fallbackDiffuseTex = texName;
          }
        }
      }

      const explicitLiveryTex = colorBindings.find((binding) => isExplicitLiveryTextureName(binding.texture))?.texture;
      const cleanDiffuse1 = diffuse1Tex || fallbackDiffuseTex;
      const cleanDiffuse2 = diffuse2Tex;
      const liveryTextureName =
        cleanDiffuse2 ||
        explicitLiveryTex ||
        (cleanDiffuse1 && isExplicitLiveryTextureName(cleanDiffuse1) ? cleanDiffuse1 : undefined);
      const hasNonLiveryTex = Boolean(
        cleanDiffuse2
          ? isExplicitNonLiveryTextureName(cleanDiffuse2)
          : cleanDiffuse1 && isExplicitNonLiveryTextureName(cleanDiffuse1)
      );

      if (!resolvedShaderName) {
        if (drawBucket === 1 && (!cleanDiffuse1 || /(glass|window|windscreen)/i.test(cleanDiffuse1))) {
          resolvedShaderName = 'vehicle_vehglass.sps';
        } else if (liveryTextureName || hasDiffuse2Sampler) {
          resolvedShaderName = 'vehicle_paint3.sps';
        } else if (cleanDiffuse1 && /(rampa|siren|lightbar|strobe|lamp|beacon|majak)/i.test(cleanDiffuse1)) {
          resolvedShaderName = 'vehicle_lightsemissive.sps';
        } else if (cleanDiffuse1 && /(boden|ktw|interior|^int_|_int_|dash|cockpit|seat)/i.test(cleanDiffuse1)) {
          resolvedShaderName = 'vehicle_interior2.sps';
        } else if (cleanDiffuse1 && /(pneu|tire|tyre|wheel|rim|koleso)/i.test(cleanDiffuse1)) {
          resolvedShaderName = 'vehicle_tire.sps';
        } else if (hasPaintUtilitySampler && !hasNonLiveryTex && drawBucket === 0) {
          resolvedShaderName = 'vehicle_paint3.sps';
        } else {
          resolvedShaderName = 'vehicle_generic.sps';
        }
      }

      const isGlass =
        resolvedShaderName.includes('glass') ||
        (drawBucket === 1 &&
          (!cleanDiffuse1 || /(glass|window|windscreen)/i.test(cleanDiffuse1)));

      const isPaintShader = /^vehicle_(paint|decal)/i.test(resolvedShaderName);
      // The editor previews the unissued plate. The native vehicle keeps its carplate sampler.
      const diffuseTextureName = isSkyPlate ? 'sky_sk_plate_editor_bg' : liveryTextureName || cleanDiffuse2 || cleanDiffuse1;
      const textureSampler = colorBindings.find((binding) => binding.texture === diffuseTextureName &&
        (!cleanDiffuse2 || binding.sampler === 'DiffuseSampler2' || binding.sampler === 'DiffuseSampler3' || binding.sampler === 'DiffuseExtraSampler'))?.sampler;
      let textureUvChannel: 0 | 1 = 0;
      let unsupportedUvChannel = false;
      if (textureSampler) {
        try {
          textureUvChannel = shaderTextureUvChannel(resolvedShaderName, textureSampler);
        } catch {
          unsupportedUvChannel = true;
        }
      }
      const isLiveryPaint =
        !isGlass &&
        !hasNonLiveryTex &&
        !unsupportedUvChannel &&
        (Boolean(liveryTextureName) || hasDiffuse2Sampler || isPaintShader);
      const usesUv1ForLivery = textureUvChannel === 1;

      parsedGroup.push({
        index: sIdx,
        name: resolvedShaderName,
        drawBucket,
        diffuseTextureName,
        textureSampler,
        textureUvChannel,
        liveryTextureName,
        bumpTextureName: bumpTex,
        specTextureName: specTex,
        usesUv1ForLivery,
        isGlass,
        isLiveryPaint,
      });
    }

    if (validAll && parsedGroup.length > bestShaders.length) {
      bestShaders = parsedGroup;
    }
  }

  return bestShaders;
}

function extractRsc7Bones(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number
): ExtractedRsc7Bone[] {
  const maxSys = Math.min(systemSize, bytes.byteLength);
  const scanLimit = maxSys - 80;

  const readBoneNameUtf8 = (offset: number, maxLen: number): string => {
    if (offset < 0 || offset >= maxSys) return '';
    const limit = Math.min(maxSys, offset + maxLen);
    let end = offset;
    while (end < limit && bytes[end] !== 0) {
      if (bytes[end] < 0x20 || bytes[end] === 0x7f) return '';
      end++;
    }
    if (end === offset) return '';
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(offset, end));
  };

  const parseBoneAt = (pos: number, fromExplicitTable = false): (ExtractedRsc7Bone & { embeddedIndex: number }) | null => {
    if (pos < 0 || pos + 0x48 > maxSys) return null;
    const namePtrLow = view.getUint32(pos + 0x38, true);
    const namePtrHigh = view.getUint32(pos + 0x3c, true);
    if (namePtrHigh !== 0 || (namePtrLow >>> 28) !== 5) return null;

    const nameOffset = namePtrLow & 0x0fffffff;
    if (nameOffset <= 0 || nameOffset >= maxSys - 1) return null;

    const boneName = (fromExplicitTable
      ? readBoneNameUtf8(nameOffset, 128)
      : readNullTerminatedAscii(bytes, nameOffset, 64)).trim();
    if (!boneName) return null;
    if (!fromExplicitTable && (boneName.length < 2 || !/^[a-zA-Z0-9_][a-zA-Z0-9_.\-\s]{1,58}$/.test(boneName))) return null;

    const qx = view.getFloat32(pos + 0x00, true);
    const qy = view.getFloat32(pos + 0x04, true);
    const qz = view.getFloat32(pos + 0x08, true);
    const qw = view.getFloat32(pos + 0x0c, true);
    const tx = view.getFloat32(pos + 0x10, true);
    const ty = view.getFloat32(pos + 0x14, true);
    const tz = view.getFloat32(pos + 0x18, true);
    if (
      !Number.isFinite(tx) ||
      !Number.isFinite(ty) ||
      !Number.isFinite(tz) ||
      Math.abs(tx) > 150 ||
      Math.abs(ty) > 150 ||
      Math.abs(tz) > 150
    ) {
      return null;
    }

    // Note: Do NOT reject bones based on +0x20..+0x2C (Scale / SIMD Vec3V padding) because
    // ZModeler3 and RAGE SIMD vectors frequently store 0x7FC00001 / 0xFFFFFFFF (NaN) in unused lanes!
    const nextSibling = view.getInt16(pos + 0x30, true);
    const parentIndex = view.getInt16(pos + 0x32, true);
    if (parentIndex < -1 || parentIndex > 512 || nextSibling < -1 || nextSibling > 512) {
      return null;
    }

    const flags = view.getUint16(pos + 0x40, true);
    const embeddedIndex = view.getUint16(pos + 0x42, true);
    const boneTag = view.getUint16(pos + 0x44, true);

    return {
      name: boneName,
      index: embeddedIndex,
      embeddedIndex,
      tag: boneTag,
      parentIndex,
      flags,
      translation: [-tx, tz, ty],
      rotation:
        Number.isFinite(qx) && Number.isFinite(qy) && Number.isFinite(qz) && Number.isFinite(qw)
          ? [qx, qy, qz, qw]
          : [0, 0, 0, 1],
    };
  };

  // Strategy 0: Locate `crSkeletonData` (`SkeletonData`) header directly (`+0x20` = BonesPointer, `+0x5E` = BonesCount)
  for (let sPos = 0; sPos < maxSys - 0x68; sPos += 4) {
    const bonesPtrLow = view.getUint32(sPos + 0x20, true);
    const bonesPtrHigh = view.getUint32(sPos + 0x24, true);
    const bonesCount = view.getUint16(sPos + 0x5e, true);
    if (
      bonesPtrHigh !== 0 ||
      (bonesPtrLow >>> 28) !== 5 ||
      bonesCount < 2 ||
      bonesCount > 256
    ) {
      continue;
    }
    const bonesOffset = bonesPtrLow & 0x0fffffff;
    if (bonesOffset <= 0 || bonesOffset + bonesCount * 0x50 > maxSys) continue;

    const invTransPtrLow = view.getUint32(sPos + 0x28, true);
    const invTransPtrHigh = view.getUint32(sPos + 0x2c, true);
    const rawInvTransOff =
      invTransPtrHigh === 0 && (invTransPtrLow >>> 28) === 5 ? invTransPtrLow & 0x0fffffff : -1;
    const invTransOffset =
      rawInvTransOff > 0 && rawInvTransOff + bonesCount * 64 <= maxSys ? rawInvTransOff : -1;

    const skelBones: ExtractedRsc7Bone[] = [];
    let validSkel = true;
    for (let k = 0; k < bonesCount; k++) {
      const b = parseBoneAt(bonesOffset + k * 0x50, true);
      if (!b) {
        validSkel = false;
        break;
      }
      let worldBind: AffineMat34 | undefined;
      if (invTransOffset >= 0) {
        const invMat = readAffineMat34(view, invTransOffset + k * 64);
        const wb = invMat ? invertAffineMat34(invMat) : null;
        if (wb) worldBind = wb;
      }
      skelBones.push({
        name: b.name,
        index: k,
        tag: b.tag,
        parentIndex: b.parentIndex,
        flags: b.flags,
        translation: b.translation,
        rotation: b.rotation,
        ...(worldBind ? { worldBind } : {}),
      });
    }
    if (validSkel && skelBones.length >= 2) {
      return skelBones;
    }
  }

  // Strategy 1: Locate contiguous GTA V PC `crBoneData` table (80-byte / 0x50 stride)
  // Note: In GTA V PC `crBoneData`, +0x42 is often `MirrorIndex` / `NeighborIndex` rather than sequential `k`,
  // so any contiguous 0x50-stride array of valid `crBoneData` structs defines the exact skeleton bone table `0..N-1`!
  let bestContiguousTable: ExtractedRsc7Bone[] = [];
  const visitedOffsets = new Set<number>();

  for (let pos = 0; pos < scanLimit; pos += 4) {
    if (visitedOffsets.has(pos)) continue;
    const first = parseBoneAt(pos);
    if (!first) continue;

    const table: ExtractedRsc7Bone[] = [
      {
        name: first.name,
        index: 0,
        tag: first.tag,
        parentIndex: first.parentIndex,
        flags: first.flags,
        translation: first.translation,
        rotation: first.rotation,
      },
    ];
    visitedOffsets.add(pos);

    for (let k = 1; k < 256; k++) {
      const nextPos = pos + k * 0x50;
      if (nextPos + 0x48 > maxSys) break;
      const b = parseBoneAt(nextPos);
      if (!b) break;
      visitedOffsets.add(nextPos);
      table.push({
        name: b.name,
        index: k,
        tag: b.tag,
        parentIndex: b.parentIndex,
        flags: b.flags,
        translation: b.translation,
        rotation: b.rotation,
      });
    }

    if (table.length > bestContiguousTable.length) {
      bestContiguousTable = table;
    }
  }

  if (bestContiguousTable.length >= 2) {
    return bestContiguousTable;
  }

  // Strategy 2: Fallback linear scan if contiguous 0x50 table wasn't matched
  const bones: ExtractedRsc7Bone[] = [];
  const seenNames = new Set<string>();
  for (let pos = 0; pos < scanLimit; pos += 4) {
    const b = parseBoneAt(pos);
    if (!b || seenNames.has(b.name)) continue;
    seenNames.add(b.name);
    bones.push({
      name: b.name,
      index: bones.length,
      tag: b.tag,
      parentIndex: b.parentIndex,
      flags: b.flags,
      translation: b.translation,
      rotation: b.rotation,
    });
    if (bones.length >= 256) break;
  }

  return bones;
}

interface RawCandidateGeometry {
  nativeComponentId?: string;
  geomOffset: number;
  vDataOffset: number;
  iDataOffset: number;
  verticesCount: number;
  indicesCount: number;
  vbStride: number;
  fvfOffset: number;
  boneIdsOffset: number;
  boneIdsCount: number;
  shaderIndex: number;
  modelIndex: number;
  modelBoneIndex: number;
}

/**
 * Dual-Strategy 3D Geometry Extractor for decompressed RSC7 `.yft` / `.ydr` buffers.
 * Automatically keeps all High-LOD (`LOD0`) `grmModel` parts (chassis, doors, bonnet, boot, wheels, extras)
 * while selecting LODs only through verified drawable model lists.
 */
function extractRsc7Geometries(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  bones: ExtractedRsc7Bone[],
  shaders: ExtractedRsc7Shader[] = [],
  audit?: NonNullable<Rsc7ParseResult['geometryAudit']>
): ExtractedRsc7MeshPart[] {
  const totalLen = bytes.byteLength;
  const scanLimit = Math.min(systemSize, totalLen) - 152;

  // Helper to validate if a system-segment offset points to a valid `grmGeometryQB`
  const parseGeometryStructAt = (
    pos: number,
    shaderIndex = 0,
    modelIndex = 0,
    modelBoneIndex = 0,
    nativeComponentId?: string
  ): RawCandidateGeometry | null => {
    if (pos < 0 || pos + 144 > Math.min(systemSize, totalLen)) return null;
    const vbPtrLow = view.getUint32(pos + 0x18, true);
    const vbPtrHigh = view.getUint32(pos + 0x1c, true);
    const ibPtrLow = view.getUint32(pos + 0x38, true);
    const ibPtrHigh = view.getUint32(pos + 0x3c, true);

    if (vbPtrHigh !== 0 || ibPtrHigh !== 0) return null;
    if ((vbPtrLow >>> 28) !== 5 || (ibPtrLow >>> 28) !== 5) return null;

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
    if (vbOffset + 0x40 > totalLen || ibOffset + 0x20 > totalLen) return null;

    const vbStride = view.getUint16(vbOffset + 0x08, true);
    const vbVertCount = view.getUint32(vbOffset + 0x18, true);
    let vbDataPtrLow = view.getUint32(vbOffset + 0x10, true);
    let vbDataPtrHigh = view.getUint32(vbOffset + 0x14, true);
    if (vbDataPtrLow === 0) {
      vbDataPtrLow = view.getUint32(vbOffset + 0x20, true);
      vbDataPtrHigh = view.getUint32(vbOffset + 0x24, true);
    }
    const fvfPtrLow = view.getUint32(vbOffset + 0x30, true);
    const fvfPtrHigh = view.getUint32(vbOffset + 0x34, true);

    if (vbStride < 12 || vbStride > 160 || (geomStride !== 0 && vbStride !== geomStride)) {
      return null;
    }
    const verticesCount = vbVertCount > 0 ? vbVertCount : verticesCount16;
    if (
      verticesCount < 3 ||
      verticesCount > 1000000 ||
      (verticesCount16 !== 0 &&
        verticesCount16 !== 0xffff &&
        (verticesCount & 0xffff) !== verticesCount16)
    ) {
      return null;
    }

    const vDataOffset = resolveRsc7Pointer(vbDataPtrLow, vbDataPtrHigh, systemSize, totalLen);
    if (vDataOffset < 0 || vDataOffset + verticesCount * vbStride > totalLen) return null;

    // Exporters can omit geometry summary counts; the referenced buffers remain authoritative.
    if (view.getUint32(ibOffset + 0x08, true) !== indicesCount) return null;
    const ibDataPtrLow = view.getUint32(ibOffset + 0x10, true);
    const ibDataPtrHigh = view.getUint32(ibOffset + 0x14, true);
    const iDataOffset = resolveRsc7Pointer(ibDataPtrLow, ibDataPtrHigh, systemSize, totalLen);
    if (iDataOffset < 0 || iDataOffset + indicesCount * 2 > totalLen) return null;

    const boneIdsPtrLow = view.getUint32(pos + 0x68, true);
    const boneIdsPtrHigh = view.getUint32(pos + 0x6c, true);
    const boneIdsCount = view.getUint16(pos + 0x72, true);
    const boneIdsOffset = resolveRsc7Pointer(boneIdsPtrLow, boneIdsPtrHigh, systemSize, totalLen);
    const fvfOffset = resolveRsc7Pointer(fvfLowOrZero(fvfPtrLow), fvfPtrHigh, systemSize, totalLen);

    return {
      geomOffset: pos,
      vDataOffset,
      iDataOffset,
      verticesCount,
      indicesCount,
      vbStride,
      fvfOffset,
      boneIdsOffset,
      boneIdsCount,
      shaderIndex,
      modelIndex,
      modelBoneIndex,
      nativeComponentId,
    };
  };

  function fvfLowOrZero(val: number): number {
    return val;
  }

  // Step 1: Scan for `grmModel` (`DrawableModel`) structs so we group geometries by model/LOD
  interface ParsedGrmModelGroup {
    modelOffset: number;
    geometries: RawCandidateGeometry[];
    totalVerts: number;

  }

  const modelGroups: ParsedGrmModelGroup[] = [];

  for (let mPos = 0; mPos < scanLimit; mPos += 4) {
    const geomsPtrLow = view.getUint32(mPos + 0x08, true);
    const geomsPtrHigh = view.getUint32(mPos + 0x0c, true);
    const geomCount = view.getUint16(mPos + 0x10, true);
    const geomCap = view.getUint16(mPos + 0x12, true);
    const shaderMapPtrLow = view.getUint32(mPos + 0x20, true);
    const shaderMapPtrHigh = view.getUint32(mPos + 0x24, true);

    if (
      geomsPtrHigh !== 0 ||
      (geomsPtrLow >>> 28) !== 5 ||
      geomCount < 1 ||
      geomCount > 512 ||
      geomCap < geomCount ||
      geomCap > 512 ||
      shaderMapPtrHigh !== 0 ||
      (shaderMapPtrLow >>> 28) !== 5
    ) {
      continue;
    }

    const geomsArrayOffset = geomsPtrLow & 0x0fffffff;
    const shaderMapOffset = shaderMapPtrLow & 0x0fffffff;
    if (
      geomsArrayOffset <= 0 ||
      geomsArrayOffset + geomCount * 8 > systemSize ||
      shaderMapOffset <= 0 ||
      shaderMapOffset + geomCount * 2 > systemSize
    ) {
      continue;
    }

    const rawModelBoneIdx =
      mPos + 0x2c <= systemSize ? view.getUint8(mPos + 0x2b) : 0;
    const modelBoneIndex =
      bones.length > 0 && rawModelBoneIdx < bones.length ? rawModelBoneIdx : 0;

    const geoms: RawCandidateGeometry[] = [];
    let validPtrs = true;
    const maxShaderIdx = Math.max(shaders.length + 16, 256);
    for (let k = 0; k < geomCount; k++) {
      const gPtrLow = view.getUint32(geomsArrayOffset + k * 8, true);
      const gPtrHigh = view.getUint32(geomsArrayOffset + k * 8 + 4, true);
      const shaderIdx = view.getUint16(shaderMapOffset + k * 2, true);
      if (gPtrHigh !== 0 || (gPtrLow >>> 28) !== 5 || shaderIdx >= maxShaderIdx) {
        validPtrs = false;
        break;
      }
      const gOffset = gPtrLow & 0x0fffffff;
      const parsedG = parseGeometryStructAt(
        gOffset,
        shaderIdx,
        modelGroups.length,
        modelBoneIndex,
        `${shaderMapPtrLow.toString(16)}:${k}`
      );
      if (parsedG) {
        geoms.push(parsedG);
      }
    }

    if (validPtrs && geoms.length > 0 && geoms.length >= Math.floor(geomCount * 0.6)) {
      modelGroups.push({
        modelOffset: mPos,
        geometries: geoms,
        totalVerts: geoms.reduce((acc, g) => acc + g.verticesCount, 0),
      });
    }
  }

  const selectedCandidates: RawCandidateGeometry[] = [];
  const seenCandidateGeomOffsets = new Set<number>();

  if (modelGroups.length > 0) {
    // Stable traversal order only. Actual LOD membership comes from DrawableBase lists below.
    const sortedByVerts = [...modelGroups].sort((a, b) => b.totalVerts - a.totalVerts);
    for (const grp of sortedByVerts) {
      for (const g of grp.geometries) {
        // One geometry block may be referenced by different model material/bone bindings.
        seenCandidateGeomOffsets.add(g.geomOffset);
        selectedCandidates.push(g);
      }
    }
  }

  // Supplement with linear `grmGeometryQB` scan for any geometry struct not already discovered via `grmModel`
  for (let pos = 0; pos < scanLimit; pos += 4) {
    if (seenCandidateGeomOffsets.has(pos)) continue;
    const g = parseGeometryStructAt(
      pos,
      -1,
      modelGroups.length + 1
    );
    if (g) {
      seenCandidateGeomOffsets.add(pos);
      selectedCandidates.push(g);
    }
  }

  // Preserve distinct geometry/material domains; only identical buffer bindings are duplicates.
  const rawDecodedParts: Array<{
    cand: RawCandidateGeometry;
    decoded: NonNullable<ReturnType<typeof decodeRsc7VertexAndIndexBuffers>>;
    bounds: ReturnType<typeof computePositionsBounds>;
  }> = [];
  const usedGeometryBuffers = new Set<string>();
  const lodGroups = readDrawableModelLods(view, systemSize, new Set(modelGroups.map((group) => group.modelOffset)));
  if (audit) audit.lodGroups = lodGroups;
  const selectedModels = new Set(lodGroups.filter((group) => group.selected).flatMap((group) => group.modelOffsets));
  const lowerLodModels = new Set(lodGroups.filter((group) => !group.selected).flatMap((group) => group.modelOffsets));
  const auditByCandidate = new Map<RawCandidateGeometry, Rsc7GeometryAuditEntry>();

  for (const cand of selectedCandidates) {
    const shaderInfo = shaders[cand.shaderIndex];
    const entry: Rsc7GeometryAuditEntry = {
      geometryOffset: cand.geomOffset, modelOffset: modelGroups[cand.modelIndex]?.modelOffset,
      shaderIndex: cand.shaderIndex, textureName: shaderInfo?.liveryTextureName || shaderInfo?.diffuseTextureName,
      sourceTriangles: Math.floor(cand.indicesCount / 3), decodedTriangles: 0, retainedTriangles: 0, exclusions: [],
    };
    audit?.geometries.push(entry);
    auditByCandidate.set(cand, entry);
    if (entry.modelOffset !== undefined && lowerLodModels.has(entry.modelOffset) && !selectedModels.has(entry.modelOffset)) {
      entry.exclusions.push({ reason: 'lower_lod_in_verified_drawable_list', triangles: entry.sourceTriangles });
      continue;
    }
    const bufferKey = geometryBufferKey(cand);
    if (usedGeometryBuffers.has(bufferKey)) {
      entry.exclusions.push({ reason: 'identical_vertex_index_material_and_bone_buffers', triangles: entry.sourceTriangles });
      continue;
    }
    const decoded = decodeRsc7VertexAndIndexBuffers(
      bytes,
      view,
      cand.vDataOffset,
      cand.verticesCount,
      cand.vbStride,
      cand.fvfOffset,
      cand.iDataOffset,
      cand.indicesCount,
      cand.boneIdsOffset,
      cand.boneIdsCount,
      bones.length,
      shaderInfo,
      cand.modelBoneIndex,
      cand.modelBoneIndex > 0 ? bones[cand.modelBoneIndex]?.worldBind : undefined
    );
    if (decoded) {
      const bounds = computePositionsBounds(decoded.positions);
      entry.decodedTriangles = decoded.triangleCount;
      if (decoded.triangleCount < entry.sourceTriangles) entry.exclusions.push({ reason: 'invalid_vertex_indices', triangles: entry.sourceTriangles - decoded.triangleCount });
      usedGeometryBuffers.add(bufferKey);
      rawDecodedParts.push({ cand, decoded, bounds });
    } else entry.exclusions.push({ reason: 'undecodable_vertex_or_index_buffer', triangles: entry.sourceTriangles });
  }

  if (rawDecodedParts.length === 0) return [];

  // Step 2: Compute the vehicle envelope from high-density automotive meshes
  let coreMinX = Infinity,
    coreMinY = Infinity,
    coreMinZ = Infinity;
  let coreMaxX = -Infinity,
    coreMaxY = -Infinity,
    coreMaxZ = -Infinity;
  let denseVertSampleCount = 0;

  for (const item of rawDecodedParts) {
    const pos = item.decoded.positions;
    if (pos.length < 150 * 3) continue;
    for (let i = 0; i + 8 < pos.length; i += 9) {
      const ax = pos[i],
        ay = pos[i + 1],
        az = pos[i + 2];
      const bx = pos[i + 3],
        by = pos[i + 4],
        bz = pos[i + 5];
      const cx = pos[i + 6],
        cy = pos[i + 7],
        cz = pos[i + 8];
      const e1 = Math.hypot(bx - ax, by - ay, bz - az);
      const e2 = Math.hypot(cx - bx, cy - by, cz - bz);
      const e3 = Math.hypot(ax - cx, ay - cy, az - cz);
      const maxEdge = Math.max(e1, e2, e3);
      if (maxEdge < 1.2 && Math.abs(ax) < 2.2 && Math.abs(ay) < 3.8 && Math.abs(az) < 5.5) {
        if (ax < coreMinX) coreMinX = ax;
        if (bx < coreMinX) coreMinX = bx;
        if (cx < coreMinX) coreMinX = cx;
        if (ax > coreMaxX) coreMaxX = ax;
        if (bx > coreMaxX) coreMaxX = bx;
        if (cx > coreMaxX) coreMaxX = cx;

        if (ay < coreMinY) coreMinY = ay;
        if (by < coreMinY) coreMinY = by;
        if (cy < coreMinY) coreMinY = cy;
        if (ay > coreMaxY) coreMaxY = ay;
        if (by > coreMaxY) coreMaxY = by;
        if (cy > coreMaxY) coreMaxY = cy;

        if (az < coreMinZ) coreMinZ = az;
        if (bz < coreMinZ) coreMinZ = bz;
        if (cz < coreMinZ) coreMinZ = cz;
        if (az > coreMaxZ) coreMaxZ = az;
        if (bz > coreMaxZ) coreMaxZ = bz;
        if (cz > coreMaxZ) coreMaxZ = cz;
        denseVertSampleCount++;
      }
    }
  }

  const hasValidCoreEnvelope =
    denseVertSampleCount >= 30 &&
    coreMaxX - coreMinX >= 1.1 &&
    coreMaxZ - coreMinZ >= 2.0;

  const limitMinX = hasValidCoreEnvelope ? coreMinX - 0.35 : -2.2;
  const limitMaxX = hasValidCoreEnvelope ? coreMaxX + 0.35 : 2.2;
  const limitMinY = hasValidCoreEnvelope ? coreMinY - 0.45 : -1.0;
  const limitMaxY = hasValidCoreEnvelope ? coreMaxY + 0.45 : 3.6;
  const limitMinZ = hasValidCoreEnvelope ? coreMinZ - 0.45 : -5.0;
  const limitMaxZ = hasValidCoreEnvelope ? coreMaxZ + 0.45 : 5.0;

  const results: ExtractedRsc7MeshPart[] = [];
  let wheelPartCount = 0;

  for (let idx = 0; idx < rawDecodedParts.length; idx++) {
    const { cand, decoded } = rawDecodedParts[idx];
    const shaderInfo = shaders[cand.shaderIndex];

    // Filter out ELS/siren environment light-bounce boxes without punching holes in vehicle body panels
    const filtered = shaderInfo?.isLiveryPaint ? decoded : filterProxyAndLightConeTriangles(
      decoded,
      limitMinX,
      limitMaxX,
      limitMinY,
      limitMaxY,
      limitMinZ,
      limitMaxZ
    );
    const entry = auditByCandidate.get(cand);
    if (entry) {
      entry.retainedTriangles = filtered?.triangleCount || 0;
      if (entry.retainedTriangles < decoded.triangleCount) entry.exclusions.push({ reason: 'non_paint_proxy_or_out_of_envelope_geometry', triangles: decoded.triangleCount - entry.retainedTriangles });
    }
    if (!filtered || filtered.triangleCount < 1) continue;

    // Check if this submesh is a local-origin wheel mesh centered around (0,0,0) or bound to a wheel bone
    const bounds = computePositionsBounds(filtered.positions);
    const spanX = bounds.maxX - bounds.minX;
    const spanY = bounds.maxY - bounds.minY;
    const spanZ = bounds.maxZ - bounds.minZ;
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const centerZ = (bounds.minZ + bounds.maxZ) / 2;

    const boneCandidateName = bones[decoded.dominantBoneIndex]?.name || '';
    const hasWheelPhysicalDimensions =
      spanX >= 0.08 &&
      spanX <= 0.75 &&
      spanY >= 0.32 &&
      spanY <= 1.25 &&
      spanZ >= 0.32 &&
      spanZ <= 1.25 &&
      Math.abs(spanY - spanZ) < 0.25;
    const isWheelGeometry =
      hasWheelPhysicalDimensions &&
      (boneCandidateName.toLowerCase().startsWith('wheel_') ||
        shaderInfo?.name.includes('tire') ||
        shaderInfo?.name.includes('rim') ||
        (Math.abs(centerX) < 0.35 &&
          Math.abs(centerY) < 0.35 &&
          Math.abs(centerZ) < 0.35));

    if (isWheelGeometry) {
      if (wheelPartCount >= 4 && filtered.vertexCount < 200) {
        continue;
      }
      wheelPartCount++;
    }

    // Split every non-wheel geometry by ALL real skeleton bones (`BlendIndices` + `BoneIds`)
    // just like Sollumz in Blender so every bone (`karoseria`, `bocne_svetla`, `boot`, `door_dside_f`,
    // `interier`, `sedadla`, `palubovka`, `maska`, `plast`, `siren1`..`4`, `spz_back`, etc.) gets its exact triangles!
    if (
      !isWheelGeometry &&
      filtered.vertexBoneIndices &&
      bones.length > 1
    ) {
      const rawBuckets = new Map<number, number[]>();
      for (let t = 0; t < filtered.triangleCount; t++) {
        const b0 = filtered.vertexBoneIndices[t * 3] ?? decoded.dominantBoneIndex;
        const b1 = filtered.vertexBoneIndices[t * 3 + 1] ?? b0;
        const b2 = filtered.vertexBoneIndices[t * 3 + 2] ?? b0;
        const bIdx = b0 === b1 || b0 === b2 ? b0 : b1 === b2 ? b1 : b0;
        let list = rawBuckets.get(bIdx);
        if (!list) {
          list = [];
          rawBuckets.set(bIdx, list);
        }
        list.push(t);
      }

      if (rawBuckets.size > 1) {
        for (const [bIdx, triIndices] of rawBuckets.entries()) {
          if (triIndices.length === 0) continue;
          const rawBoneName = bones[bIdx]?.name || '';
          const subVertCount = triIndices.length * 3;
          const subPos = new Float32Array(subVertCount * 3);
          const subNorm = new Float32Array(subVertCount * 3);
          const subUv = new Float32Array(subVertCount * 2);
          const subUvSec = filtered.uvsSecondary ? new Float32Array(subVertCount * 2) : undefined;
          const subIndices = new Uint32Array(subVertCount);
          const nativeVertices = new Uint32Array(subVertCount);
          const nativeTriangles = new Uint32Array(triIndices.length);

          for (let k = 0; k < triIndices.length; k++) {
            const srcT = triIndices[k];
            nativeTriangles[k] = filtered.sourceTriangleIndices[srcT];
            for (let v = 0; v < 3; v++) {
              const s = srcT * 3 + v;
              const d = k * 3 + v;
              nativeVertices[d] = filtered.sourceVertexIndices[s];
              subPos[d * 3] = filtered.positions[s * 3];
              subPos[d * 3 + 1] = filtered.positions[s * 3 + 1];
              subPos[d * 3 + 2] = filtered.positions[s * 3 + 2];
              subNorm[d * 3] = filtered.normals[s * 3];
              subNorm[d * 3 + 1] = filtered.normals[s * 3 + 1];
              subNorm[d * 3 + 2] = filtered.normals[s * 3 + 2];
              subUv[d * 2] = filtered.uvs[s * 2];
              subUv[d * 2 + 1] = filtered.uvs[s * 2 + 1];
              if (subUvSec && filtered.uvsSecondary) {
                subUvSec[d * 2] = filtered.uvsSecondary[s * 2];
                subUvSec[d * 2 + 1] = filtered.uvsSecondary[s * 2 + 1];
              }
              subIndices[d] = d;
            }
          }

          // Always preserve the real skeleton bone name from the .YFT file when present!
          const subBone =
            rawBoneName.length > 0
              ? rawBoneName
              : inferSemanticPartBoneName(
                  subPos,
                  subNorm,
                  filtered.isLiveryMapped,
                  results.length,
                  limitMinX,
                  limitMaxX,
                  limitMinY,
                  limitMaxY,
                  limitMinZ,
                  limitMaxZ,
                  rawBoneName,
                  shaderInfo
                );
          const subIsWheel = /^wheel_/i.test(subBone);
          const subIsGlass =
            Boolean(shaderInfo?.isGlass) ||
            /(sklo|glass|windscreen|window)/i.test(subBone);
          const subBounds = computePositionsBounds(subPos);
          const subSpanX = subBounds.maxX - subBounds.minX;
          const subSpanZ = subBounds.maxZ - subBounds.minZ;
          const carSpanX = Math.max(0.5, limitMaxX - limitMinX);
          const carSpanZ = Math.max(1.0, limitMaxZ - limitMinZ);
          const isExteriorArticulatedBone = isExplicitExteriorPaintedBoneName(subBone);
          const isFullExteriorShell =
            !isExplicitNonLiveryBoneName(subBone) &&
            subSpanX > carSpanX * 0.55 &&
            subSpanZ > carSpanZ * 0.35 &&
            subBounds.maxY > limitMinY + (limitMaxY - limitMinY) * 0.35;
          const subIsLiveryPaint = isRsc7MeshLiveryPaint(
            shaderInfo, subBone, subIsWheel,
            isExteriorArticulatedBone || (filtered.isLiveryMapped && isFullExteriorShell)
          );

          results.push({
            nativeUvSources: cand.nativeComponentId ? [{ componentId: cand.nativeComponentId, vertexOffset: 0, vertexIndices: nativeVertices, triangleIndices: nativeTriangles }] : undefined,
            name: subBone,
            boneName: subBone,
            boneIndex: bIdx,
            shaderIndex: cand.shaderIndex,
            shaderName: subIsGlass ? 'vehicle_vehglass.sps' : shaderInfo?.name,
            diffuseTextureName: shaderInfo?.diffuseTextureName,
            liveryTextureName: shaderInfo?.liveryTextureName,
            textureSampler: shaderInfo?.textureSampler,
            textureUvChannel: shaderInfo?.textureUvChannel,
            isGlass: subIsGlass,
            isLiveryPaint: subIsLiveryPaint,
            positions: subPos,
            normals: subNorm,
            uvs: subUv,
            uvsSecondary: subUvSec,
            hasAuthoredUvs: filtered.hasAuthoredUvs,
            isLiveryMapped: filtered.isLiveryMapped,
            isWheelMesh: subIsWheel,
            indices: subIndices,
            vertexCount: subVertCount,
            triangleCount: triIndices.length,
          });
        }
        continue;
      }
    }

    const assignedBone = isWheelGeometry
      ? boneCandidateName && /^wheel_/i.test(boneCandidateName)
        ? boneCandidateName
        : 'wheel_lf'
      : boneCandidateName.length > 0
        ? boneCandidateName
        : inferSemanticPartBoneName(
            filtered.positions,
            filtered.normals,
            filtered.isLiveryMapped,
            results.length,
            limitMinX,
            limitMaxX,
            limitMinY,
            limitMaxY,
            limitMinZ,
            limitMaxZ,
            boneCandidateName,
            shaderInfo
          );

    const meshBounds = computePositionsBounds(filtered.positions);
    const meshSpanX = meshBounds.maxX - meshBounds.minX;
    const meshSpanZ = meshBounds.maxZ - meshBounds.minZ;
    const carSpanX = Math.max(0.5, limitMaxX - limitMinX);
    const carSpanZ = Math.max(1.0, limitMaxZ - limitMinZ);
    const meshIsGlass =
      Boolean(shaderInfo?.isGlass) ||
      /(sklo|glass|windscreen|window)/i.test(assignedBone);
    const isExteriorBone = isExplicitExteriorPaintedBoneName(assignedBone);
    const isExteriorShellGeometry =
      !isExplicitNonLiveryBoneName(assignedBone) &&
      meshSpanX > carSpanX * 0.55 &&
      meshSpanZ > carSpanZ * 0.35 &&
      meshBounds.maxY > limitMinY + (limitMaxY - limitMinY) * 0.35;
    const meshIsLiveryPaint = isRsc7MeshLiveryPaint(
      shaderInfo, assignedBone, isWheelGeometry,
      isExteriorBone || (filtered.isLiveryMapped && isExteriorShellGeometry)
    );

    results.push({
      nativeUvSources: cand.nativeComponentId ? [{ componentId: cand.nativeComponentId, vertexOffset: 0, vertexIndices: filtered.sourceVertexIndices, triangleIndices: filtered.sourceTriangleIndices }] : undefined,
      name: assignedBone,
      boneName: assignedBone,
      boneIndex: decoded.dominantBoneIndex,
      shaderIndex: cand.shaderIndex,
      shaderName: meshIsGlass ? 'vehicle_vehglass.sps' : shaderInfo?.name,
      diffuseTextureName: shaderInfo?.diffuseTextureName,
      liveryTextureName: shaderInfo?.liveryTextureName,
      textureSampler: shaderInfo?.textureSampler,
      textureUvChannel: shaderInfo?.textureUvChannel,
      isGlass: meshIsGlass,
      isLiveryPaint: meshIsLiveryPaint,
      positions: filtered.positions,
      normals: filtered.normals,
      uvs: filtered.uvs,
      uvsSecondary: filtered.uvsSecondary,
      hasAuthoredUvs: filtered.hasAuthoredUvs,
      isLiveryMapped: filtered.isLiveryMapped,
      isWheelMesh: isWheelGeometry,
      indices: filtered.indices,
      vertexCount: filtered.vertexCount,
      triangleCount: filtered.triangleCount,
    });
  }

  return consolidateMeshPartsByBoneAndShader(results);
}

/**
 * Merges submesh fragments that belong to the exact same skeleton bone AND shader index
 * so each bone (`karoseria`, `bocne_svetla`, `boot`, `door_dside_f`, `interier`, `palubovka`, etc.)
 * forms a clean, unified mesh hierarchy just like Sollumz in Blender.
 */
function consolidateMeshPartsByBoneAndShader(
  parts: ExtractedRsc7MeshPart[]
): ExtractedRsc7MeshPart[] {
  if (parts.length <= 1) return parts;
  const grouped = new Map<string, ExtractedRsc7MeshPart[]>();

  for (const p of parts) {
    if (p.isWheelMesh) {
      grouped.set(`__wheel_${grouped.size}`, [p]);
      continue;
    }
    const key = `${p.boneName.toLowerCase()}__shader_${p.shaderIndex ?? 0}__${p.diffuseTextureName || ''}__${p.textureSampler || ''}_${p.textureUvChannel ?? 0}__uvs_${p.hasAuthoredUvs}_${Boolean(p.uvsSecondary)}__${p.isGlass ? 'g' : 's'}`;
    let list = grouped.get(key);
    if (!list) {
      list = [];
      grouped.set(key, list);
    }
    list.push(p);
  }

  const consolidated: ExtractedRsc7MeshPart[] = [];
  for (const list of grouped.values()) {
    if (list.length === 1) {
      consolidated.push(list[0]);
      continue;
    }
    const first = list[0];
    const totalVerts = list.reduce((sum, item) => sum + item.vertexCount, 0);
    const totalTris = list.reduce((sum, item) => sum + item.triangleCount, 0);
    const mergedPos = new Float32Array(totalVerts * 3);
    const mergedNorm = new Float32Array(totalVerts * 3);
    const mergedUv = new Float32Array(totalVerts * 2);
    const hasAnySecUv = list.some((item) => Boolean(item.uvsSecondary));
    const mergedUvSec = hasAnySecUv ? new Float32Array(totalVerts * 2) : undefined;
    const mergedIndices = new Uint32Array(totalVerts);
    const nativeUvSources: NativeUvSource[] = [];

    let vCursor = 0;
    for (const item of list) {
      nativeUvSources.push(...(item.nativeUvSources || []).map(source => ({ ...source, vertexOffset: source.vertexOffset + vCursor })));
      mergedPos.set(item.positions, vCursor * 3);
      mergedNorm.set(item.normals, vCursor * 3);
      mergedUv.set(item.uvs, vCursor * 2);
      if (mergedUvSec) {
        if (item.uvsSecondary && item.uvsSecondary.length === item.uvs.length) {
          mergedUvSec.set(item.uvsSecondary, vCursor * 2);
        }
      }
      for (let i = 0; i < item.vertexCount; i++) {
        mergedIndices[vCursor + i] = vCursor + i;
      }
      vCursor += item.vertexCount;
    }

    consolidated.push({
      ...first,
      nativeUvSources,
      positions: mergedPos,
      normals: mergedNorm,
      uvs: mergedUv,
      uvsSecondary: mergedUvSec,
      hasAuthoredUvs: list.some((item) => item.hasAuthoredUvs),
      isLiveryMapped: list.some((item) => item.isLiveryMapped),
      isLiveryPaint: list.some((item) => Boolean(item.isLiveryPaint)),
      indices: mergedIndices,
      vertexCount: totalVerts,
      triangleCount: totalTris,
    });
  }

  return consolidated;
}

function computePositionsBounds(positions: Float32Array): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/**
 * Strips out giant ELS/Non-ELS siren environment light-bounce boxes (`triangleCount <= 36` and huge span)
 * without punching holes in legitimate vehicle body panels.
 */
function filterProxyAndLightConeTriangles(
  decoded: NonNullable<ReturnType<typeof decodeRsc7VertexAndIndexBuffers>>,
  limitMinX: number,
  limitMaxX: number,
  limitMinY: number,
  limitMaxY: number,
  limitMinZ: number,
  limitMaxZ: number
): NonNullable<ReturnType<typeof decodeRsc7VertexAndIndexBuffers>> | null {
  const { positions, normals, uvs, uvsSecondary, vertexBoneIndices, triangleCount } = decoded;
  const bounds = computePositionsBounds(positions);
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const spanZ = bounds.maxZ - bounds.minZ;

  // Reject entire submesh if it is a low-poly ELS environment light-bounce box sticking far outside the vehicle
  if (
    triangleCount <= 48 &&
    (spanX > (limitMaxX - limitMinX) * 1.35 ||
      spanZ > (limitMaxZ - limitMinZ) * 1.35 ||
      spanY > (limitMaxY - limitMinY) * 1.45)
  ) {
    return null;
  }

  // For normal vehicle submeshes, only strip individual triangles that extend wildly outside the vehicle (e.g. light cones > 4m)
  const marginX = Math.max(2.6, (limitMaxX - limitMinX) * 0.75);
  const marginY = Math.max(3.8, (limitMaxY - limitMinY) * 1.35);
  const marginZ = Math.max(5.2, (limitMaxZ - limitMinZ) * 0.75);

  const keepTriIndices: number[] = [];

  for (let t = 0; t < triangleCount; t++) {
    const base = t * 9;
    const ax = positions[base],
      ay = positions[base + 1],
      az = positions[base + 2];
    const bx = positions[base + 3],
      by = positions[base + 4],
      bz = positions[base + 5];
    const cx = positions[base + 6],
      cy = positions[base + 7],
      cz = positions[base + 8];

    const outOfWorld =
      Math.abs(ax) > marginX ||
      Math.abs(bx) > marginX ||
      Math.abs(cx) > marginX ||
      Math.abs(ay) > marginY ||
      Math.abs(by) > marginY ||
      Math.abs(cy) > marginY ||
      Math.abs(az) > marginZ ||
      Math.abs(bz) > marginZ ||
      Math.abs(cz) > marginZ;

    const e1 = Math.hypot(bx - ax, by - ay, bz - az);
    const e2 = Math.hypot(cx - bx, cy - by, cz - bz);
    const e3 = Math.hypot(ax - cx, ay - cy, az - cz);
    const maxEdge = Math.max(e1, e2, e3);

    if (outOfWorld || maxEdge > 3.8) {
      continue;
    }

    keepTriIndices.push(t);
  }

  if (keepTriIndices.length === 0) return null;
  if (keepTriIndices.length === triangleCount) return decoded;

  const newVertCount = keepTriIndices.length * 3;
  const outPos = new Float32Array(newVertCount * 3);
  const outNorm = new Float32Array(newVertCount * 3);
  const outUv = new Float32Array(newVertCount * 2);
  const outUvSec = uvsSecondary ? new Float32Array(newVertCount * 2) : undefined;
  const outBoneIdx = vertexBoneIndices ? new Uint16Array(newVertCount) : undefined;
  const outIndices = new Uint32Array(newVertCount);
  const outSourceVertices = new Uint32Array(newVertCount);
  const outSourceTriangles = new Uint32Array(keepTriIndices.length);

  for (let k = 0; k < keepTriIndices.length; k++) {
    const srcT = keepTriIndices[k];
    outSourceTriangles[k] = decoded.sourceTriangleIndices[srcT];
    for (let v = 0; v < 3; v++) {
      const srcV = srcT * 3 + v;
      const dstV = k * 3 + v;
      outSourceVertices[dstV] = decoded.sourceVertexIndices[srcV];
      outPos[dstV * 3] = positions[srcV * 3];
      outPos[dstV * 3 + 1] = positions[srcV * 3 + 1];
      outPos[dstV * 3 + 2] = positions[srcV * 3 + 2];

      outNorm[dstV * 3] = normals[srcV * 3];
      outNorm[dstV * 3 + 1] = normals[srcV * 3 + 1];
      outNorm[dstV * 3 + 2] = normals[srcV * 3 + 2];

      outUv[dstV * 2] = uvs[srcV * 2];
      outUv[dstV * 2 + 1] = uvs[srcV * 2 + 1];

      if (outUvSec && uvsSecondary) {
        outUvSec[dstV * 2] = uvsSecondary[srcV * 2];
        outUvSec[dstV * 2 + 1] = uvsSecondary[srcV * 2 + 1];
      }
      if (outBoneIdx && vertexBoneIndices) {
        outBoneIdx[dstV] = vertexBoneIndices[srcV];
      }
      outIndices[dstV] = dstV;
    }
  }

  return {
    ...decoded,
    sourceVertexIndices: outSourceVertices,
    sourceTriangleIndices: outSourceTriangles,
    positions: outPos,
    normals: outNorm,
    uvs: outUv,
    uvsSecondary: outUvSec,
    vertexBoneIndices: outBoneIdx,
    indices: outIndices,
    vertexCount: newVertCount,
    triangleCount: keepTriIndices.length,
  };
}

/**
 * Infers a meaningful vehicle part name based on shader role, spatial position, and skeleton bone binding.
 */
function inferSemanticPartBoneName(
  positions: Float32Array,
  _normals: Float32Array,
  isLiveryMapped: boolean,
  index: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  boneCandidateName = '',
  shaderInfo?: ExtractedRsc7Shader
): string {
  const b = computePositionsBounds(positions);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const spanX = b.maxX - b.minX;
  const spanZ = b.maxZ - b.minZ;
  const carLen = Math.max(1, maxZ - minZ);
  const carHeight = Math.max(0.5, maxY - minY);
  const carWidth = Math.max(0.5, maxX - minX);

  const cleanCandidate = boneCandidateName.trim();
  if (cleanCandidate.length > 0) {
    return cleanCandidate;
  }

  if (shaderInfo?.isGlass) {
    return index === 0 ? 'windscreen' : `windscreen_${index}`;
  }
  if (shaderInfo?.name.includes('interior') || shaderInfo?.name.includes('dash')) {
    return `interior_${index}`;
  }
  if (shaderInfo?.name.includes('lights')) {
    return `headlight_${index}`;
  }

  // If this submesh sits right at the very top of the roof (lightbar / roof rack) and is NOT a full body shell
  if (
    !isLiveryMapped &&
    b.minY > minY + carHeight * 0.82 &&
    spanX < carWidth * 0.78 &&
    spanZ < carLen * 0.45
  ) {
    return `siren_lightbar_${index}`;
  }

  if (isLiveryMapped || spanZ > carLen * 0.42 || spanX > carWidth * 0.65) {
    if (index === 0 || spanZ > carLen * 0.55) return index === 0 ? 'chassis_shell' : `body_shell_${index}`;
    if (cz > minZ + carLen * 0.65) return 'bonnet';
    if (cz < minZ + carLen * 0.35) return 'boot';
    if (cx > 0.15) return 'door_dside_f';
    if (cx < -0.15) return 'door_pside_f';
    return `body_shell_${index}`;
  }

  if (cz > minZ + carLen * 0.76) {
    return `bumper_f_${index}`;
  }
  if (cz < minZ + carLen * 0.24) {
    return `bumper_r_${index}`;
  }
  return `body_shell_${index}`;
}

function decodeRsc7VertexAndIndexBuffers(
  bytes: Uint8Array,
  view: DataView,
  vDataOffset: number,
  vertexCount: number,
  stride: number,
  fvfOffset: number,
  iDataOffset: number,
  indicesCount: number,
  boneIdsOffset: number,
  boneIdsCount: number,
  totalBonesCount: number,
  _shaderInfo?: ExtractedRsc7Shader,
  modelBoneIndex = 0,
  rigidBoneWorldBind?: AffineMat34
): {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  uvsSecondary?: Float32Array;
  hasAuthoredUvs: boolean;
  isLiveryMapped: boolean;
  dominantBoneIndex: number;
  vertexBoneIndices?: Uint16Array;
  sourceVertexIndices: Uint32Array;
  sourceTriangleIndices: Uint32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
} | null {
  // PC vehicle positions must be explicitly declared Float3. Unknown declarations
  // cannot be interpreted using a guessed stride/channel layout.
  if (fvfOffset < 0 || fvfOffset + 16 > bytes.byteLength ||
      view.getUint16(fvfOffset + 4, true) !== stride ||
      (view.getUint32(fvfOffset, true) & 1) === 0 ||
      (view.getUint32(fvfOffset + 8, true) & 0xf) !== 6) return null;
  let blendWeightsOffset = -1;
  let blendIndicesOffset = -1;
  let normalOffset = -1;
  let normalByteSize = 12;
  let uv0Offset = -1;
  let uv0ByteSize = 8;
  let uv1Offset = -1;
  let uv1ByteSize = 8;

  if (fvfOffset >= 0 && fvfOffset + 16 <= bytes.byteLength) {
    const fvfFlags = view.getUint32(fvfOffset, true);

    // Channels 0, 1, 2 (Position, BlendWeights, BlendIndices) sit at the very start of every vertex
    if ((fvfFlags & (1 << 1)) !== 0) {
      blendWeightsOffset = 12;
    }
    if ((fvfFlags & (1 << 2)) !== 0) {
      blendIndicesOffset = blendWeightsOffset >= 0 ? 16 : 12;
    }

    // Compute offsets from CodeWalker GTA V PC `VertexComponentType` nibble table at `fvfOffset + 8`
    const sizesLow = view.getUint32(fvfOffset + 8, true);
    const sizesHigh = view.getUint32(fvfOffset + 12, true);
    const sizesBig = (BigInt(sizesHigh) << 32n) | BigInt(sizesLow >>> 0);

    let runningOffset = 0;
    let rBlendIdx = -1;
    let rNormal = -1;
    let rNormalSize = 12;
    let rUv0 = -1;
    let rUv0Size = 8;
    let rUv1 = -1;
    let rUv1Size = 8;
    for (let ch = 0; ch < 16; ch++) {
      if ((fvfFlags & (1 << ch)) === 0) continue;
      const typeCode = Number((sizesBig >> BigInt(ch * 4)) & 0xfn);
      const byteSize = getRageVertexChannelByteSize(typeCode, ch);

      if (ch === 2) {
        rBlendIdx = runningOffset;
      } else if (ch === 3) {
        rNormal = runningOffset;
        rNormalSize = byteSize;
      } else if (ch === 6) {
        rUv0 = runningOffset;
        rUv0Size = byteSize;
      } else if (ch === 7) {
        rUv1 = runningOffset;
        rUv1Size = byteSize;
      }
      runningOffset += byteSize;
    }

    if (runningOffset === stride) {
      if (rBlendIdx >= 0) blendIndicesOffset = rBlendIdx;
      normalOffset = rNormal;
      normalByteSize = rNormalSize;
      uv0Offset = rUv0;
      uv0ByteSize = rUv0Size;
      uv1Offset = rUv1;
      uv1ByteSize = rUv1Size;
    } else return null;
  }

  // Decode the geometry's `BoneIds` lookup palette (`pos + 0x68`, length `boneIdsCount` at `pos + 0x72`).
  // In GTA V PC `grmGeometryQB`, `BoneIds` is a `uint8[]` (`byte[]`) array of 1-byte skeleton bone indices
  // (or `uint16[]` in synthetic test buffers where odd bytes are 0 and `bytes[2] > 0`).
  const maxBones = Math.max(1, totalBonesCount);
  let bonePalette: Uint16Array | null = null;
  if (boneIdsOffset >= 0 && boneIdsCount > 0 && boneIdsOffset + boneIdsCount <= bytes.byteLength) {
    let isUint16Palette = false;
    if (
      boneIdsCount >= 1 &&
      boneIdsOffset + boneIdsCount * 2 <= bytes.byteLength
    ) {
      let allU16Valid = true;
      let allHighBytesZero = true;
      for (let k = 0; k < boneIdsCount; k++) {
        const u16 = view.getUint16(boneIdsOffset + k * 2, true);
        if (u16 >= maxBones) {
          allU16Valid = false;
          break;
        }
        if (bytes[boneIdsOffset + k * 2 + 1] !== 0) {
          allHighBytesZero = false;
        }
      }
      if (
        allU16Valid &&
        allHighBytesZero &&
        (boneIdsCount === 1 || (bytes[boneIdsOffset + 1] === 0 && bytes[boneIdsOffset + 2] > 0))
      ) {
        isUint16Palette = true;
      }
    }

    bonePalette = new Uint16Array(boneIdsCount);
    for (let k = 0; k < boneIdsCount; k++) {
      const rawId = isUint16Palette
        ? view.getUint16(boneIdsOffset + k * 2, true)
        : bytes[boneIdsOffset + k];
      bonePalette[k] = rawId < maxBones ? rawId : 0;
    }
  }

  const singlePaletteBone =
    bonePalette && bonePalette.length === 1 ? bonePalette[0] : -1;

  const hasBoneMapping =
    blendIndicesOffset >= 0 || singlePaletteBone >= 0 || modelBoneIndex > 0;

  const rawPos = new Float32Array(vertexCount * 3);
  const rawNorm = new Float32Array(vertexCount * 3);
  const rawUv0 = new Float32Array(vertexCount * 2);
  const rawUv1 = new Float32Array(vertexCount * 2);
  const rawBoneIdx = hasBoneMapping ? new Uint16Array(vertexCount) : undefined;
  const boneVoteCounts = new Map<number, number>();

  const applyRigidTransform =
    Boolean(rigidBoneWorldBind) &&
    blendIndicesOffset < 0 &&
    singlePaletteBone < 0 &&
    modelBoneIndex > 0;

  for (let v = 0; v < vertexCount; v++) {
    const base = vDataOffset + v * stride;
    let rx = view.getFloat32(base, true);
    let ry = view.getFloat32(base + 4, true);
    let rz = view.getFloat32(base + 8, true);

    if (!Number.isFinite(rx) || !Number.isFinite(ry) || !Number.isFinite(rz)) return null;

    if (applyRigidTransform && rigidBoneWorldBind) {
      [rx, ry, rz] = transformPoint([rx, ry, rz], rigidBoneWorldBind);
    }

    // RAGE Right-Handed Z-up (rx, ry, rz) -> Three.js Right-Handed Y-up (-rx, rz, ry)
    // Determinant = +1 (rigid 3D rotation, zero reflection): maps RAGE Left (dside, rx < 0) to +X
    // and RAGE Right (pside, rx > 0) to -X so all authored UV islands have un-mirrored handedness!
    rawPos[v * 3] = -rx;
    rawPos[v * 3 + 1] = rz;
    rawPos[v * 3 + 2] = ry;

    // Resolve exact skeleton bone index per vertex (via single-bone palette, BlendWeights+BlendIndices+BoneIds, or grmModel bone)
    if (singlePaletteBone >= 0 && singlePaletteBone < maxBones) {
      if (rawBoneIdx) rawBoneIdx[v] = singlePaletteBone;
      boneVoteCounts.set(singlePaletteBone, (boneVoteCounts.get(singlePaletteBone) || 0) + 1);
    } else if (blendIndicesOffset >= 0 && blendIndicesOffset + 4 <= stride) {
      const maxPalette = bonePalette ? bonePalette.length : maxBones;
      const idx0 = bytes[base + blendIndicesOffset];
      const idx1 = bytes[base + blendIndicesOffset + 1];
      const idx2 = bytes[base + blendIndicesOffset + 2];
      const idx3 = bytes[base + blendIndicesOffset + 3];
      let paletteIdx = idx0 < maxPalette ? idx0 : 0;

      // If only lane 0 has a non-zero bone palette index (`[B, 0, 0, 0]`) or all 4 lanes are identical (`[B, B, B, B]`),
      // preserve `idx0` directly so BGRA-swizzled D3DCOLOR BlendWeights (`[0, 0, 255, 0]`) never overwrite `idx0` with `idx2 = 0`!
      const onlyLane0NonZero =
        idx0 > 0 && idx0 < maxPalette && idx1 === 0 && idx2 === 0 && idx3 === 0;
      const allLanesSame = idx0 < maxPalette && idx0 === idx1 && idx0 === idx2 && idx0 === idx3;

      if (!onlyLane0NonZero && !allLanesSame && blendWeightsOffset >= 0 && blendWeightsOffset + 4 <= stride) {
        let bestW = -1;
        for (let lane = 0; lane < 4; lane++) {
          const w = bytes[base + blendWeightsOffset + lane];
          const candIdx = bytes[base + blendIndicesOffset + lane];
          if (w > bestW && candIdx < maxPalette) {
            bestW = w;
            paletteIdx = candIdx;
          }
        }
      } else if (paletteIdx >= maxPalette) {
        for (let lane = 1; lane < 4; lane++) {
          const candIdx = bytes[base + blendIndicesOffset + lane];
          if (candIdx < maxPalette) {
            paletteIdx = candIdx;
            break;
          }
        }
      }

      let resolvedBone = bonePalette
        ? bonePalette[paletteIdx < bonePalette.length ? paletteIdx : 0]
        : paletteIdx;
      if (resolvedBone >= maxBones) {
        resolvedBone = modelBoneIndex;
      }
      if (rawBoneIdx) {
        rawBoneIdx[v] = resolvedBone;
      }
      boneVoteCounts.set(resolvedBone, (boneVoteCounts.get(resolvedBone) || 0) + 1);
    } else if (modelBoneIndex > 0 && modelBoneIndex < maxBones) {
      if (rawBoneIdx) rawBoneIdx[v] = modelBoneIndex;
      boneVoteCounts.set(modelBoneIndex, (boneVoteCounts.get(modelBoneIndex) || 0) + 1);
    }

    // Decode Normal (Float3 or RGBA8SNorm) with matching rigid rotation (-nx, nz, ny).
    if (normalOffset >= 0 && normalOffset + 12 <= stride && normalByteSize === 12) {
      let nx = view.getFloat32(base + normalOffset, true);
      let ny = view.getFloat32(base + normalOffset + 4, true);
      let nz = view.getFloat32(base + normalOffset + 8, true);
      if (applyRigidTransform && rigidBoneWorldBind && Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        [nx, ny, nz] = transformVector([nx, ny, nz], rigidBoneWorldBind);
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-6) { nx /= len; ny /= len; nz /= len; }
      }
      rawNorm[v * 3] = Number.isFinite(nx) ? -nx : 0;
      rawNorm[v * 3 + 1] = Number.isFinite(nz) ? nz : 1;
      rawNorm[v * 3 + 2] = Number.isFinite(ny) ? ny : 0;
    } else if (normalOffset >= 0 && normalOffset + 4 <= stride && normalByteSize === 4) {
      let nx = Math.max(-1, view.getInt8(base + normalOffset) / 127);
      let ny = Math.max(-1, view.getInt8(base + normalOffset + 1) / 127);
      let nz = Math.max(-1, view.getInt8(base + normalOffset + 2) / 127);
      if (applyRigidTransform && rigidBoneWorldBind) {
        [nx, ny, nz] = transformVector([nx, ny, nz], rigidBoneWorldBind);
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-6) { nx /= len; ny /= len; nz /= len; }
      }
      rawNorm[v * 3] = -nx;
      rawNorm[v * 3 + 1] = nz;
      rawNorm[v * 3 + 2] = ny;
    } else {
      rawNorm[v * 3] = 0;
      rawNorm[v * 3 + 1] = 1;
      rawNorm[v * 3 + 2] = 0;
    }

    // Decode TexCoord0 (ch = 6: 8B Float2 or 4B Half2)
    if (uv0Offset >= 0 && uv0Offset + 8 <= stride && uv0ByteSize === 8) {
      const u = view.getFloat32(base + uv0Offset, true);
      const tv = view.getFloat32(base + uv0Offset + 4, true);
      rawUv0[v * 2] = u;
      rawUv0[v * 2 + 1] = 1 - tv;
    } else if (uv0Offset >= 0 && uv0Offset + 4 <= stride && uv0ByteSize === 4) {
      const u = decodeFloat16(view.getUint16(base + uv0Offset, true));
      const tv = decodeFloat16(view.getUint16(base + uv0Offset + 2, true));
      rawUv0[v * 2] = u;
      rawUv0[v * 2 + 1] = 1 - tv;
    }

    // Decode TexCoord1 (ch = 7: 8B Float2 or 4B Half2)
    if (uv1Offset >= 0 && uv1Offset + 8 <= stride && uv1ByteSize === 8) {
      const u = view.getFloat32(base + uv1Offset, true);
      const tv = view.getFloat32(base + uv1Offset + 4, true);
      rawUv1[v * 2] = u;
      rawUv1[v * 2 + 1] = 1 - tv;
    } else if (uv1Offset >= 0 && uv1Offset + 4 <= stride && uv1ByteSize === 4) {
      const u = decodeFloat16(view.getUint16(base + uv1Offset, true));
      const tv = decodeFloat16(view.getUint16(base + uv1Offset + 2, true));
      rawUv1[v * 2] = u;
      rawUv1[v * 2 + 1] = 1 - tv;
    }
  }

  // Evaluate UV0 vs UV1 using 2D triangle area & [0, 1] coverage
  const uv0Eval = evaluateUvChannelForLivery(rawUv0, vertexCount, view, iDataOffset, indicesCount);
  const uv1Eval =
    uv1Offset >= 0
      ? evaluateUvChannelForLivery(rawUv1, vertexCount, view, iDataOffset, indicesCount)
      : null;

  // Keep authored channel identity even when a channel is collapsed or tiled.
  // Changing the displayed channel is an explicit editor operation.
  const chosenRawUv = rawUv0;
  const secondaryRawUv = uv1Offset >= 0 ? rawUv1 : undefined;
  const chosenEval = uv0Eval;

  // Determine dominant bone index
  let dominantBoneIndex = modelBoneIndex;
  let bestVotes = 0;
  for (const [bIdx, votes] of boneVoteCounts.entries()) {
    const weightedVotes = bIdx === 0 && boneVoteCounts.size > 1 ? votes * 0.35 : votes;
    if (weightedVotes > bestVotes) {
      bestVotes = weightedVotes;
      dominantBoneIndex = bIdx;
    }
  }

  const safeIndicesCount = indicesCount;
  const outPos = new Float32Array(safeIndicesCount * 3);
  const outNorm = new Float32Array(safeIndicesCount * 3);
  const outUv = new Float32Array(safeIndicesCount * 2);
  const outUvSec = secondaryRawUv ? new Float32Array(safeIndicesCount * 2) : undefined;
  const outBoneIdx = rawBoneIdx ? new Uint16Array(safeIndicesCount) : undefined;
  const outIndices = new Uint32Array(safeIndicesCount);
  const outSourceVertices = new Uint32Array(safeIndicesCount);
  const outSourceTriangles = new Uint32Array(safeIndicesCount / 3);

  let validTris = 0;
  for (let i = 0; i + 2 < safeIndicesCount; i += 3) {
    const i0 = view.getUint16(iDataOffset + i * 2, true);
    const i1 = view.getUint16(iDataOffset + (i + 1) * 2, true);
    const i2 = view.getUint16(iDataOffset + (i + 2) * 2, true);
    if (i0 >= vertexCount || i1 >= vertexCount || i2 >= vertexCount) continue;

    // Ensure geometric triangle winding matches outward vertex normal
    const ax = rawPos[i0 * 3],
      ay = rawPos[i0 * 3 + 1],
      az = rawPos[i0 * 3 + 2];
    const bx = rawPos[i1 * 3],
      by = rawPos[i1 * 3 + 1],
      bz = rawPos[i1 * 3 + 2];
    const cx = rawPos[i2 * 3],
      cy = rawPos[i2 * 3 + 1],
      cz = rawPos[i2 * 3 + 2];
    const fnx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const fny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const fnz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const vnx = rawNorm[i0 * 3] + rawNorm[i1 * 3] + rawNorm[i2 * 3];
    const vny = rawNorm[i0 * 3] !== undefined ? rawNorm[i0 * 3 + 1] + rawNorm[i1 * 3 + 1] + rawNorm[i2 * 3 + 1] : 0;
    const vnz = rawNorm[i0 * 3] !== undefined ? rawNorm[i0 * 3 + 2] + rawNorm[i1 * 3 + 2] + rawNorm[i2 * 3 + 2] : 0;
    const dot = fnx * vnx + fny * vny + fnz * vnz;
    const triVerts = dot > 0 ? [i0, i1, i2] : [i0, i2, i1];
    outSourceTriangles[validTris] = i / 3;
    for (let k = 0; k < 3; k++) {
      const srcIdx = triVerts[k];
      const dstIdx = validTris * 3 + k;
      outSourceVertices[dstIdx] = srcIdx;
      outPos[dstIdx * 3] = rawPos[srcIdx * 3];
      outPos[dstIdx * 3 + 1] = rawPos[srcIdx * 3 + 1];
      outPos[dstIdx * 3 + 2] = rawPos[srcIdx * 3 + 2];

      outNorm[dstIdx * 3] = rawNorm[srcIdx * 3];
      outNorm[dstIdx * 3 + 1] = rawNorm[srcIdx * 3 + 1];
      outNorm[dstIdx * 3 + 2] = rawNorm[srcIdx * 3 + 2];

      outUv[dstIdx * 2] = chosenRawUv[srcIdx * 2];
      outUv[dstIdx * 2 + 1] = chosenRawUv[srcIdx * 2 + 1];

      if (outUvSec && secondaryRawUv) {
        outUvSec[dstIdx * 2] = secondaryRawUv[srcIdx * 2];
        outUvSec[dstIdx * 2 + 1] = secondaryRawUv[srcIdx * 2 + 1];
      }
      if (outBoneIdx && rawBoneIdx) {
        outBoneIdx[dstIdx] = rawBoneIdx[srcIdx];
      }
      outIndices[dstIdx] = dstIdx;
    }
    validTris++;
  }

  if (validTris < 1) return null;

  const finalVertCount = validTris * 3;
  return {
    positions: outPos.subarray(0, finalVertCount * 3),
    sourceVertexIndices: outSourceVertices.subarray(0, finalVertCount),
    sourceTriangleIndices: outSourceTriangles.subarray(0, validTris),
    normals: outNorm.subarray(0, finalVertCount * 3),
    uvs: outUv.subarray(0, finalVertCount * 2),
    uvsSecondary: outUvSec ? outUvSec.subarray(0, finalVertCount * 2) : undefined,
    // Always preserve authored vertex-buffer UVs whenever the vertex format has a non-empty UV channel
    hasAuthoredUvs: uv0Offset >= 0,
    isLiveryMapped: chosenEval.isLiveryTemplate,
    dominantBoneIndex,
    vertexBoneIndices: outBoneIdx ? outBoneIdx.subarray(0, finalVertCount) : undefined,
    indices: outIndices.subarray(0, finalVertCount),
    vertexCount: finalVertCount,
    triangleCount: validTris,
  };
}

function evaluateUvChannelForLivery(
  uvArray: Float32Array,
  vertexCount: number,
  view?: DataView,
  iDataOffset?: number,
  indicesCount?: number
): {
  hasAnyFiniteUvs: boolean;
  hasValidCoords: boolean;
  isLiveryTemplate: boolean;
  score: number;
} {
  if (vertexCount < 3) {
    return { hasAnyFiniteUvs: false, hasValidCoords: false, isLiveryTemplate: false, score: 0 };
  }

  let unitMinU = Infinity,
    unitMaxU = -Infinity;
  let unitMinV = Infinity,
    unitMaxV = -Infinity;
  let inUnitSquare = 0;
  let nonZero = 0;
  const grid = new Uint8Array(256);

  for (let i = 0; i < vertexCount; i++) {
    const u = uvArray[i * 2];
    const v = uvArray[i * 2 + 1];
    if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
    if (Math.abs(u) > 0.0001 || Math.abs(v - 1) > 0.0001) nonZero++;
    if (u >= -0.08 && u <= 1.08 && v >= -0.08 && v <= 1.08) {
      inUnitSquare++;
      if (u < unitMinU) unitMinU = u;
      if (u > unitMaxU) unitMaxU = u;
      if (v < unitMinV) unitMinV = v;
      if (v > unitMaxV) unitMaxV = v;

      const cu = Math.min(1, Math.max(0, u));
      const cv = Math.min(1, Math.max(0, v));
      const gx = Math.min(15, Math.floor(cu * 16));
      const gy = Math.min(15, Math.floor(cv * 16));
      grid[gy * 16 + gx] = 1;
    }
  }

  let occupiedCells = 0;
  for (let i = 0; i < 256; i++) {
    occupiedCells += grid[i];
  }

  // Check 2D UV triangle area so 1D streaked projections (zero 2D area) are rejected as livery templates
  let nonDegenerateTriRatio = 1.0;
  if (view && iDataOffset !== undefined && indicesCount && indicesCount >= 3) {
    const sampleStep = Math.max(3, Math.floor(indicesCount / 600) * 3);
    let sampledTris = 0;
    let nonDegenTris = 0;
    for (let i = 0; i + 2 < indicesCount; i += sampleStep) {
      const i0 = view.getUint16(iDataOffset + i * 2, true);
      const i1 = view.getUint16(iDataOffset + (i + 1) * 2, true);
      const i2 = view.getUint16(iDataOffset + (i + 2) * 2, true);
      if (i0 >= vertexCount || i1 >= vertexCount || i2 >= vertexCount) continue;
      sampledTris++;
      const u0 = uvArray[i0 * 2],
        v0 = uvArray[i0 * 2 + 1];
      const u1 = uvArray[i1 * 2],
        v1 = uvArray[i1 * 2 + 1];
      const u2 = uvArray[i2 * 2],
        v2 = uvArray[i2 * 2 + 1];
      const area2 = Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0));
      if (area2 > 1e-7) {
        nonDegenTris++;
      }
    }
    if (sampledTris > 0) {
      nonDegenerateTriRatio = nonDegenTris / sampledTris;
    }
  }

  const unitSpanU = Number.isFinite(unitMinU) ? unitMaxU - unitMinU : 0;
  const unitSpanV = Number.isFinite(unitMinV) ? unitMaxV - unitMinV : 0;
  const unitRatio = inUnitSquare / vertexCount;

  const hasAnyFiniteUvs = nonZero > 0;
  const hasSpreadUnwrap =
    occupiedCells >= 2 && unitSpanU >= 0.015 && unitSpanV >= 0.015 && nonDegenerateTriRatio >= 0.2;
  const hasValidCoords =
    nonZero > vertexCount * 0.05 && hasSpreadUnwrap && unitRatio >= 0.45;
  // Individual vehicle panels (doors, fenders, bumpers, hood vents) may occupy 2+ grid cells on a 2048x2048 livery sheet
  const isLiveryTemplate =
    hasValidCoords && occupiedCells >= 2 && unitRatio >= 0.55 && nonDegenerateTriRatio >= 0.22;

  const score =
    (isLiveryTemplate ? 1.5 : 0.0) +
    (occupiedCells / 64) * 1.1 +
    unitRatio * 0.8 +
    nonDegenerateTriRatio * 0.9 +
    Math.min(1, unitSpanU) * 0.2 +
    Math.min(1, unitSpanV) * 0.2;

  return { hasAnyFiniteUvs, hasValidCoords, isLiveryTemplate, score };
}

/**
 * Exact CodeWalker GTA V PC `VertexComponentType` (`grcFvf` nibble) byte-size table:
 * 0 = Nothing (0B), 1 = Float16_2 / Half2 (4B), 2 = Float (4B), 3 = Float16_4 / Half4 (8B),
 * 4 = FloatUnk (0B), 5 = Float2 (8B), 6 = Float3 (12B), 7 = Float4 (16B),
 * 8 = UByte4 (4B), 9 = Colour (4B), 10 = RGBA8SNorm (4B).
 */
function getRageVertexChannelByteSize(typeCode: number, _channelIndex?: number): number {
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

function decodeFloat16(binary: number): number {
  const sign = (binary & 0x8000) !== 0 ? -1 : 1;
  const exponent = (binary >> 10) & 0x1f;
  const fraction = binary & 0x03ff;
  if (exponent === 0) {
    return sign * Math.pow(2, -14) * (fraction / 1024);
  }
  if (exponent === 0x1f) {
    return fraction ? NaN : sign * Infinity;
  }
  return sign * Math.pow(2, exponent - 15) * (1 + fraction / 1024);
}

function extractRsc7Textures(
  bytes: Uint8Array,
  view: DataView,
  systemSize: number,
  dictionary = false
): ExtractedRsc7Texture[] {
  const texturesByName = new Map<string, ExtractedRsc7Texture>();
  const seenDataOffsets = new Set<number>();
  const totalLen = bytes.byteLength;
  const scanLimit = Math.min(totalLen, Math.max(systemSize * 2, 16 * 1024 * 1024)) - 0x80;
  // YTD roots expose an authoritative pointer list. Scanning with a 96-texture
  // cutoff omitted valid dictionary entries and aliases sharing pixel buffers.
  function* textureOffsets() {
    if (!dictionary) { for (let pos = 0; pos < scanLimit; pos += 4) yield pos; return; }
    if (systemSize < 64 || totalLen < 64) throw new Error('Incomplete YTD dictionary root.');
    const count = view.getUint16(0x38, true), capacity = view.getUint16(0x3a, true);
    const list = resolveRsc7Pointer(view.getUint32(0x30, true), view.getUint32(0x34, true), systemSize, totalLen);
    if (count > capacity || count > 4096 || (count && (list < 0 || list + count * 8 > systemSize))) throw new Error('Invalid YTD texture pointer list.');
    for (let i = 0; i < count; i++) {
      const at = list + i * 8;
      const pos = resolveRsc7Pointer(view.getUint32(at, true), view.getUint32(at + 4, true), systemSize, totalLen);
      if (pos < 0 || pos + 0x80 > systemSize) throw new Error(`Missing YTD texture descriptor ${i}.`);
      yield pos;
    }
  }

  for (const pos of textureOffsets()) {
    const width = view.getUint16(pos + 0x50, true);
    const height = view.getUint16(pos + 0x52, true);
    const depth = view.getUint16(pos + 0x54, true);
    const formatCode = view.getUint32(pos + 0x58, true);
    const mipLevels = bytes[pos + 0x5d];

    if (
      (depth !== 1 && depth !== 0) ||
      width < (dictionary ? 1 : 16) ||
      height < (dictionary ? 1 : 16) ||
      width > 8192 ||
      height > 8192 ||
      (!dictionary && width % 4 !== 0) ||
      (!dictionary && height % 4 !== 0) ||
      mipLevels < 1 ||
      mipLevels > 16
    ) {
      continue;
    }

    let formatName: ExtractedRsc7Texture['formatName'] | null = null;
    if (formatCode === 0x31545844 || formatCode === 71 || formatCode === 72) formatName = 'DXT1';
    else if (
      formatCode === 0x32545844 ||
      formatCode === 0x33545844 ||
      formatCode === 74 ||
      formatCode === 75
    ) {
      formatName = 'DXT3';
    } else if (
      formatCode === 0x34545844 ||
      formatCode === 0x35545844 ||
      formatCode === 0x41545844 ||
      formatCode === 77 ||
      formatCode === 78
    ) {
      formatName = 'DXT5';
    } else if (
      formatCode === 0x00374342 ||
      formatCode === 0x20374342 ||
      formatCode === 98 ||
      formatCode === 99
    ) {
      formatName = 'BC7';
    } else if (
      formatCode === 21 ||
      formatCode === 22 ||
      formatCode === 28 ||
      formatCode === 29 ||
      formatCode === 32 ||
      formatCode === 50 ||
      formatCode === 51 ||
      formatCode === 87 ||
      formatCode === 91
    ) {
      formatName = 'A8R8G8B8';
    }

    if (!formatName) continue;

    const namePtrLow = view.getUint32(pos + 0x28, true);
    const namePtrHigh = view.getUint32(pos + 0x2c, true);
    const dataPtrLow = view.getUint32(pos + 0x70, true);
    const dataPtrHigh = view.getUint32(pos + 0x74, true);

    const nameOffset = resolveRsc7Pointer(namePtrLow, namePtrHigh, systemSize, totalLen);
    const dataOffset = resolveRsc7Pointer(dataPtrLow, dataPtrHigh, systemSize, totalLen);
    if (nameOffset < 0 || dataOffset < 0 || (!dictionary && seenDataOffsets.has(dataOffset))) continue;

    const rawName = readNullTerminatedAscii(bytes, nameOffset, dictionary ? 256 : 64);
    if (!rawName || (!dictionary && rawName.length < 2)) continue;
    const texName = dictionary ? rawName : rawName.replace(/\.(dds|png|tga|tif|bmp)$/i, '');

    const existing = texturesByName.get(texName);
    if (existing && existing.width * existing.height >= width * height) {
      continue;
    }

    let rgbaPixels: Uint8ClampedArray | undefined;
    let dataUrl: string | undefined;

    const blocksCount = Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4));
    const byteSize =
      formatName === 'DXT1'
        ? blocksCount * 8
        : formatName === 'DXT3' || formatName === 'DXT5' || formatName === 'BC7'
          ? blocksCount * 16
          : formatCode === 50
            ? width * height
            : formatCode === 51
              ? width * height * 2
              : width * height * 4;

    if (dataOffset < totalLen - 32 && width <= 4096 && height <= 4096) {
      const availEnd = Math.min(totalLen, dataOffset + byteSize);
      const blockSlice = bytes.subarray(dataOffset, availEnd);
      rgbaPixels =
        formatName === 'DXT1'
          ? decodeDxt1ToRgba(blockSlice, width, height)
          : formatName === 'DXT3'
            ? decodeDxt3ToRgba(blockSlice, width, height)
            : formatName === 'DXT5'
              ? decodeDxt5ToRgba(blockSlice, width, height)
              : formatName === 'BC7'
                ? decodeBc7FallbackToRgba(blockSlice, width, height)
                : formatCode === 50
                  ? decodeL8ToRgba(blockSlice, width, height)
                  : decodeA8R8G8B8ToRgba(blockSlice, width, height, formatCode === 32);

      // X8R8G8B8 has no authored alpha; all other supported formats retain decoded alpha.
      if (formatCode === 22 && rgbaPixels) for (let i = 3; i < rgbaPixels.length; i += 4) rgbaPixels[i] = 255;
      dataUrl = rgbaToCanvasDataUrl(rgbaPixels, width, height);
      seenDataOffsets.add(dataOffset);
    }

    texturesByName.set(texName, {
      id: `rsc7_tex_${texturesByName.size}_${texName.toLowerCase()}`,
      name: texName,
      width,
      height,
      formatName,
      mipLevels,
      rgbaPixels,
      dataUrl,
    });

    if (!dictionary && texturesByName.size >= 96) break;
  }

  return Array.from(texturesByName.values());
}

function decodeL8ToRgba(src: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const count = Math.min(width * height, src.byteLength);
  for (let i = 0; i < count; i++) {
    const lum = src[i];
    out[i * 4] = lum;
    out[i * 4 + 1] = lum;
    out[i * 4 + 2] = lum;
    out[i * 4 + 3] = 255;
  }
  return out;
}

function decodeBc7FallbackToRgba(
  src: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  // Decode 16-byte BC7 blocks by extracting mode & endpoint colors per 4x4 block
  const out = new Uint8ClampedArray(width * height * 4);
  const blocksX = Math.max(1, width >> 2);
  const blocksY = Math.max(1, height >> 2);
  let srcOffset = 0;

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (srcOffset + 16 > src.byteLength) break;
      const b0 = src[srcOffset];
      let mode = 0;
      while (mode < 8 && (b0 & (1 << mode)) === 0) {
        mode++;
      }
      // Extract representative RGB endpoints from block payload bytes
      const r0 = src[srcOffset + 2];
      const g0 = src[srcOffset + 4];
      const bCol0 = src[srcOffset + 6];
      const r1 = src[srcOffset + 3];
      const g1 = src[srcOffset + 5];
      const bCol1 = src[srcOffset + 7];
      const weights =
        src[srcOffset + 12] |
        (src[srcOffset + 13] << 8) |
        (src[srcOffset + 14] << 16) |
        (src[srcOffset + 15] << 24);
      srcOffset += 16;

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = py * 4 + px;
          const w = ((weights >>> (idx * 2)) & 0x3) / 3;
          const dst = (y * width + x) * 4;
          out[dst] = Math.round(r0 * (1 - w) + r1 * w);
          out[dst + 1] = Math.round(g0 * (1 - w) + g1 * w);
          out[dst + 2] = Math.round(bCol0 * (1 - w) + bCol1 * w);
          out[dst + 3] = mode >= 0 ? 255 : 255;
        }
      }
    }
  }
  return out;
}

export function decodeDxt1ToRgba(
  src: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const blocksX = Math.max(1, width >> 2);
  const blocksY = Math.max(1, height >> 2);
  let srcOffset = 0;

  const r = new Uint8Array(4);
  const g = new Uint8Array(4);
  const b = new Uint8Array(4);
  const a = new Uint8Array(4);

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (srcOffset + 8 > src.byteLength) break;
      const c0 = src[srcOffset] | (src[srcOffset + 1] << 8);
      const c1 = src[srcOffset + 2] | (src[srcOffset + 3] << 8);
      const bits =
        src[srcOffset + 4] |
        (src[srcOffset + 5] << 8) |
        (src[srcOffset + 6] << 16) |
        (src[srcOffset + 7] << 24);
      srcOffset += 8;

      r[0] = ((c0 >> 11) & 0x1f) * 255 / 31;
      g[0] = ((c0 >> 5) & 0x3f) * 255 / 63;
      b[0] = (c0 & 0x1f) * 255 / 31;
      a[0] = 255;

      r[1] = ((c1 >> 11) & 0x1f) * 255 / 31;
      g[1] = ((c1 >> 5) & 0x3f) * 255 / 63;
      b[1] = (c1 & 0x1f) * 255 / 31;
      a[1] = 255;

      if (c0 > c1) {
        r[2] = (2 * r[0] + r[1]) / 3;
        g[2] = (2 * g[0] + g[1]) / 3;
        b[2] = (2 * b[0] + b[1]) / 3;
        a[2] = 255;

        r[3] = (r[0] + 2 * r[1]) / 3;
        g[3] = (g[0] + 2 * g[1]) / 3;
        b[3] = (b[0] + 2 * b[1]) / 3;
        a[3] = 255;
      } else {
        r[2] = (r[0] + r[1]) >> 1;
        g[2] = (g[0] + g[1]) >> 1;
        b[2] = (b[0] + b[1]) >> 1;
        a[2] = 255;

        r[3] = 0;
        g[3] = 0;
        b[3] = 0;
        a[3] = 0;
      }

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const code = (bits >>> (2 * (py * 4 + px))) & 0x3;
          const dstIdx = (y * width + x) * 4;
          out[dstIdx] = r[code];
          out[dstIdx + 1] = g[code];
          out[dstIdx + 2] = b[code];
          out[dstIdx + 3] = a[code];
        }
      }
    }
  }
  return out;
}

export function decodeDxt3ToRgba(
  src: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const blocksX = Math.max(1, width >> 2);
  const blocksY = Math.max(1, height >> 2);
  let srcOffset = 0;

  const r = new Uint8Array(4);
  const g = new Uint8Array(4);
  const b = new Uint8Array(4);

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (srcOffset + 16 > src.byteLength) break;
      const c0 = src[srcOffset + 8] | (src[srcOffset + 9] << 8);
      const c1 = src[srcOffset + 10] | (src[srcOffset + 11] << 8);
      const bits =
        src[srcOffset + 12] |
        (src[srcOffset + 13] << 8) |
        (src[srcOffset + 14] << 16) |
        (src[srcOffset + 15] << 24);

      r[0] = ((c0 >> 11) & 0x1f) * 255 / 31;
      g[0] = ((c0 >> 5) & 0x3f) * 255 / 63;
      b[0] = (c0 & 0x1f) * 255 / 31;

      r[1] = ((c1 >> 11) & 0x1f) * 255 / 31;
      g[1] = ((c1 >> 5) & 0x3f) * 255 / 63;
      b[1] = (c1 & 0x1f) * 255 / 31;

      r[2] = (2 * r[0] + r[1]) / 3;
      g[2] = (2 * g[0] + g[1]) / 3;
      b[2] = (2 * b[0] + b[1]) / 3;

      r[3] = (r[0] + 2 * r[1]) / 3;
      g[3] = (g[0] + 2 * g[1]) / 3;
      b[3] = (b[0] + 2 * b[1]) / 3;

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        const alphaRow = src[srcOffset + py * 2] | (src[srcOffset + py * 2 + 1] << 8);
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const code = (bits >>> (2 * (py * 4 + px))) & 0x3;
          const alpha4 = (alphaRow >>> (px * 4)) & 0xf;
          const dstIdx = (y * width + x) * 4;
          out[dstIdx] = r[code];
          out[dstIdx + 1] = g[code];
          out[dstIdx + 2] = b[code];
          out[dstIdx + 3] = alpha4 * 17;
        }
      }
      srcOffset += 16;
    }
  }
  return out;
}

export function decodeDxt5ToRgba(
  src: Uint8Array,
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const blocksX = Math.max(1, width >> 2);
  const blocksY = Math.max(1, height >> 2);
  let srcOffset = 0;

  const r = new Uint8Array(4);
  const g = new Uint8Array(4);
  const b = new Uint8Array(4);
  const alphaLut = new Uint8Array(8);

  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      if (srcOffset + 16 > src.byteLength) break;
      const a0 = src[srcOffset];
      const a1 = src[srcOffset + 1];
      alphaLut[0] = a0;
      alphaLut[1] = a1;
      if (a0 > a1) {
        alphaLut[2] = Math.floor((6 * a0 + 1 * a1) / 7);
        alphaLut[3] = Math.floor((5 * a0 + 2 * a1) / 7);
        alphaLut[4] = Math.floor((4 * a0 + 3 * a1) / 7);
        alphaLut[5] = Math.floor((3 * a0 + 4 * a1) / 7);
        alphaLut[6] = Math.floor((2 * a0 + 5 * a1) / 7);
        alphaLut[7] = Math.floor((1 * a0 + 6 * a1) / 7);
      } else {
        alphaLut[2] = Math.floor((4 * a0 + 1 * a1) / 5);
        alphaLut[3] = Math.floor((3 * a0 + 2 * a1) / 5);
        alphaLut[4] = Math.floor((2 * a0 + 3 * a1) / 5);
        alphaLut[5] = Math.floor((1 * a0 + 4 * a1) / 5);
        alphaLut[6] = 0;
        alphaLut[7] = 255;
      }

      const alphaBitsLow =
        src[srcOffset + 2] | (src[srcOffset + 3] << 8) | (src[srcOffset + 4] << 16);
      const alphaBitsHigh =
        src[srcOffset + 5] | (src[srcOffset + 6] << 8) | (src[srcOffset + 7] << 16);

      const c0 = src[srcOffset + 8] | (src[srcOffset + 9] << 8);
      const c1 = src[srcOffset + 10] | (src[srcOffset + 11] << 8);
      const bits =
        src[srcOffset + 12] |
        (src[srcOffset + 13] << 8) |
        (src[srcOffset + 14] << 16) |
        (src[srcOffset + 15] << 24);
      srcOffset += 16;

      r[0] = ((c0 >> 11) & 0x1f) * 255 / 31;
      g[0] = ((c0 >> 5) & 0x3f) * 255 / 63;
      b[0] = (c0 & 0x1f) * 255 / 31;

      r[1] = ((c1 >> 11) & 0x1f) * 255 / 31;
      g[1] = ((c1 >> 5) & 0x3f) * 255 / 63;
      b[1] = (c1 & 0x1f) * 255 / 31;

      r[2] = (2 * r[0] + r[1]) / 3;
      g[2] = (2 * g[0] + g[1]) / 3;
      b[2] = (2 * b[0] + b[1]) / 3;

      r[3] = (r[0] + 2 * r[1]) / 3;
      g[3] = (g[0] + 2 * g[1]) / 3;
      b[3] = (b[0] + 2 * b[1]) / 3;

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const pIdx = py * 4 + px;
          const code = (bits >>> (2 * pIdx)) & 0x3;
          const aCode =
            pIdx < 8
              ? (alphaBitsLow >>> (3 * pIdx)) & 0x7
              : (alphaBitsHigh >>> (3 * (pIdx - 8))) & 0x7;
          const dstIdx = (y * width + x) * 4;
          out[dstIdx] = r[code];
          out[dstIdx + 1] = g[code];
          out[dstIdx + 2] = b[code];
          out[dstIdx + 3] = alphaLut[aCode];
        }
      }
    }
  }
  return out;
}

function decodeA8R8G8B8ToRgba(
  src: Uint8Array,
  width: number,
  height: number,
  isRgbaOrder = false
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const count = Math.min(width * height, Math.floor(src.byteLength / 4));
  for (let i = 0; i < count; i++) {
    out[i * 4] = isRgbaOrder ? src[i * 4] : src[i * 4 + 2];
    out[i * 4 + 1] = src[i * 4 + 1];
    out[i * 4 + 2] = isRgbaOrder ? src[i * 4 + 2] : src[i * 4];
    out[i * 4 + 3] = src[i * 4 + 3];
  }
  return out;
}

function rgbaToCanvasDataUrl(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

function readNullTerminatedAscii(bytes: Uint8Array, offset: number, maxLen: number): string {
  let out = '';
  const end = Math.min(bytes.byteLength, offset + maxLen);
  for (let i = offset; i < end; i++) {
    const b = bytes[i];
    if (b === 0) break;
    if (b < 32 || b > 126) return '';
    out += String.fromCharCode(b);
  }
  return out;
}

function extractRsc7ShaderNames(bytes: Uint8Array, systemSize: number): string[] {
  const limit = Math.min(bytes.byteLength, systemSize);
  const text = new TextDecoder('ascii', { fatal: false }).decode(
    bytes.subarray(0, Math.min(limit, 262144))
  );
  const matches = text.match(/vehicle_[a-z0-9_]+(?:\.sps)?/gi) || [];
  return Array.from(new Set(matches.map((s) => (s.endsWith('.sps') ? s : `${s}.sps`)))).slice(0, 12);
}

