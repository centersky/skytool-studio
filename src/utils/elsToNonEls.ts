import { colorRgb } from './emergencyLights.ts';

export interface ElsVcfExtra {
  extraIndex: number;
  bone: string;
  isElsControlled: boolean;
  color: string;
  colorName: string;
  allowEnvLight: boolean;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface ElsVcfParsed {
  description: string;
  author: string;
  lightingFormat: string;
  extras: ElsVcfExtra[];
}

export interface ElsExtraCandidate {
  bone: string;
  emissive: boolean;
  vertexCount: number;
  textures: string[];
  meshCount?: number;
  zone?: 'Roof' | 'Front' | 'Rear' | 'Side' | 'Body';
  centroid?: [number, number, number];
}

export interface ElsExtraPreview {
  bone: string;
  targetSiren?: number;
  tentative?: boolean;
}

export interface ElsExtraPickRequest {
  bone: string;
  assetFingerprint: string;
}

export function assignElsSirenSlots(
  extras: readonly Pick<ElsExtraCandidate, 'bone'>[],
  occupied: readonly number[],
  selected: Readonly<Record<string, boolean>>,
  includeBone?: string,
): Map<string, number> {
  const used = new Set(occupied);
  const assignments = new Map<string, number>();
  let slot = 1;
  for (const { bone } of extras) {
    if (!selected[bone] && bone !== includeBone) continue;
    while (slot <= 20 && used.has(slot)) slot++;
    if (slot > 20) break;
    assignments.set(bone, slot++);
  }
  return assignments;
}

export interface ElsSirenMapping {
  sourceBone: string;
  targetSiren: number;
  color: string;
  sequencer: number;
  intensity?: number;
  multiples?: number;
  direction?: number;
  scale?: boolean;
}

export interface NonElsCarcolsOptions {
  sirenSettingId: number;
  name: string;
  bpm: number;
  scaleFactor: number;
  sirens: ElsSirenMapping[];
  /** Optional existing raw <Item> XML blocks per 0-based siren slot to preserve untouched on incremental conversion. */
  existingSlotXmls?: string[];
  /** Optional existing setting ID inside existingCarcols whose siren slots should be preserved automatically. */
  preserveFromSettingId?: number;
}

const ELS_COLOR_MAP: Record<string, string> = {
  blue: '#0000FF',
  red: '#FF0000',
  amber: '#FF8800',
  orange: '#FF8800',
  white: '#FFFFFF',
  green: '#00FF00',
  purple: '#CC00FF',
  violet: '#CC00FF',
};

export const DEFAULT_NON_ELS_SEQUENCERS: number[] = [
  0x00aa00aa, // siren1: double-flash phase A
  0xaa00aa00, // siren2: double-flash phase B
  0xaa00aa00, // siren3: wig-wag cross phase B
  0x00aa00aa, // siren4: wig-wag cross phase A
  0x0f0f0f0f, // siren5: rapid quad strobe
  0x00cc00cc, // siren6: side alternating A
  0xcc00cc00, // siren7: side alternating B
  0x00aa00aa,
  0xaa00aa00,
  0x55005500,
  0x00550055,
  0x00aa00aa,
  0xaa00aa00,
  0x00cc00cc,
  0xcc00cc00,
  0x00aa00aa,
  0xaa00aa00,
  0x0f0f0f0f,
  0xf0f0f0f0,
  0xaaaaaaaa,
];

export function defaultSequencerForSiren(slot: number): number {
  const idx = Math.max(0, Math.min(DEFAULT_NON_ELS_SEQUENCERS.length - 1, Math.floor(slot) - 1));
  return DEFAULT_NON_ELS_SEQUENCERS[idx] >>> 0;
}

/**
 * Exact GTA V / RAGE crBoneData.Tag hash (atHash16U on uppercased bone name).
 * Verified 14/14 bit-for-bit against native PC RSC7 vehicle skeletons.
 */
export function rageBoneTag(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    let c = name.charCodeAt(i);
    if (c >= 97 && c <= 122) c -= 32;
    h = ((h << 4) + c) >>> 0;
    const g = h & 0xf0000000;
    if (g !== 0) {
      h = (h ^ (g >>> 24)) >>> 0;
      h = (h ^ g) >>> 0;
    }
  }
  return (h % 0xfe8f) + 0x170;
}

