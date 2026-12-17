import type { ElsExtraCandidate } from './elsToNonEls.ts';

export interface EmergencyLight {
  id: string;
  label: string;
  kind: 'native' | 'siren' | 'texture' | 'unsupported';
  file: string;
  model?: string;
  color: string;
  boneNames: string[];
  componentIds: string[];
  partIds?: string[];
  texture?: string;
  storage?: 'yft' | 'ytd';
  sourceColor?: string;
  shadeReferences?: EmergencyShadePalette;
  effect?: 'configuration' | 'appearance' | 'emitter';
  sirenIndex?: number;
  playback?: { sequencer: number; bpm: number; multiples: number; flash?: boolean; intensity?: number; timeMultiplier?: number; scaleFactor?: number };
  configuration?: { editable: boolean; reason?: string; group?: number };
  confirmed: boolean;
  mechanisms: string[];
  affected: string[];
  shared: boolean;
  editable: boolean;
  reason?: string;
  zone?: 'Roof' | 'Front' | 'Rear' | 'Side' | 'Body';
  tier?: 'upper' | 'lower';
  centroid?: [number, number, number];
  preview?: { data: string; format: string; width: number; height: number; sampled?: boolean };
}

export interface EmergencyInspection {
  lights: EmergencyLight[];
  warnings: string[];
  missingFiles: string[];
  assetFingerprint: string;
  elsExtras?: ElsExtraCandidate[];
  elsOccupiedSirenSlots?: number[];
  sirenSettingId?: number;
  sequencerBpm?: number;
  shadeMatchingVersion?: number;
  embeddedTextureVersion?: number;
  patchExportVersion?: number;
  configurationVersion?: number;
}

export interface EmergencyColorEdit { id: string; color: string }
export interface EmergencyShadeReference { color: string; pixels?: number; file?: string; texture?: string; peer?: boolean }
export type EmergencyShadePalette = Record<string, EmergencyShadeReference>;
export const EMERGENCY_COLORS = [
  { name: 'Red', color: '#FF0000' }, { name: 'Blue', color: '#0000FF' },
  { name: 'White', color: '#FFFFFF' }, { name: 'Amber', color: '#FF8800' },
  { name: 'Green', color: '#00FF00' },
];
export const isEmergencyBone = (name: string) => /^siren(?:[1-9]|1\d|20)$/i.test(name);
export const EMERGENCY_EMISSIVE_SHADERS = ['vehicle_lightsemissive', 'vehicle_lights_emissive', 'vehicle_emissive_opaque', 'vehicle_emissive_alpha', 'emissive', 'emissivestrong'];
export const isEmergencyEmissiveShader = (name: string) => EMERGENCY_EMISSIVE_SHADERS.includes(name.toLowerCase().replace(/\.sps$/, ''));
export function colorRgb(color: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Invalid RGB light color.');
  return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
}
export const rgbColor = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();

export function validateLightEdits(value: unknown): asserts value is EmergencyColorEdit[] {
  if (!Array.isArray(value) || value.length > 512) throw new Error('Invalid light edits.');
  const ids = new Set<string>();
  for (const edit of value) {
    if (!edit || typeof edit.id !== 'string' || edit.id.length > 256 || typeof edit.color !== 'string') throw new Error('Invalid light color edit.');
    colorRgb(edit.color);
    if (ids.has(edit.id)) throw new Error('Duplicate light color edit.');
    ids.add(edit.id);
  }
}

const unpack565 = (v: number) => [Math.round(((v >> 11) & 31) * 255 / 31), Math.round(((v >> 5) & 63) * 255 / 63), Math.round((v & 31) * 255 / 31)];

export function colorFamily(r: number, g: number, b: number): string | null {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  if (max < 16) return null;
  if (delta / max < .25) return max >= 96 ? 'White' : null;
  let hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  hue = (hue * 60 + 360) % 360;
  return hue < 20 || hue >= 340 ? 'Red' : hue < 75 ? 'Amber' : hue < 170 ? 'Green' : hue < 285 ? 'Blue' : 'Purple';
}

