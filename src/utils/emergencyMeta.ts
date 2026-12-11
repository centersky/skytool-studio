import { rgbColor, colorRgb, validateLightEdits, type EmergencyLight, type EmergencyColorEdit } from './emergencyLights.ts';
import { vehicleAssetKey } from './readyToPaint.ts';
import { assertEmergencyControlBindings, effectiveEmergencyPlayback, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from './emergencyConfiguration.ts';

export interface EmergencyMetaDocument { name: string; text: string }
interface Attribute { value: string; start: number; end: number }
interface XmlElement { name: string; children: XmlElement[]; attrs: Map<string, Attribute>; text: string }

/** Offset-preserving XML subset. No DTDs, external entities, recovery or DOM dependency. */
function parseXml(text: string): XmlElement {
  if (text.length > 2 * 1024 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Unsupported or oversized META XML (DTD/entities are disabled).');
  const root: XmlElement = { name: '', children: [], attrs: new Map(), text: '' }, stack = [root];
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
  let end = 0, match: RegExpExecArray | null, nodes = 0;
  while ((match = tokens.exec(text))) {
    if (match.index !== end) throw new Error('Malformed META XML.');
    const token = match[0]; end = tokens.lastIndex;
    if (token.startsWith('<!--') || token.startsWith('<?')) continue;
    if (!token.startsWith('<') || token.startsWith('<![CDATA[')) { stack[stack.length - 1].text += token.startsWith('<![CDATA[') ? token.slice(9, -3) : token; continue; }
    const close = /^<\/([\w:.-]+)\s*>$/.exec(token);
    if (close) { if (stack.length < 2 || stack.pop()!.name !== close[1]) throw new Error('Malformed META XML closing tag.'); continue; }
    const tag = /^<([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?)>$/.exec(token);
    if (!tag || ++nodes > 250000 || stack.length > 64) throw new Error('Malformed or excessive META XML.');
    const node: XmlElement = { name: tag[1], children: [], attrs: new Map(), text: '' };
    const attrRe = /\s+([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
    let attr: RegExpExecArray | null, consumed = 0;
    while ((attr = attrRe.exec(tag[2]))) {
      if (attr.index !== consumed || node.attrs.has(attr[1])) throw new Error('Malformed or duplicate META XML attribute.');
      const local = attr.index + attr[0].indexOf(attr[2]) + 1, start = match.index + 1 + tag[1].length + local;
      node.attrs.set(attr[1], { value: attr[3], start, end: start + attr[3].length }); consumed = attrRe.lastIndex;
    }
    if (tag[2].slice(consumed).trim()) throw new Error('Malformed META XML attributes.');
    stack[stack.length - 1].children.push(node);
    if (!tag[3]) stack.push(node);
  }
  if (end !== text.length || stack.length !== 1 || root.children.length !== 1 || root.text.trim()) throw new Error('Malformed META XML document.');
  return root.children[0];
}
const child = (node: XmlElement, name: string) => {
  const matches = node.children.filter(c => c.name === name);
  if (matches.length > 1) throw new Error(`Ambiguous duplicate META element: ${name}`);
  return matches[0];
};
const items = (node?: XmlElement) => node?.children.filter(c => c.name === 'Item') || [];
function uint(value?: string): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !/^(?:0x[\da-f]+|\d+)$/i.test(trimmed)) return undefined;
  const n = Number(trimmed); return Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff ? n : undefined;
}
function bitmask32(value?: string): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !/^(?:0x[\da-f]+|-?\d+)$/i.test(trimmed)) return undefined;
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n)) return undefined;
  if (n >= 0 && n <= 0xffffffff) return n >>> 0;
  if (n >= -0x80000000 && n < 0) return n >>> 0;
  return undefined;
}
function finiteFloat(value?: string): number | undefined {
  if (!value || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return undefined;
  const parsed = Number(value); return Number.isFinite(parsed) ? parsed : undefined;
}

function analyze(model: string, documents: EmergencyMetaDocument[]) {
  const docs = documents.map(doc => ({ ...doc, root: parseXml(doc.text) }));
  const key = vehicleAssetKey(model), warnings: string[] = [], missingFiles: string[] = [];
  const variations = docs.filter(doc => doc.root.name === 'CVehicleModelInfoVariation').flatMap(doc => items(child(doc.root, 'variationData')).map(item => ({ model: child(item, 'modelName')?.text.trim().toLowerCase(), setting: uint(child(item, 'sirenSettings')?.attrs.get('value')?.value) })));
  const linked = variations.filter(v => v.model === key);
  if (!linked.length) missingFiles.push(`carvariations.meta with an exact modelName="${key}" and sirenSettings reference`);
  if (linked.length > 1) throw new Error('Ambiguous carvariations META entries for this vehicle.');
  const setting = linked[0]?.setting;
  if (linked.length && setting === undefined) warnings.push('The vehicle sirenSettings reference is missing or invalid.');
  const settings = docs.filter(doc => doc.root.name === 'CVehicleModelInfoVarGlobal').flatMap(doc => items(child(doc.root, 'Sirens')).map(item => ({ doc, item, id: uint(child(item, 'id')?.attrs.get('value')?.value) })));
  if (!settings.length) missingFiles.push('carcols.meta containing the vehicle siren setting');
  const matches = setting === undefined || setting === 0 ? [] : settings.filter(s => s.id === setting);
  if (matches.length > 1) throw new Error('Ambiguous siren setting ID in supplied META files.');
  if (setting && !matches.length) missingFiles.push(`carcols.meta with Sirens setting id=${setting}`);
  const consumers = variations.filter(v => v.setting === setting).map(v => v.model).filter((v): v is string => !!v);
  const bindings = matches.flatMap(({ doc, item }) => items(child(item, 'sirens')).map((entry, index) => {
    const attr = child(entry, 'color')?.attrs.get('value'), packed = bitmask32(attr?.value);
    const light: EmergencyLight = { id: `siren:${doc.name}:${setting}:${index}`, label: `Siren ${index + 1}`, kind: 'siren', file: doc.name,
      color: packed === undefined ? '#FFFFFF' : rgbColor((packed >>> 16) & 255, (packed >>> 8) & 255, packed & 255),
      boneNames: [`siren${index + 1}`], componentIds: [], sirenIndex: index + 1, confirmed: true, mechanisms: ['Siren configuration'],
      affected: [...new Set(consumers)], shared: new Set(consumers).size > 1, editable: !!attr && packed !== undefined,
      reason: packed === undefined ? 'Missing or invalid original siren color value.' : undefined };
    const flashiness = child(entry, 'flashiness'), sequencer = flashiness && bitmask32(child(flashiness, 'sequencer')?.attrs.get('value')?.value);
    const bpm = uint(child(item, 'sequencerBpm')?.attrs.get('value')?.value);
    if (sequencer !== undefined && bpm && bpm <= 10000) {
      const multiples = uint(flashiness && child(flashiness, 'multiples')?.attrs.get('value')?.value);
      const intensityValue = child(entry, 'intensity')?.attrs.get('value')?.value;
      const intensity = intensityValue === undefined ? undefined : Number(intensityValue);
      const flash = child(entry, 'flash')?.attrs.get('value')?.value?.trim().toLowerCase();
      const scaleAttr = child(entry, 'scale')?.attrs.get('value')?.value?.trim().toLowerCase();
      const rawScaleFactor = uint(child(entry, 'scaleFactor')?.attrs.get('value')?.value);
      const scaleFactor = scaleAttr === 'true' && rawScaleFactor && rawScaleFactor > 1 && rawScaleFactor <= 255 ? rawScaleFactor : undefined;
      light.playback = { sequencer, bpm, multiples: multiples && multiples <= 255 ? multiples : 1,
        flash: flash === 'false' ? false : flash === 'true' ? true : undefined,
        intensity: intensity !== undefined && Number.isFinite(intensity) && intensity >= 0 ? Math.min(intensity, 8) : undefined,
        ...(scaleFactor ? { scaleFactor } : {}) };
    }
    const attribute = (node: XmlElement | undefined, name: string) => node && child(node, name)?.attrs.get('value');
    const controlAttrs = { sequencer: attribute(flashiness, 'sequencer'), multiples: attribute(flashiness, 'multiples'),
      flash: attribute(entry, 'flash'), intensity: attribute(entry, 'intensity'), bpm: attribute(item, 'sequencerBpm') };
    const group = uint(attribute(entry, 'lightGroup')?.value);
    const multiplierAttr = attribute(item, 'timeMultiplier'), multiplier = multiplierAttr ? finiteFloat(multiplierAttr.value) : 1;
    if (light.playback && multiplier !== undefined && multiplier > 0 && multiplier <= 100) {
      if (multiplierAttr) light.playback.timeMultiplier = multiplier;
    }
    const originalIntensity = finiteFloat(controlAttrs.intensity?.value);
    const validIntensity = originalIntensity !== undefined && originalIntensity >= 0 && originalIntensity <= 8;
    const multiple = uint(controlAttrs.multiples?.value);
    const rotateVal = attribute(entry, 'rotate')?.value?.trim().toLowerCase();
    const syncVal = attribute(flashiness, 'syncToBpm')?.value?.trim().toLowerCase();
    const flashVal = controlAttrs.flash?.value?.trim().toLowerCase() || '';
    const reason = index >= 20 ? 'Only original siren1–siren20 slots are supported.'
      : rotateVal !== 'false' ? 'Rotating or unspecified sirens require a separate validated controller; flash editing is unsupported.'
      : syncVal !== 'true' ? 'Flashiness is not explicitly synchronized to BPM; original controller timing is preserved.'
      : !light.editable || !light.playback || !validIntensity || !multiple || multiple > 255 || !['true', 'false'].includes(flashVal)
        || multiplier === undefined || multiplier <= 0 || multiplier > 100
        ? 'Missing, invalid or unsupported original flash, intensity, multiples, tempo or time multiplier attributes.' : undefined;
    if (!reason && light.playback && light.playback.timeMultiplier === undefined) light.playback.timeMultiplier = 1;
    light.configuration = { editable: !reason, ...(reason ? { reason } : {}), ...(group !== undefined && group <= 255 ? { group } : {}) };
    return { light, attr, packed, doc, controlAttrs };
  }));
  const matchedBpm = matches[0] ? uint(child(matches[0].item, 'sequencerBpm')?.attrs.get('value')?.value) : undefined;
  return { bindings, warnings, missingFiles, sirenSettingId: setting && matches.length ? setting : undefined, sequencerBpm: matchedBpm };
}

export function inspectEmergencyMeta(model: string, documents: EmergencyMetaDocument[]) {
  const result = analyze(model, documents);
  return {
    lights: result.bindings.map(b => b.light),
    warnings: result.warnings,
    missingFiles: result.missingFiles,
    ...(result.sirenSettingId ? { sirenSettingId: result.sirenSettingId } : {}),
    ...(result.sequencerBpm ? { sequencerBpm: result.sequencerBpm } : {}),
  };
}

export function patchEmergencyMeta(model: string, documents: EmergencyMetaDocument[], edits: EmergencyColorEdit[], acknowledgeShared: boolean, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS) {
  validateLightEdits(edits);
  const { bindings } = analyze(model, documents), output = new Map(documents.map(d => [d.name, d.text]));
  assertEmergencyControlBindings(controls, bindings.map(binding => binding.light), acknowledgeShared);
  const patches = new Map<string, Array<{ start: number; end: number; value: string }>>();
  for (const edit of edits) {
    const binding = bindings.find(b => b.light.id === edit.id);
    if (!binding?.attr || binding.packed === undefined) throw new Error('Unsupported or missing META light binding.');
    if (binding.light.shared && !acknowledgeShared) throw new Error('Acknowledge all shared siren-setting users before editing.');
    const rgb = colorRgb(edit.color), packed = ((binding.packed & 0xff000000) | (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]) >>> 0;
    const value = /^0x/i.test(binding.attr.value) ? '0x' + packed.toString(16).padStart(8, '0').toUpperCase() : String(packed);
    patches.set(binding.doc.name, [...(patches.get(binding.doc.name) || []), { start: binding.attr.start, end: binding.attr.end, value }]);
  }
  const addPatch = (name: string, attr: Attribute | undefined, value: string) => {
    if (!attr) throw new Error('Missing original META control attribute; creating fields is unsupported.');
    if (attr.value !== value) patches.set(name, [...(patches.get(name) || []), { start: attr.start, end: attr.end, value }]);
  };
  for (const edit of controls.edits) {
    const binding = bindings.find(binding => binding.light.id === edit.id)!;
    const effective = effectiveEmergencyPlayback(binding.light, controls)!;
    if (edit.sequencer !== undefined || edit.phase !== undefined || edit.enabled !== undefined) {
      addPatch(binding.doc.name, binding.controlAttrs.sequencer, String(effective.sequencer));
      if (edit.sequencer !== undefined) addPatch(binding.doc.name, binding.controlAttrs.multiples, '1');
      addPatch(binding.doc.name, binding.controlAttrs.flash, String(effective.flash));
    }
    if (edit.intensity !== undefined || edit.enabled !== undefined) addPatch(binding.doc.name, binding.controlAttrs.intensity, String(effective.intensity));
  }
  if (controls.bpm !== undefined && bindings.length) addPatch(bindings[0].doc.name, bindings[0].controlAttrs.bpm, String(controls.bpm));
  for (const [name, changes] of patches) {
    let text = output.get(name)!;
    let boundary = text.length;
    for (const patch of changes.sort((a, b) => b.start - a.start)) {
      if (patch.start < 0 || patch.end > boundary || patch.end < patch.start) throw new Error('Overlapping or invalid META control patch ranges.');
      text = text.slice(0, patch.start) + patch.value + text.slice(patch.end); boundary = patch.start;
    }
    parseXml(text); output.set(name, text);
  }
  const reopened = analyze(model, [...output].map(([name, text]) => ({ name, text })));
  for (const binding of bindings) {
    const after = reopened.bindings.find(candidate => candidate.light.id === binding.light.id);
    if (!after) throw new Error('Original META light identity changed on reopening.');
    const edit = controls.edits.find(edit => edit.id === binding.light.id);
    const expected = edit || controls.bpm !== undefined ? effectiveEmergencyPlayback(binding.light, controls) : binding.light.playback;
    if (JSON.stringify(after.light.playback) !== JSON.stringify(expected)) throw new Error('META control values failed reopening.');
  }
  return output;
}