export function isElsExtraBone(name: string): boolean {
  return /^extra_(?:[1-9]|1[0-2])$/i.test(name);
}

export function extraBoneNumber(name: string): number | null {
  const m = /^extra_([1-9]|1[0-2])$/i.exec(name.trim());
  return m ? Number(m[1]) : null;
}

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function assertSafeXml(text: string, label: string): void {
  if (text.length > 2 * 1024 * 1024) {
    throw new Error(`${label} exceeds the 2 MiB XML limit.`);
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw new Error(`${label} uses unsupported DTD or XML entities.`);
  }
}

export function mapElsColorName(colorName: string | undefined): string {
  if (!colorName) return '#0000FF';
  const normalized = colorName.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/i.test(normalized)) return normalized.toUpperCase();
  return ELS_COLOR_MAP[normalized] || '#0000FF';
}

function readTagText(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = re.exec(xml);
  return match ? match[1].trim() : '';
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(rawAttrs))) {
    attrs[match[1].toLowerCase()] = match[3];
  }
  return attrs;
}

/**
 * Parse a standard GTA V / FiveM ELS Vehicle Configuration File (<vcfroot>).
 * Bounded, regex-token based, with DTD/ENTITY disabled.
 */
export function parseElsVcfXml(xmlText: string): ElsVcfParsed {
  assertSafeXml(xmlText, 'ELS VCF XML');
  if (!/<vcfroot\b/i.test(xmlText)) {
    throw new Error('Not an ELS VCF file (missing <vcfroot> root element).');
  }
  const description = readTagText(xmlText, 'VcfDescription');
  const author = readTagText(xmlText, 'Author');
  const lightingFormat = readTagText(xmlText, 'LstgActivationType') || 'euro';

  const extras: ElsVcfExtra[] = [];
  const seen = new Set<number>();
  const extraTagRe = /<Extra0?([1-9]|1[0-2])\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = extraTagRe.exec(xmlText))) {
    const extraIndex = Number(match[1]);
    if (seen.has(extraIndex)) continue;
    const attrs = parseAttributes(match[2] || '');
    // Only capture EOVERRIDE-style Extra tags that carry IsElsControlled or Color.
    if (attrs.iselscontrolled === undefined && attrs.color === undefined) continue;
    seen.add(extraIndex);
    const isElsControlled = attrs.iselscontrolled === undefined
      ? true
      : attrs.iselscontrolled.trim().toLowerCase() === 'true';
    const colorName = (attrs.color || 'blue').trim().toLowerCase();
    const parseNum = (v: string | undefined) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    extras.push({
      extraIndex,
      bone: `extra_${extraIndex}`,
      isElsControlled,
      color: mapElsColorName(colorName),
      colorName,
      allowEnvLight: (attrs.allowenvlight || 'true').trim().toLowerCase() === 'true',
      offsetX: parseNum(attrs.offsetx),
      offsetY: parseNum(attrs.offsety),
      offsetZ: parseNum(attrs.offsetz),
    });
  }

  extras.sort((a, b) => a.extraIndex - b.extraIndex);
  return { description, author, lightingFormat, extras };
}

function packArgbHex(hexColor: string): string {
  const [r, g, b] = colorRgb(hexColor);
  const packed = ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0;
  return `0x${packed.toString(16).padStart(8, '0').toUpperCase()}`;
}