export function emergencyTextureColorCounts(bytes: Uint8Array, format: string, width: number, height: number) {
  const pixels = decodeEmergencyTexture(bytes, format, width, height), counts = new Map<string, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    const family = pixels[i + 3] > 16 ? colorFamily(pixels[i], pixels[i + 1], pixels[i + 2]) : null;
    if (family) counts.set(family, (counts.get(family) || 0) + 1);
  }
  return counts;
}

export function emergencyTextureColors(bytes: Uint8Array, format: string, width: number, height: number) {
  const counts = emergencyTextureColorCounts(bytes, format, width, height);
  return [...EMERGENCY_COLORS, { name: 'Purple', color: '#CC00FF' }].filter(c => (counts.get(c.name) || 0) >= Math.max(1, width * height / 1000000));
}

/** RGB565 bins bound the histogram to 65536 entries even for large raw textures. */
export function inspectEmergencyShades(bytes: Uint8Array, format: string, width: number, height: number): EmergencyShadePalette {
  const pixels = decodeEmergencyTexture(bytes, format, width, height);
  const counts = new Uint32Array(65536), red = new Uint32Array(65536), green = new Uint32Array(65536), blue = new Uint32Array(65536);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] <= 16) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], family = colorFamily(r, g, b);
    if (!family || family === 'White') continue;
    const bin = (r >> 3) << 11 | (g >> 2) << 5 | b >> 3;
    counts[bin]++; red[bin] += r; green[bin] += g; blue[bin] += b;
  }
  const result: EmergencyShadePalette = {}, scores = new Map<string, number>();
  const minimumPixels = Math.min(4, Math.max(1, Math.floor(width * height / 4096)));
  for (let bin = 0; bin < counts.length; bin++) if (counts[bin] >= minimumPixels) {
    const rgb: [number, number, number] = [red[bin], green[bin], blue[bin]].map(v => Math.round(v / counts[bin])) as [number, number, number];
    const family = colorFamily(...rgb); if (!family || family === 'White') continue;
    const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
    if (max < 64 || delta / max < .5) continue;
    let hue = max === rgb[0] ? ((rgb[1] - rgb[2]) / delta) % 6 : max === rgb[1] ? (rgb[2] - rgb[0]) / delta + 2 : (rgb[0] - rgb[1]) / delta + 4;
    hue = (hue * 60 + 360) % 360;
    const canonicalHue = ({ Red: 0, Blue: 240, Green: 120, Amber: 40, Purple: 300 } as Record<string, number>)[family];
    const difference = Math.abs(hue - canonicalHue);
    if (Math.min(difference, 360 - difference) > 45) continue;
    // Prefer a represented bright emitter color over dark antialiased edges or single glints.
    const score = counts[bin] * Math.max(...rgb) ** 2;
    if (score > (scores.get(family) || 0)) { scores.set(family, score); result[family] = { color: rgbColor(...rgb), pixels: counts[bin] }; }
  }
  return result;
}

export function resolveEmergencyShade(color: string, references: EmergencyShadePalette) {
  const family = colorFamily(...colorRgb(color));
  const preset = [...EMERGENCY_COLORS, { name: 'Purple', color: '#CC00FF' }].some(c => c.color === color.toUpperCase());
  const reference = preset && family ? references[family] : undefined;
  return { color: reference?.color || color, family, reference: reference || null,
    strategy: reference ? 'original_reference' : preset && family !== 'White' ? 'requested_color_no_reference' : 'explicit_color' };
}

/** Tint existing RGB endpoints in every mip. Alpha blocks and pixel indices are immutable. */
export function tintEmergencyTexture(source: Uint8Array, format: string, color: string, layout?: { width: number; height: number; levels: number }, sourceColor?: string, flat = false): { bytes: Uint8Array; ranges: Array<[number, number]>; preservedTailBytes: number } {
  const rgb = colorRgb(color), bytes = Uint8Array.from(source), ranges: Array<[number, number]> = [];
  const family = sourceColor ? colorFamily(...colorRgb(sourceColor)) : undefined;
  if (sourceColor && !family) throw new Error('Unsupported source light color family.');
  let supportedLength = bytes.length;
  if (format === 'D3DFMT_A8R8G8B8') {
    if (bytes.length % 4) throw new Error('Invalid BGRA light buffer.');
    for (let i = 0; i < bytes.length; i += 4) {
      if (family && colorFamily(source[i + 2], source[i + 1], source[i]) !== family) continue;
      const v = flat ? 1 : Math.max(source[i], source[i + 1], source[i + 2]) / 255;
      bytes[i] = Math.round(rgb[2] * v); bytes[i + 1] = Math.round(rgb[1] * v); bytes[i + 2] = Math.round(rgb[0] * v);
      if (bytes[i] !== source[i] || bytes[i + 1] !== source[i + 1] || bytes[i + 2] !== source[i + 2]) ranges.push([i, 3]);
    }
  } else {
    if (!['D3DFMT_DXT3', 'D3DFMT_DXT5'].includes(format)) throw new Error('This texture format has no validated alpha-preserving light color writer. Supported: DXT3, DXT5 and A8R8G8B8.');
    if (layout) {
      let width = layout.width, height = layout.height; supportedLength = 0;
      if (![width, height, layout.levels].every(v => Number.isInteger(v) && v > 0) || layout.levels > 16) throw new Error('Invalid native mip layout.');
      let declaredLength = 0, legacyLength = width * height;
      for (let level = 0; level < layout.levels; level++) {
        const size = width * height; declaredLength += legacyLength;
        if (width >= 4 && height >= 4) {
          if (width % 4 || height % 4) throw new Error('A declared mip has an unsupported non-block-aligned layout.');
          if (size !== legacyLength) throw new Error('Native mip stride is incompatible with its dimensions.');
          supportedLength += size;
        }
        legacyLength = Math.floor(legacyLength / 4);
        width = Math.max(1, width >> 1); height = Math.max(1, height >> 1);
      }
      if (declaredLength !== bytes.length || supportedLength < 16) throw new Error('Native mip counts do not match the declared payload.');
    }
    if (supportedLength % 16) throw new Error('Invalid compressed light texture block length.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < supportedLength; i += 16) {
      for (let endpoint = 8; endpoint <= 10; endpoint += 2) {
        const old = view.getUint16(i + endpoint, true), original = unpack565(old);
        if (family && colorFamily(original[0], original[1], original[2]) !== family) continue;
        const intensity = flat ? 1 : Math.max(...original) / 255;
        const packed = (Math.round(rgb[0] * intensity * 31 / 255) << 11) | (Math.round(rgb[1] * intensity * 63 / 255) << 5) | Math.round(rgb[2] * intensity * 31 / 255);
        view.setUint16(i + endpoint, packed, true);
        if (old !== packed) ranges.push([i + endpoint, 2]);
      }
    }
  }
  return { bytes, ranges, preservedTailBytes: bytes.length - supportedLength };
}