function buildSirenSlotXml(slot: ElsSirenMapping | null, defaultScaleFactor: number): string {
  const active = slot !== null;
  const colorHex = active ? packArgbHex(slot.color) : '0xFFFFFFFF';
  const sequencer = active ? (slot.sequencer >>> 0) : 0;
  const multiples = active && slot.multiples && Number.isInteger(slot.multiples) && slot.multiples >= 1 && slot.multiples <= 255
    ? slot.multiples
    : 1;
  const intensity = active
    ? Math.max(0.1, Math.min(8, Number.isFinite(slot.intensity) ? slot.intensity! : 3.5))
    : 0;
  const useScale = active && (slot.scale ?? defaultScaleFactor > 1) && defaultScaleFactor > 1;
  const scaleFactor = useScale ? Math.max(2, Math.min(200, Math.round(defaultScaleFactor))) : 2;
  const startAngle = active && Number.isFinite(slot.direction) ? slot.direction! : 0;

  return [
    '        <Item>',
    '          <rotation>',
    '            <delta value="0.00000000" />',
    '            <start value="0.00000000" />',
    '            <speed value="3.00000000" />',
    '            <sequencer value="0" />',
    '            <multiples value="1" />',
    '            <direction value="false" />',
    '            <syncToBpm value="true" />',
    '          </rotation>',
    '          <flashiness>',
    '            <delta value="0.00000000" />',
    `            <start value="${startAngle.toFixed(8)}" />`,
    '            <speed value="0.00000000" />',
    `            <sequencer value="${sequencer}" />`,
    `            <multiples value="${multiples}" />`,
    '            <direction value="false" />',
    '            <syncToBpm value="true" />',
    '          </flashiness>',
    '          <corona>',
    `            <intensity value="${active ? '40.00000000' : '0.00000000'}" />`,
    `            <size value="${active ? '0.45000000' : '0.00000000'}" />`,
    '            <pull value="0.10000000" />',
    '            <faceCamera value="true" />',
    '          </corona>',
    `          <color value="${colorHex}" />`,
    `          <intensity value="${intensity.toFixed(8)}" />`,
    '          <lightGroup value="0" />',
    '          <rotate value="false" />',
    `          <scale value="${useScale ? 'true' : 'false'}" />`,
    `          <scaleFactor value="${scaleFactor}" />`,
    '          <flash value="true" />',
    `          <light value="${active ? 'true' : 'false'}" />`,
    '          <spotLight value="false" />',
    '          <castShadows value="false" />',
    '        </Item>',
  ].join('\n');
}

export function buildNonElsSirenItemXml(options: NonElsCarcolsOptions): string {
  const { sirenSettingId, name, bpm, scaleFactor, sirens } = options;
  if (!Number.isInteger(sirenSettingId) || sirenSettingId < 1 || sirenSettingId > 65535) {
    throw new Error('Siren setting ID must be an integer between 1 and 65535.');
  }
  if (!Number.isInteger(bpm) || bpm < 60 || bpm > 1200) {
    throw new Error('Sequencer BPM must be an integer between 60 and 1200.');
  }
  if (!Number.isInteger(scaleFactor) || scaleFactor < 1 || scaleFactor > 200) {
    throw new Error('Scale factor must be an integer between 1 and 200.');
  }
  if (!sirens.length) {
    throw new Error('At least one siren mapping is required to build Non-ELS carcols.meta.');
  }

  const bySlot = new Map<number, ElsSirenMapping>();
  let maxSlot = 0;
  for (const s of sirens) {
    if (!Number.isInteger(s.targetSiren) || s.targetSiren < 1 || s.targetSiren > 20) {
      throw new Error(`Invalid target siren slot: ${s.targetSiren}`);
    }
    if (bySlot.has(s.targetSiren)) {
      throw new Error(`Duplicate target siren slot: siren${s.targetSiren}`);
    }
    colorRgb(s.color);
    bySlot.set(s.targetSiren, s);
    if (s.targetSiren > maxSlot) maxSlot = s.targetSiren;
  }

  const preservedSlots = options.existingSlotXmls || [];
  const slotCount = Math.min(20, Math.max(maxSlot, preservedSlots.length));
  const slotItems: string[] = [];
  for (let slot = 1; slot <= slotCount; slot++) {
    const mapped = bySlot.get(slot);
    if (mapped) {
      slotItems.push(buildSirenSlotXml(mapped, scaleFactor));
    } else if (preservedSlots[slot - 1]) {
      slotItems.push(preservedSlots[slot - 1]);
    } else {
      slotItems.push(buildSirenSlotXml(null, scaleFactor));
    }
  }

  const safeName = escapeXmlText(name.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 64) || 'skytool_nonels');

  return [
    '    <Item>',
    `      <id value="${sirenSettingId}" />`,
    `      <name>${safeName}</name>`,
    '      <timeMultiplier value="1.00000000" />',
    '      <lightFalloffMax value="10.00000000" />',
    '      <lightFalloffExponent value="10.00000000" />',
    '      <lightInnerConeAngle value="2.29061000" />',
    '      <lightOuterConeAngle value="70.00000000" />',
    '      <lightOffset value="0.00000000" />',
    '      <textureName>VehicleLight_sirenlight</textureName>',
    `      <sequencerBpm value="${bpm}" />`,
    '      <leftHeadLight>',
    '        <sequencer value="0" />',
    '      </leftHeadLight>',
    '      <rightHeadLight>',
    '        <sequencer value="0" />',
    '      </rightHeadLight>',
    '      <leftTailLight>',
    '        <sequencer value="0" />',
    '      </leftTailLight>',
    '      <rightTailLight>',
    '        <sequencer value="0" />',
    '      </rightTailLight>',
    '      <leftHeadLightMultiples value="1" />',
    '      <rightHeadLightMultiples value="1" />',
    '      <leftTailLightMultiples value="1" />',
    '      <rightTailLightMultiples value="1" />',
    '      <useRealLights value="true" />',
    '      <sirens>',
    ...slotItems,
    '      </sirens>',
    '    </Item>',
  ].join('\n');
}