/** Every family reads the original bytes, so red->blue and blue->green stay independent. */
export function mergeEmergencyTextureEdits(source: Uint8Array, format: string, edits: Array<{ color: string; sourceColor?: string }>, layout?: { width: number; height: number; levels: number }, options?: { matchShade?: boolean; references?: EmergencyShadePalette }) {
  const bytes = Uint8Array.from(source), ranges: Array<[number, number]> = [];
  const shadeMatches: Array<{ sourceFamily: string; color: string; reference: EmergencyShadeReference | null; strategy: string; normalizedFamilies: string[]; targetNormalizationSkipped?: string }> = [];
  let operations = edits;
  if (options?.matchShade) {
    const references = options.references || (layout ? inspectEmergencyShades(source, format, layout.width, layout.height) : {});
    const explicit = new Map<string, { color: string; sourceColor: string }>();
    for (const edit of edits) {
      const family = edit.sourceColor && colorFamily(...colorRgb(edit.sourceColor));
      if (!family) throw new Error('Shade matching requires a detected original color family.');
      const resolved = resolveEmergencyShade(edit.color, references), prior = explicit.get(family);
      if (prior && prior.color !== resolved.color) throw new Error('Conflicting explicit light color family edits.');
      explicit.set(family, { color: resolved.color, sourceColor: edit.sourceColor! });
      shadeMatches.push({ sourceFamily: family, color: resolved.color, reference: resolved.reference, strategy: resolved.strategy, normalizedFamilies: [family] });
    }
    const implicit = new Map<string, { color: string; sourceColor: string }>();
    const targets = new Map<string, Set<string>>();
    for (const [index, edit] of edits.entries()) {
      const family = colorFamily(...colorRgb(edit.color));
      if (family && family !== 'White' && !explicit.has(family)) {
        const colors = targets.get(family) || new Set<string>(); colors.add(shadeMatches[index].color); targets.set(family, colors);
      }
    }
    for (const [index, edit] of edits.entries()) {
      const targetFamily = colorFamily(...colorRgb(edit.color));
      if (!targetFamily || targetFamily === 'White' || explicit.has(targetFamily)) continue;
      const color = shadeMatches[index].color;
      if (targets.get(targetFamily)!.size > 1) {
        shadeMatches[index].targetNormalizationSkipped = `Existing ${targetFamily} pixels preserved: explicit custom target shades disagree.`;
        continue;
      }
      implicit.set(targetFamily, { color, sourceColor: edit.color });
      shadeMatches[index].normalizedFamilies.push(targetFamily);
    }
    operations = [...explicit.values(), ...implicit.values()];
  }
  let preservedTailBytes = 0;
  for (const edit of operations) {
    const result = tintEmergencyTexture(source, format, edit.color, layout, edit.sourceColor, !!options?.matchShade);
    for (const [start, length] of result.ranges) bytes.set(result.bytes.subarray(start, start + length), start);
    for (const range of result.ranges) ranges.push(range);
    preservedTailBytes = result.preservedTailBytes;
  }
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i++) if (sorted[i][0] < sorted[i - 1][0] + sorted[i - 1][1]) throw new Error('Conflicting overlapping light texture color edits.');
  return { bytes, ranges: sorted, preservedTailBytes, shadeMatches };
}

/** Small exact top-mip decoder for the supported preview formats; never normalizes alpha. */
export function decodeEmergencyTexture(bytes: Uint8Array, format: string, width: number, height: number): Uint8ClampedArray {
  if (![width, height].every(v => Number.isInteger(v) && v > 0 && v <= 4096)) throw new Error('Unsupported light preview dimensions.');
  const out = new Uint8ClampedArray(width * height * 4);
  if (format === 'D3DFMT_A8R8G8B8') {
    if (bytes.length < out.length) throw new Error('Incomplete BGRA light preview.');
    for (let i = 0; i < out.length; i += 4) { out[i] = bytes[i + 2]; out[i + 1] = bytes[i + 1]; out[i + 2] = bytes[i]; out[i + 3] = bytes[i + 3]; }
    return out;
  }
  if (!['D3DFMT_DXT3', 'D3DFMT_DXT5'].includes(format) || width % 4 || height % 4 || bytes.length < width * height) throw new Error('Unsupported compressed light preview.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  for (let by = 0; by < height; by += 4) for (let bx = 0; bx < width; bx += 4, offset += 16) {
    const c0 = unpack565(view.getUint16(offset + 8, true)), c1 = unpack565(view.getUint16(offset + 10, true));
    const colors = [c0, c1, c0.map((c, i) => Math.floor((2 * c + c1[i]) / 3)), c0.map((c, i) => Math.floor((c + 2 * c1[i]) / 3))];
    const indices = view.getUint32(offset + 12, true), a = [bytes[offset], bytes[offset + 1]];
    if (a[0] > a[1]) for (let j = 1; j <= 6; j++) a.push(Math.floor(((7 - j) * a[0] + j * a[1]) / 7));
    else { for (let j = 1; j <= 4; j++) a.push(Math.floor(((5 - j) * a[0] + j * a[1]) / 5)); a.push(0, 255); }
    for (let p = 0; p < 16; p++) {
      const at = ((by + (p >> 2)) * width + bx + (p & 3)) * 4;
      out.set(colors[(indices >>> (p * 2)) & 3], at);
      if (format === 'D3DFMT_DXT3') out[at + 3] = ((bytes[offset + (p >> 1)] >> ((p & 1) * 4)) & 15) * 17;
      else {
        const bit = p * 3, lane = offset + 2 + (bit >> 3), value = bytes[lane] | ((bytes[lane + 1] || 0) << 8);
        out[at + 3] = a[(value >>> (bit & 7)) & 7];
      }
    }
  }
  return out;
}