/**
 * Remove any existing <Item> inside <Sirens> with the same <id value="sirenSettingId"/>.
 * Uses tag-depth tracking so nested <sirens><Item>...</Item></sirens> are never confused.
 */
function stripSirenItemById(sirensInner: string, sirenSettingId: number): string {
  const tokenRe = /<\/?Item\b[^>]*\/?>/g;
  let depth = 0;
  let itemStart = -1;
  const removals: Array<[number, number]> = [];
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(sirensInner))) {
    const token = match[0];
    if (token.endsWith('/>')) continue;
    if (token.startsWith('</')) {
      depth--;
      if (depth === 0 && itemStart >= 0) {
        const itemEnd = match.index + token.length;
        const snippet = sirensInner.slice(itemStart, itemEnd);
        const idMatch = /<id\s+value\s*=\s*["'](\d+)["']\s*\/>/.exec(snippet);
        if (idMatch && Number(idMatch[1]) === sirenSettingId) {
          removals.push([itemStart, itemEnd]);
        }
        itemStart = -1;
      }
    } else {
      if (depth === 0) itemStart = match.index;
      depth++;
    }
  }
  let result = sirensInner;
  for (let i = removals.length - 1; i >= 0; i--) {
    const [start, end] = removals[i];
    result = result.slice(0, start) + result.slice(end);
  }
  return result;
}

function collectTopLevelItems(inner: string): Array<{ start: number; end: number; text: string }> {
  const tokenRe = /<\/?Item\b[^>]*\/?>/g;
  let depth = 0;
  let itemStart = -1;
  const out: Array<{ start: number; end: number; text: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(inner))) {
    const token = match[0];
    if (token.endsWith('/>')) continue;
    if (token.startsWith('</')) {
      depth--;
      if (depth === 0 && itemStart >= 0) {
        const end = match.index + token.length;
        out.push({ start: itemStart, end, text: inner.slice(itemStart, end) });
        itemStart = -1;
      }
    } else {
      if (depth === 0) itemStart = match.index;
      depth++;
    }
  }
  return out;
}

/**
 * Extract existing raw <Item> blocks inside <sirens> for a specific <Sirens> setting ID
 * so incremental ELS → Non-ELS conversions preserve previously configured siren1..sirenN slots.
 */
export function extractExistingSirenSlotXmls(carcolsXml: string | null, sirenSettingId: number): string[] {
  if (!carcolsXml || !Number.isInteger(sirenSettingId) || sirenSettingId <= 0) return [];
  const sirensOpen = /<Sirens\b[^>]*>/.exec(carcolsXml);
  const sirensClose = /<\/Sirens>/.exec(carcolsXml);
  if (!sirensOpen || !sirensClose || sirensClose.index <= sirensOpen.index) return [];
  const outerInner = carcolsXml.slice(sirensOpen.index + sirensOpen[0].length, sirensClose.index);
  for (const settingItem of collectTopLevelItems(outerInner)) {
    const idMatch = /<id\s+value\s*=\s*["'](\d+)["']\s*\/>/.exec(settingItem.text);
    if (!idMatch || Number(idMatch[1]) !== sirenSettingId) continue;
    const innerOpen = /<sirens\b[^>]*>/.exec(settingItem.text);
    const innerClose = /<\/sirens>/.exec(settingItem.text);
    if (!innerOpen || !innerClose || innerClose.index <= innerOpen.index) return [];
    const inner = settingItem.text.slice(innerOpen.index + innerOpen[0].length, innerClose.index);
    return collectTopLevelItems(inner).map((slot) => `        ${slot.text.trim()}`);
  }
  return [];
}

/**
 * Read the current <sirenSettings value="N" /> for a specific vehicle modelName from carvariations.meta.
 */
export function extractModelSirenSettingId(carvariationsXml: string | null, modelName: string): number | null {
  if (!carvariationsXml) return null;
  const normalizedModel = modelName.trim().toLowerCase();
  const varOpen = /<variationData\b[^>]*>/.exec(carvariationsXml);
  const varClose = /<\/variationData>/.exec(carvariationsXml);
  if (!varOpen || !varClose || varClose.index <= varOpen.index) return null;
  const inner = carvariationsXml.slice(varOpen.index + varOpen[0].length, varClose.index);
  for (const item of collectTopLevelItems(inner)) {
    const nameMatch = /<modelName>\s*([^<]+?)\s*<\/modelName>/i.exec(item.text);
    if (!nameMatch || nameMatch[1].trim().toLowerCase() !== normalizedModel) continue;
    const sirenMatch = /<sirenSettings\s+value\s*=\s*["'](\d+)["']\s*\/>/.exec(item.text);
    if (sirenMatch) {
      const id = Number(sirenMatch[1]);
      return Number.isInteger(id) && id > 0 ? id : null;
    }
  }
  return null;
}

export function buildNonElsCarcolsMeta(existingCarcols: string | null, options: NonElsCarcolsOptions): string {
  let effectiveOptions = options;
  if (!options.existingSlotXmls?.length && existingCarcols) {
    const sourceId = options.preserveFromSettingId ?? options.sirenSettingId;
    const preserved = extractExistingSirenSlotXmls(existingCarcols, sourceId);
    if (preserved.length) {
      effectiveOptions = { ...options, existingSlotXmls: preserved };
    }
  }
  const itemXml = buildNonElsSirenItemXml(effectiveOptions);
  if (!existingCarcols || !existingCarcols.trim()) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CVehicleModelInfoVarGlobal>',
      '  <Sirens>',
      itemXml,
      '  </Sirens>',
      '</CVehicleModelInfoVarGlobal>',
      '',
    ].join('\n');
  }

  assertSafeXml(existingCarcols, 'carcols.meta');
  if (!/<CVehicleModelInfoVarGlobal\b/.test(existingCarcols)) {
    throw new Error('Supplied carcols.meta does not have a <CVehicleModelInfoVarGlobal> root element.');
  }

  const selfClosingSirens = /<Sirens\s*\/>/;
  if (selfClosingSirens.test(existingCarcols)) {
    return existingCarcols.replace(selfClosingSirens, `<Sirens>\n${itemXml}\n  </Sirens>`);
  }

  const sirensOpen = /<Sirens\b[^>]*>/.exec(existingCarcols);
  const sirensClose = /<\/Sirens>/.exec(existingCarcols);
  if (sirensOpen && sirensClose && sirensClose.index > sirensOpen.index) {
    const innerStart = sirensOpen.index + sirensOpen[0].length;
    const inner = stripSirenItemById(existingCarcols.slice(innerStart, sirensClose.index), options.sirenSettingId);
    const trimmedInner = inner.replace(/\s+$/, '');
    const joined = trimmedInner ? `${trimmedInner}\n${itemXml}\n  ` : `\n${itemXml}\n  `;
    return existingCarcols.slice(0, innerStart) + joined + existingCarcols.slice(sirensClose.index);
  }

  const closeRoot = /<\/CVehicleModelInfoVarGlobal>/.exec(existingCarcols);
  if (!closeRoot) {
    throw new Error('Supplied carcols.meta is missing closing </CVehicleModelInfoVarGlobal>.');
  }
  const before = existingCarcols.slice(0, closeRoot.index).replace(/\s+$/, '');
  return `${before}\n  <Sirens>\n${itemXml}\n  </Sirens>\n${existingCarcols.slice(closeRoot.index)}`;
}

export function patchCarvariationsMeta(
  existingCarvariations: string | null,
  modelName: string,
  sirenSettingId: number
): string {
  if (!Number.isInteger(sirenSettingId) || sirenSettingId < 1 || sirenSettingId > 65535) {
    throw new Error('Siren setting ID must be an integer between 1 and 65535.');
  }
  const normalizedModel = modelName.trim().toLowerCase();
  if (!normalizedModel || !/^[a-z0-9_.-]{1,64}$/.test(normalizedModel)) {
    throw new Error('Invalid vehicle modelName for carvariations.meta.');
  }

  if (!existingCarvariations || !existingCarvariations.trim()) {
    const safeModel = escapeXmlText(normalizedModel);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CVehicleModelInfoVariation>',
      '  <variationData>',
      '    <Item>',
      `      <modelName>${safeModel}</modelName>`,
      '      <colors />',
      '      <kits />',
      '      <windowsWithExposedEdges />',
      '      <plateProbabilities>',
      '        <Probabilities />',
      '      </plateProbabilities>',
      '      <lightSettings value="1" />',
      `      <sirenSettings value="${sirenSettingId}" />`,
      '    </Item>',
      '  </variationData>',
      '</CVehicleModelInfoVariation>',
      '',
    ].join('\n');
  }

  assertSafeXml(existingCarvariations, 'carvariations.meta');
  if (!/<CVehicleModelInfoVariation\b/.test(existingCarvariations)) {
    throw new Error('Supplied carvariations.meta does not have a <CVehicleModelInfoVariation> root element.');
  }

  const varOpen = /<variationData\b[^>]*>/.exec(existingCarvariations);
  const varClose = /<\/variationData>/.exec(existingCarvariations);
  if (!varOpen || !varClose || varClose.index <= varOpen.index) {
    throw new Error('Supplied carvariations.meta is missing <variationData>.');
  }

  const innerStart = varOpen.index + varOpen[0].length;
  const inner = existingCarvariations.slice(innerStart, varClose.index);

  // Locate the top-level <Item> in <variationData> matching modelName.
  const tokenRe = /<\/?Item\b[^>]*\/?>/g;
  let depth = 0;
  let itemStart = -1;
  let matchedRange: [number, number] | null = null;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(inner))) {
    const token = match[0];
    if (token.endsWith('/>')) continue;
    if (token.startsWith('</')) {
      depth--;
      if (depth === 0 && itemStart >= 0) {
        const itemEnd = match.index + token.length;
        const snippet = inner.slice(itemStart, itemEnd);
        const nameMatch = /<modelName>\s*([^<]+?)\s*<\/modelName>/i.exec(snippet);
        if (nameMatch && nameMatch[1].trim().toLowerCase() === normalizedModel) {
          if (matchedRange) throw new Error(`Ambiguous carvariations.meta entries for "${normalizedModel}".`);
          matchedRange = [itemStart, itemEnd];
        }
        itemStart = -1;
      }
    } else {
      if (depth === 0) itemStart = match.index;
      depth++;
    }
  }

  if (!matchedRange) {
    throw new Error(`carvariations.meta does not contain an entry with modelName="${normalizedModel}".`);
  }

  const [mStart, mEnd] = matchedRange;
  const itemText = inner.slice(mStart, mEnd);
  const sirenTagRe = /<sirenSettings\s+value\s*=\s*["'][^"']*["']\s*\/>/;
  let updatedItem: string;
  if (sirenTagRe.test(itemText)) {
    updatedItem = itemText.replace(sirenTagRe, `<sirenSettings value="${sirenSettingId}" />`);
  } else {
    updatedItem = itemText.replace(/<\/Item>\s*$/, `      <sirenSettings value="${sirenSettingId}" />\n    </Item>`);
  }

  const updatedInner = inner.slice(0, mStart) + updatedItem + inner.slice(mEnd);
  return existingCarvariations.slice(0, innerStart) + updatedInner + existingCarvariations.slice(varClose.index);
}

/**
 * Ensure FLAG_LAW_ENFORCEMENT and FLAG_EMERGENCY_SERVICE are present in vehicles.meta
 * for the exact vehicle modelName so sirens/horn/lights activate in GTA V / FiveM.
 */
export function patchVehiclesMetaFlags(existingVehiclesMeta: string, modelName: string): string {
  assertSafeXml(existingVehiclesMeta, 'vehicles.meta');
  const normalizedModel = modelName.trim().toLowerCase();
  const initOpen = /<InitDatas\b[^>]*>/.exec(existingVehiclesMeta);
  const initClose = /<\/InitDatas>/.exec(existingVehiclesMeta);
  if (!initOpen || !initClose || initClose.index <= initOpen.index) {
    return existingVehiclesMeta;
  }

  const innerStart = initOpen.index + initOpen[0].length;
  const inner = existingVehiclesMeta.slice(innerStart, initClose.index);
  const tokenRe = /<\/?Item\b[^>]*\/?>/g;
  let depth = 0;
  let itemStart = -1;
  let matchedRange: [number, number] | null = null;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(inner))) {
    const token = match[0];
    if (token.endsWith('/>')) continue;
    if (token.startsWith('</')) {
      depth--;
      if (depth === 0 && itemStart >= 0) {
        const itemEnd = match.index + token.length;
        const snippet = inner.slice(itemStart, itemEnd);
        const nameMatch = /<modelName>\s*([^<]+?)\s*<\/modelName>/i.exec(snippet);
        if (nameMatch && nameMatch[1].trim().toLowerCase() === normalizedModel) {
          matchedRange = [itemStart, itemEnd];
          break;
        }
        itemStart = -1;
      }
    } else {
      if (depth === 0) itemStart = match.index;
      depth++;
    }
  }

  if (!matchedRange) return existingVehiclesMeta;
  const [mStart, mEnd] = matchedRange;
  const itemText = inner.slice(mStart, mEnd);
  const flagsRe = /(<flags>)([\s\S]*?)(<\/flags>)/;
  const flagsMatch = flagsRe.exec(itemText);
  if (!flagsMatch) return existingVehiclesMeta;

  const existingFlags = flagsMatch[2].trim().split(/\s+/).filter(Boolean);
  for (const required of ['FLAG_LAW_ENFORCEMENT', 'FLAG_EMERGENCY_SERVICE']) {
    if (!existingFlags.includes(required)) existingFlags.push(required);
  }
  const updatedItem = itemText.replace(flagsRe, `$1${existingFlags.join(' ')}$3`);
  const updatedInner = inner.slice(0, mStart) + updatedItem + inner.slice(mEnd);
  return existingVehiclesMeta.slice(0, innerStart) + updatedInner + existingVehiclesMeta.slice(initClose.index);
}
