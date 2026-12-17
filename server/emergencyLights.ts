import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { deflateSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { nativeAssetTool, runNativeAssetTool } from './nativeAssetTool.ts';
import { computeRsc7SegmentSize, inflateRsc7Stream, rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { isSafeAssetName, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import { EMERGENCY_EMISSIVE_SHADERS, isEmergencyBone, colorRgb, rgbColor, colorFamily, tintEmergencyTexture, mergeEmergencyTextureEdits, emergencyTextureColors, emergencyTextureColorCounts, inspectEmergencyShades, validateLightEdits,
  type EmergencyLight, type EmergencyInspection, type EmergencyColorEdit } from '../src/utils/emergencyLights.ts';
import { inspectEmergencyMeta, patchEmergencyMeta, type EmergencyMetaDocument } from '../src/utils/emergencyMeta.ts';
import type { NativeDescriptor } from './nativeUv.ts';
import { validateAppearanceScope, linkEmergencyPeerShades, type AppearanceBounds } from './emergencyAppearance.ts';
import { emergencyTextureOwner, emergencyTextureOwnerKey } from './emergencyTextureOwnership.ts';
import { selectEmergencyPatchAssets, EMERGENCY_PATCH_INSTRUCTIONS } from './emergencyPatch.ts';
import { assertEmergencyControlBindings, validateEmergencyControls, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from '../src/utils/emergencyConfiguration.ts';
import { packageFiveMResourceEntries } from '../src/utils/fivemResourcePack.ts';
import { ensureCompleteFiveMMetaFiles, type VehicleBoundsMeters } from '../src/utils/vehicleMetaGenerator.ts';
import { convertElsToNonElsRequest } from './elsToNonElsConverter.ts';

import {
  inspectMetaSettingsBuiltin,
  inspectNativeBuiltin,
  type NativeLight,
  type ModelReport,
  type TextureReport,
  type DictionaryReport,
  type NativeReport,
} from './nativeEmergencyInspector.ts';

const ensure: (value: unknown, message: string) => asserts value = (value, message) => { if (!value) throw new Error(message); };
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const emissiveHashes = new Set(EMERGENCY_EMISSIVE_SHADERS.flatMap(name => [rageJoaat(name), rageJoaat(name + '.sps')]));
const diffuseHashes = new Set(['DiffuseSampler', 'TextureSampler', 'diffuseTex'].map(rageJoaat));
const textureKey = (name: unknown) => typeof name === 'string' && name.trim() && !/^(none|null)$/i.test(name) ? name.toLowerCase() : null;
interface Asset { name: string; bytes: Uint8Array }
interface Resource { asset: Asset; bytes: Uint8Array; system: number }
interface Binding { light: EmergencyLight; native?: NativeLight; texture?: TextureReport }
interface Loaded { assets: Asset[]; report: NativeReport; bindings: Binding[]; inspection: EmergencyInspection; metadata: EmergencyMetaDocument[]; resources: Map<string, Resource>; vehicleBoundsMeters: VehicleBoundsMeters | null }

async function hasExternalNativeInspector() {
  const marker = await readFile(path.join(path.dirname(nativeAssetTool), 'emergency-lights-version.txt'), 'utf8').catch(() => '');
  const available = marker.trim() === '2' && await access(nativeAssetTool).then(() => true, () => false);
  const controlMarker = await readFile(path.join(path.dirname(nativeAssetTool), 'emergency-controls-version.txt'), 'utf8').catch(() => '');
  return { available, configurationAvailable: available && controlMarker.trim() === '1' };
}

export async function emergencyLightsCapabilities() {
  const external = await hasExternalNativeInspector();
  return {
    available: true,
    configurationAvailable: true,
    engine: external.available && external.configurationAvailable ? 'codewalker' : 'builtin_rsc7',
    reason: null,
  };
}

async function resource(asset: Asset): Promise<Resource> {
  ensure(asset.bytes.length > 16, `Incomplete native header: ${asset.name}`);
  const view = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength), model = /\.yft$/i.test(asset.name);
  ensure(view.getUint32(0, true) === 0x37435352 && (!model || view.getUint32(4, true) === 162), 'Only complete unencrypted PC RSC7 resources are supported.');
  const system = computeRsc7SegmentSize(view.getUint32(8, true));
  const size = system + computeRsc7SegmentSize(view.getUint32(12, true));
  ensure(size > 0 && size <= (model ? 128 : 512) * 1024 * 1024, `Native resource exceeds its complete-resource budget: ${asset.name}`);
  const inflated = await inflateRsc7Stream(asset.bytes, size, (model ? 128 : 512) * 1024 * 1024);
  ensure(inflated?.length === size, `Cannot fully decompress ${asset.name}.`);
  return { asset, bytes: inflated.slice(), system };
}

function offset(r: Resource, pointer: number, length: number) {
  ensure(Number.isSafeInteger(pointer) && pointer > 0 && pointer <= 0xffffffff && Number.isSafeInteger(length) && length > 0, 'Unsupported native color address.');
  const segment = pointer >>> 28, at = (pointer & 0x0fffffff) + (segment === 6 ? r.system : 0);
  ensure((segment === 5 || segment === 6) && at + length <= (segment === 5 ? r.system : r.bytes.length), 'Native color range exceeds its declared segment.');
  return at;
}

function indexedBounds(r: Resource, c: NativeDescriptor): AppearanceBounds | null {
  const position = c.channels.find(a => a.channel === 0 && a.type === 6);
  const uv = c.channels.find(a => a.channel === 6 && [1, 5].includes(a.type));
  if (!position || !uv || !c.dataAddresses.length || !c.indexCount || c.stride < position.offset + 12) return null;
  try {
    const vertex = offset(r, c.dataAddresses[0], c.vertices * c.stride), indices = offset(r, c.indices, c.indexCount * 2);
    const view = new DataView(r.bytes.buffer, r.bytes.byteOffset, r.bytes.byteLength);
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < c.indexCount; i++) {
      const index = view.getUint16(indices + i * 2, true); if (index >= c.vertices) return null;
      for (let axis = 0; axis < 3; axis++) {
        const v = view.getFloat32(vertex + index * c.stride + position.offset + axis * 4, true);
        if (!Number.isFinite(v)) return null;
        bounds.min[axis] = Math.min(bounds.min[axis], v); bounds.max[axis] = Math.max(bounds.max[axis], v);
      }
    }
    return bounds;
  } catch { return null; }
}

function texturePreview(source: Uint8Array, entry: TextureReport): NonNullable<EmergencyLight['preview']> {
  const length = entry.width * entry.height * (entry.format === 'D3DFMT_A8R8G8B8' ? 4 : 1);
  if (length <= 4 * 1024 * 1024) return { data: Buffer.from(source.subarray(0, length)).toString('base64'), format: entry.format, width: entry.width, height: entry.height };
  ensure(entry.format === 'D3DFMT_A8R8G8B8', 'Compressed preview exceeds the validated size budget.');
  const scale = Math.max(entry.width, entry.height) / 1024, width = Math.floor(entry.width / scale), height = Math.floor(entry.height / scale);
  const sampled = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = (Math.floor(y * scale) * entry.width + Math.floor(x * scale)) * 4;
    sampled.set(source.subarray(at, at + 4), (y * width + x) * 4);
  }
  return { data: Buffer.from(sampled).toString('base64'), format: entry.format, width, height, sampled: true };
}

async function inspectNative(assets: Asset[], work: string, includeMeta = false): Promise<NativeReport> {
  const external = await hasExternalNativeInspector();
  if (!external.available || (includeMeta && !external.configurationAvailable)) {
    const result = await inspectNativeBuiltin(assets, includeMeta);
    for (const item of [...result.models, ...result.inventories]) {
      ensure(item.sha256 === hash(assets.find(a => a.name === item.file)!.bytes), 'Independent native input hash mismatch.');
    }
    return result;
  }
  const models: string[] = [], inventories: string[] = [];
  let completeResourceBytes = 0;
  for (const asset of assets.filter(a => /\.(yft|ytd)$/i.test(a.name))) {
    // Validate complete-resource budgets before invoking the native reader.
    ensure(asset.bytes.length > 16, `Incomplete RSC7 header: ${asset.name}`);
    const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
    ensure(header.getUint32(0, true) === 0x37435352 && (!/\.yft$/i.test(asset.name) || header.getUint32(4, true) === 162), `Invalid or unsupported PC RSC7 header: ${asset.name}`);
    const size = computeRsc7SegmentSize(header.getUint32(8, true)) + computeRsc7SegmentSize(header.getUint32(12, true));
    ensure(size > 0 && size <= (/\.yft$/i.test(asset.name) ? 128 : 512) * 1024 * 1024, 'Native resource budget exceeded.');
    completeResourceBytes += size; ensure(completeResourceBytes <= 768 * 1024 * 1024, 'Combined native resource budget exceeded.');
    const complete = await inflateRsc7Stream(asset.bytes, size, /\.yft$/i.test(asset.name) ? 128 * 1024 * 1024 : 512 * 1024 * 1024);
    ensure(complete?.length === size, `Original resource is incomplete: ${asset.name}`);
    const file = path.join(work, asset.name); await writeFile(file, asset.bytes);
    (/\.yft$/i.test(asset.name) ? models : inventories).push(file);
  }
  const job = path.join(work, 'job.json'), report = path.join(work, 'inspection.json');
  const metadata: string[] = [];
  if (includeMeta) for (const asset of assets.filter(asset => /\.meta$/i.test(asset.name))) {
    decodeMeta(asset); const file = path.join(work, asset.name); await writeFile(file, asset.bytes); metadata.push(file);
  }
  await writeFile(job, JSON.stringify({ models, inventories, dictionaries: [], metadata }));
  await runNativeAssetTool(job, report);
  const result: NativeReport = JSON.parse(await readFile(report, 'utf8'));
  if (!result.reader) result.reader = 'CodeWalker.Core';
  if (includeMeta) ensure(result.emergencyControlsVersion === 1 && result.metaSettings?.length === metadata.length, 'Update the native exporter to independently verify siren controls.');
  ensure(result.emergencyLightsVersion === 2 && result.models?.length === models.length && result.inventories?.length === inventories.length
    && result.models.every(m => Array.isArray(m.embeddedTextures)), 'Update the native emergency light inspector.');
  for (const item of [...result.models, ...result.inventories]) ensure(item.sha256 === hash(assets.find(a => a.name === item.file)!.bytes), 'Independent native input hash mismatch.');
  return result;
}

const decodeMeta = (asset: Asset): EmergencyMetaDocument => {
  ensure(asset.bytes.length <= 2 * 1024 * 1024 && !(asset.bytes[0] === 255 && asset.bytes[1] === 254), 'META must be bounded UTF-8 XML; UTF-16 is unsupported.');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(asset.bytes);
  ensure(!/<\?xml[^>]*encoding\s*=\s*["'](?!utf-8|UTF-8)[^"']+/i.test(text), 'Only UTF-8 META encoding is supported.');
  return { name: asset.name, text };
};

async function load(assets: Asset[], activeModel: string, work: string): Promise<Loaded> {
  const report = await inspectNative(assets, work), bindings: Binding[] = [], resources = new Map<string, Resource>();
  const metadata = assets.filter(a => /\.meta$/i.test(a.name)).map(decodeMeta);
  const meta = inspectEmergencyMeta(activeModel, metadata), warnings = [...meta.warnings], missingFiles = [...meta.missingFiles];
  for (const light of meta.lights) bindings.push({ light: { ...light, effect: 'configuration', label: `Corona / ${light.label}`, reason: 'META controls the siren corona, not colored lens or display pixels. Edit Appearance entries as well for visible surfaces.' } });
  for (const model of report.models) {
    ensure(Array.isArray(model.emergencyLights) && Array.isArray(model.nativeLayout), 'Native emergency descriptors are missing.');
    for (const native of model.emergencyLights) {
      ensure(native.length === 168 && /^#[0-9a-f]{6}$/i.test(native.color) && Number.isInteger(native.owners) && native.owners > 0 && Array.isArray(native.boneNames), 'Update the native inspector: unsupported or incomplete light ownership record.');
      const bones = native.boneNames, confirmed = bones.length > 0 && bones.every(isEmergencyBone);
      const componentIds = model.nativeLayout.filter(c => c.boneNames.some(b => bones.includes(b))).map(c => c.id);
      bindings.push({ native, light: { id: `native:${model.file}:${native.address}`, label: `${native.bone || 'Unbound native light'} · ${model.file}`,
        kind: 'native', effect: 'emitter', file: model.file, model: model.file, color: native.color, boneNames: bones, componentIds,
        confirmed, mechanisms: ['YFT light RGB', ...(native.flashiness ? ['Native flashiness'] : []), ...(bones.some(b => /^extra_/i.test(b)) ? ['Vehicle extra'] : [])],
        affected: [...bones, `${native.owners} native owner(s) of this RGB record`], shared: native.owners > 1, editable: true,
        reason: confirmed ? undefined : 'Native light detected; emergency role is unconfirmed. Ordinary vehicle lamps may be included.' } });
    }
  }
  // The active model's mesh bindings are exact; no base/hi correspondence is guessed.
  const allComponents = report.models.flatMap(m => m.nativeLayout.map(c => ({ model: m, component: c, assignment: c.assignments.find(a => a.index === c.shaderIndex) })));
  for (const { light } of bindings.filter(b => b.light.kind === 'siren')) {
    const users = allComponents.filter(u => u.component.boneNames.some(b => light.boneNames.includes(b)));
    if (users.some(u => u.assignment && emissiveHashes.has(u.assignment.shaderHash))) light.mechanisms.push('Emissive material');
    const names = [...new Set(users.flatMap(u => u.assignment?.textures.filter(t => diffuseHashes.has(t.samplerHash) && textureKey(t.texture)).map(t => t.texture) || []))];
    light.mechanisms.push(...names.map(name => `Texture: ${name}`));
    if (users.some(u => u.component.boneNames.some(b => /^extra_\d+$/i.test(b)))) light.mechanisms.push('Vehicle extra');
  }
  for (const model of report.models) {
    const bones = [...new Set(model.nativeLayout.flatMap(c => c.boneNames).filter(isEmergencyBone))];
    for (const bone of bones) {
      const hasMeta = bindings.some(b => b.light.kind === 'siren' && b.light.boneNames.includes(bone));
      const hasNative = bindings.some(b => b.native && b.light.model === model.file && b.light.boneNames.includes(bone));
      if (hasMeta || hasNative) continue;
      const components = model.nativeLayout.filter(c => c.boneNames.includes(bone));
      bindings.push({ light: { id: `bone:${model.file}:${bone}`, label: `${bone} · ${model.file}`, kind: 'unsupported', file: model.file, model: model.file,
        color: '#FFFFFF', boneNames: [bone], componentIds: components.map(c => c.id), confirmed: true,
        mechanisms: ['Siren bone', 'Emissive / configuration driven'], affected: [bone], shared: false, editable: false,
        reason: 'Import the matching carvariations.meta and carcols.meta for this siren color. Individual native shader/vertex light color rewriting is unsupported.' } });
    }
  }
  const bounds = new Map<string, AppearanceBounds | null>();
  for (const model of report.models) {
    const r = await resource(assets.find(a => a.name === model.file)!);
    for (const c of model.nativeLayout) bounds.set(`${model.file}:${c.id}`, indexedBounds(r, c));
  }
  const anchors = allComponents.filter(u => u.assignment && emissiveHashes.has(u.assignment.shaderHash)
    && u.component.boneNames.length && u.component.boneNames.every(isEmergencyBone));
  const resolveOwner = (model: ModelReport, ref: { texture: string; embeddedAddress?: number }) => {
    try { return { owner: emergencyTextureOwner(model.file, ref, model.embeddedTextures, report.inventories), error: '' }; }
    catch (error) { return { owner: null, error: (error as Error).message }; }
  };
  const usages = allComponents.flatMap(u => u.assignment?.textures.filter(t => textureKey(t.texture)).map(ref => {
    const resolved = resolveOwner(u.model, ref);
    return { ...u, ref, ...resolved, key: emergencyTextureOwnerKey(resolved.owner, ref.texture) };
  }) || []);
  const targets = new Map(usages.filter(u => diffuseHashes.has(u.ref.samplerHash)).map(u => [u.key, u]));
  const dictionaries = [...report.inventories, ...report.models.map(m => ({ file: m.file, sha256: m.sha256, textures: m.embeddedTextures }))];
  for (const [key, target] of targets) {
    const texture = textureKey(target.ref.texture)!;
    const users = [...new Map(usages.filter(u => u.key === key).map(u => [`${u.model.file}:${u.component.id}`, u])).values()];
    const emitterDiffuse = usages.some(u => u.key === key && diffuseHashes.has(u.ref.samplerHash)
      && emissiveHashes.has(u.assignment!.shaderHash) && u.component.boneNames.length > 0 && u.component.boneNames.every(isEmergencyBone));
    const refs = report.models.flatMap(m => m.textureReferences.filter(t => textureKey(t.texture)
      && emergencyTextureOwnerKey(resolveOwner(m, t).owner, t.texture) === key).map(t => ({ ...t, diffuseReuse: t.diffuseReuse || emitterDiffuse })));
    const completeUsers = report.models.every(m => m.geometries === new Set(m.nativeLayout.map(c => c.geometry).filter(Boolean)).size);
    const issues = report.models.flatMap(model => {
      const localUsers = users.filter(u => u.model === model);
      if (!localUsers.length) return [];
      return validateAppearanceScope(localUsers.map(u => ({ shaderHash: u.assignment!.shaderHash, boneNames: u.component.boneNames,
        bounds: bounds.get(`${model.file}:${u.component.id}`) || null })),
      anchors.filter(u => u.model === model).map(u => bounds.get(`${model.file}:${u.component.id}`)).filter((b): b is AppearanceBounds => !!b), refs);
    });
    const emissiveCandidate = users.some(u => u.assignment && emissiveHashes.has(u.assignment.shaderHash));
    // Ordinary surfaces are not presented as emergency candidates merely because they have RGB pixels.
    if (issues.length && !emissiveCandidate) continue;
    const safe = completeUsers && refs.length > 0 && !issues.length;
    const dictionary = target.owner ? dictionaries.find(d => d.file === target.owner!.file) : undefined;
    const entry = dictionary?.textures.find(t => t.address === target.owner!.address && t.name.toLowerCase() === texture);
    const aliases = entry && dictionary!.textures.some(t => t !== entry && t.address < entry.address + entry.length && entry.address < t.address + t.length);
    const overlapsGeometry = entry && target.owner?.embedded && report.models.find(m => m.file === dictionary!.file)!.nativeLayout.some(c =>
      [...c.dataAddresses.map(address => ({ address, length: c.vertices * c.stride })), { address: c.indices, length: c.indexCount * 2 }]
        .some(range => range.address < entry.address + entry.length && entry.address < range.address + range.length));
    const duplicateName = entry && dictionary!.textures.filter(t => t.name.toLowerCase() === texture).length !== 1;
    let reason = target.error || (!safe ? [...new Set(issues)].join(' ') || 'Incomplete native material ownership inventory.'
      : !entry ? `Import the original YTD containing exactly "${texture}".`
      : duplicateName ? 'Multiple embedded entries share this texture name; independent preview/recoloring is unsupported.'
      : aliases ? 'Texture pixel buffer aliases another dictionary entry; independent recoloring is unsupported.'
      : overlapsGeometry ? 'Embedded pixel buffer aliases native geometry; recoloring is unsupported.'
      : !['D3DFMT_DXT3', 'D3DFMT_DXT5', 'D3DFMT_A8R8G8B8'].includes(entry.format) ? `No validated alpha-preserving writer for ${entry.format}.` : undefined);
    if (!entry && !target.error) missingFiles.push(`Original YTD owning emergency texture "${texture}"`);
    const bones = [...new Set(users.flatMap(u => u.component.boneNames))];
    const light: EmergencyLight = { id: `texture:${dictionary?.file || 'missing'}:${texture}${target.owner?.embedded ? ':' + target.owner.address : ''}`, label: `Appearance / ${entry?.name || texture}${target.owner?.embedded ? ' · ' + dictionary!.file : ''}`,
      kind: 'texture', effect: 'appearance', file: dictionary?.file || 'Missing original YTD', color: '#FFFFFF', texture,
      storage: target.owner?.embedded ? 'yft' : 'ytd', boneNames: bones,
      componentIds: users.filter(u => u.model.file === activeModel && u.assignment!.textures.some(t => diffuseHashes.has(t.samplerHash)
        && emergencyTextureOwnerKey(resolveOwner(u.model, t).owner, t.texture) === key)).map(u => u.component.id), model: activeModel,
      confirmed: safe, mechanisms: [target.owner?.embedded ? 'Embedded texture (YFT)' : 'Visible texture (YTD)', 'Exact diffuse users', 'Bounded emergency assembly'],
      affected: [...new Set(users.map(u => `${u.model.file}: ${u.component.boneNames.join(', ') || u.component.bone}`))],
      shared: users.length > 1, editable: !reason, reason };
    if (entry && dictionary && !reason) {
      let r = resources.get(dictionary.file); if (!r) { r = await resource(assets.find(a => a.name === dictionary.file)!); resources.set(dictionary.file, r); }
      const at = offset(r, entry.address, entry.length), source = r.bytes.subarray(at, at + entry.length);
      ensure(hash(source) === entry.payloadHash, 'Independent texture payload does not match original resource.');
      try {
        ensure(entry.stride === entry.width * (entry.format === 'D3DFMT_A8R8G8B8' ? 4 : 1), 'Unsupported native texture row stride.');
        const validation = tintEmergencyTexture(source, entry.format, '#FFFFFF', entry);
        light.preview = texturePreview(source, entry);
        light.shadeReferences = Object.fromEntries(Object.entries(inspectEmergencyShades(source, entry.format, entry.width, entry.height))
          .map(([family, reference]) => [family, { ...reference, file: dictionary.file, texture: entry.name }]));
        const colors = emergencyTextureColors(Buffer.from(light.preview.data, 'base64'), light.preview.format, light.preview.width, light.preview.height);
        ensure(colors.length, 'No supported visible color family was detected.');
        for (const color of colors) bindings.push({ texture: entry, light: { ...light,
          id: `${light.id}:${color.name}`, label: `Appearance / ${color.name} / ${entry.name}${target.owner?.embedded ? ' · ' + dictionary.file : ''}`, color: color.color, sourceColor: color.color,
          reason: `Changes original ${color.name.toLowerCase()} areas across every listed user, including shared lenses, housings or displays. Other RGB endpoints and alpha remain unchanged. Compressed mixed-color edges may remain; export reports residual pixels.${validation.preservedTailBytes ? ` ${validation.preservedTailBytes} legacy mip-tail bytes remain unchanged.` : ''}` } });
        continue;
      } catch (error) { reason = error instanceof Error ? error.message : 'Unsupported native texture layout.'; light.editable = false; light.reason = reason; }
    }
    bindings.push({ light, texture: entry });
  }
  const shadePeers = bindings.filter(b => b.texture && b.light.editable && b.light.confirmed).map(b => ({
    model: b.light.model, file: b.light.file, texture: b.texture!.name, boneNames: b.light.boneNames,
    format: b.texture!.format, width: b.texture!.width, height: b.texture!.height, levels: b.texture!.levels,
    references: b.light.shadeReferences || {},
  }));
  for (const binding of bindings) if (binding.texture && binding.light.editable) {
    const own = shadePeers.find(p => p.file === binding.light.file && p.texture === binding.texture!.name);
    if (own) binding.light.shadeReferences = linkEmergencyPeerShades(own, shadePeers);
  }
  // Do not silently drop emissive materials with no usable diffuse texture, or extra candidates.
  for (const { model, component, assignment } of allComponents) {
    const emissive = assignment && emissiveHashes.has(assignment.shaderHash), extra = component.boneNames.some(b => /^extra_\d+$/i.test(b));
    if ((!emissive && !extra) || (emissive && assignment!.textures.some(t => diffuseHashes.has(t.samplerHash) && textureKey(t.texture)))) continue;
    bindings.push({ light: { id: `unsupported:${model.file}:${component.id}`, label: `${component.boneNames.join(', ') || component.bone} · ${emissive ? 'Emissive material' : 'Extra candidate'}`,
      kind: 'unsupported', file: model.file, model: model.file, color: '#FFFFFF', boneNames: component.boneNames, componentIds: [component.id],
      confirmed: component.boneNames.some(isEmergencyBone), mechanisms: [emissive ? 'Emissive material' : 'Vehicle extra'], affected: component.boneNames,
      shared: false, editable: false, reason: emissive ? 'No editable original diffuse texture. Native shader constants and vertex light IDs/colors require a separate validated writer.'
        : 'An extra is not proof of an emergency light. Check the vehicle ELS XML or resource script/configuration to identify its controller; external controller files are not imported or rewritten here.' } });
  }
  warnings.push('Studio playback approximates native flash timing; it does not emulate GTA/ELS. Pattern, intensity and tempo export requires supported original META. IDs, extras, rotation and other vehicle behavior are preserved.');
  warnings.push('ELS XML and scripted lighting cannot be inferred from YFT/YTD alone. External controller edits, new lights, shader allocations and packed vertex light colors are unsupported.');
  warnings.push('Only supplied files are scanned. Shared siren settings or textures may also be used by resources that were not supplied.');
  if (!report.models.some(m => /_hi\.yft$/i.test(m.file))) warnings.push('No hi companion supplied; none will be synthesized.');
  const activeReport = report.models.find(m => m.file === activeModel) || report.models[0];
  const vehicleBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  if (activeReport) {
    for (const c of activeReport.nativeLayout) {
      const b = bounds.get(`${activeReport.file}:${c.id}`);
      if (!b) continue;
      for (let axis = 0; axis < 3; axis++) {
        vehicleBounds.min[axis] = Math.min(vehicleBounds.min[axis], b.min[axis]);
        vehicleBounds.max[axis] = Math.max(vehicleBounds.max[axis], b.max[axis]);
      }
    }
  }
  const hasVehicleBounds = Number.isFinite(vehicleBounds.min[0]);
  const vLenY = Math.max(0.5, vehicleBounds.max[1] - vehicleBounds.min[1]);
  const vHeightZ = Math.max(0.3, vehicleBounds.max[2] - vehicleBounds.min[2]);
  const vHalfX = Math.max(0.25, (vehicleBounds.max[0] - vehicleBounds.min[0]) * 0.5);
  const classifyCentroid = (centroid: [number, number, number]): { zone: 'Roof' | 'Front' | 'Rear' | 'Side' | 'Body'; tier: 'upper' | 'lower' } | null => {
    if (!hasVehicleBounds) return null;
    // GTA V native coordinates: X = right/left, Y = forward (+Y front, -Y rear), Z = up (+Z roof).
    const relZ = (centroid[2] - vehicleBounds.min[2]) / vHeightZ;
    const relY = (centroid[1] - vehicleBounds.min[1]) / vLenY;
    const relX = Math.abs(centroid[0] - (vehicleBounds.min[0] + vehicleBounds.max[0]) * 0.5) / vHalfX;
    let zone: 'Roof' | 'Front' | 'Rear' | 'Side' | 'Body';
    if (relZ >= 0.72) zone = 'Roof';
    else if (relY >= 0.72) zone = 'Front';
    else if (relY <= 0.28) zone = 'Rear';
    else if (relX >= 0.65) zone = 'Side';
    else zone = 'Body';
    return { zone, tier: relZ >= 0.62 ? 'upper' : 'lower' };
  };

  // Attach spatial zone/tier metadata to every detected light binding from active model geometry bounds.
  if (activeReport && hasVehicleBounds) {
    for (const { light } of bindings) {
      const boneSet = new Set(light.boneNames.map(b => b.toLowerCase()));
      const compSet = new Set(light.componentIds);
      const matched = activeReport.nativeLayout.filter(c =>
        (compSet.size > 0 && compSet.has(c.id))
        || (boneSet.size > 0 && c.boneNames.some(b => boneSet.has(b.toLowerCase())))
      );
      if (!matched.length) continue;
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const c of matched) {
        const b = bounds.get(`${activeReport.file}:${c.id}`);
        if (!b) continue;
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], b.min[axis]);
          max[axis] = Math.max(max[axis], b.max[axis]);
        }
      }
      if (!Number.isFinite(min[0])) continue;
      const centroid: [number, number, number] = [
        (min[0] + max[0]) * 0.5,
        (min[1] + max[1]) * 0.5,
        (min[2] + max[2]) * 0.5,
      ];
      const classified = classifyCentroid(centroid);
      if (classified) {
        light.zone = classified.zone;
        light.tier = classified.tier;
        light.centroid = centroid;
      }
    }
  }

  const elsExtraMap = new Map<string, {
    bone: string;
    emissive: boolean;
    vertexCount: number;
    meshCount: number;
    textures: Set<string>;
    min: [number, number, number];
    max: [number, number, number];
  }>();
  if (activeReport) {
    for (const c of activeReport.nativeLayout) {
      const assignment = c.assignments.find(a => a.index === c.shaderIndex);
      const isEmissive = !!(assignment && emissiveHashes.has(assignment.shaderHash));
      const texNames = assignment?.textures.filter(t => diffuseHashes.has(t.samplerHash) && textureKey(t.texture)).map(t => t.texture) || [];
      const compBounds = bounds.get(`${activeReport.file}:${c.id}`);
      for (const bone of c.boneNames) {
        if (!/^extra_(?:[1-9]|1[0-2])$/i.test(bone)) continue;
        const key = bone.toLowerCase();
        const entry = elsExtraMap.get(key) || {
          bone,
          emissive: false,
          vertexCount: 0,
          meshCount: 0,
          textures: new Set<string>(),
          min: [Infinity, Infinity, Infinity] as [number, number, number],
          max: [-Infinity, -Infinity, -Infinity] as [number, number, number],
        };
        if (isEmissive) entry.emissive = true;
        entry.vertexCount += c.vertices;
        entry.meshCount += 1;
        for (const t of texNames) entry.textures.add(t);
        if (compBounds) {
          for (let axis = 0; axis < 3; axis++) {
            entry.min[axis] = Math.min(entry.min[axis], compBounds.min[axis]);
            entry.max[axis] = Math.max(entry.max[axis], compBounds.max[axis]);
          }
        }
        elsExtraMap.set(key, entry);
      }
    }
  }
  const elsExtras = [...elsExtraMap.values()]
    .map(e => {
      let centroid: [number, number, number] | undefined;
      let zone: 'Roof' | 'Front' | 'Rear' | 'Side' | 'Body' | undefined;
      if (Number.isFinite(e.min[0])) {
        centroid = [
          (e.min[0] + e.max[0]) * 0.5,
          (e.min[1] + e.max[1]) * 0.5,
          (e.min[2] + e.max[2]) * 0.5,
        ];
        zone = classifyCentroid(centroid)?.zone;
      }
      return {
        bone: e.bone,
        emissive: e.emissive,
        vertexCount: e.vertexCount,
        meshCount: e.meshCount,
        textures: [...e.textures],
        ...(zone ? { zone } : {}),
        ...(centroid ? { centroid } : {}),
      };
    })
    .sort((a, b) => (Number(a.bone.split('_')[1]) || 0) - (Number(b.bone.split('_')[1]) || 0));
  const occupiedSirenSlots = new Set(meta.lights.flatMap(light =>
    light.sirenIndex && light.playback?.sequencer ? [light.sirenIndex] : []));
  for (const model of report.models.filter(model => vehicleAssetKey(model.file) === vehicleAssetKey(activeModel))) {
    for (const component of [...model.nativeLayout, ...model.emergencyLights]) for (const bone of component.boneNames) {
      const slot = /^siren([1-9]|1\d|20)$/i.exec(bone);
      if (slot) occupiedSirenSlots.add(Number(slot[1]));
    }
  }
  const assetFingerprint = hash(JSON.stringify([activeModel, assets.map(a => [a.name, hash(a.bytes)]).sort((a, b) => a[0].localeCompare(b[0]))]));
  const vehicleBoundsMeters: VehicleBoundsMeters | null = hasVehicleBounds
    ? {
        width: Math.max(0.2, vehicleBounds.max[0] - vehicleBounds.min[0]),
        length: Math.max(0.5, vehicleBounds.max[1] - vehicleBounds.min[1]),
        height: Math.max(0.3, vehicleBounds.max[2] - vehicleBounds.min[2]),
      }
    : null;
  return {
    assets,
    report,
    bindings,
    metadata,
    resources,
    vehicleBoundsMeters,
    inspection: {
      lights: bindings.map(b => b.light),
      warnings,
      missingFiles: [...new Set(missingFiles)],
      assetFingerprint,
      ...(elsExtras.length ? { elsExtras, elsOccupiedSirenSlots: [...occupiedSirenSlots].sort((a, b) => a - b) } : {}),
      ...(meta.sirenSettingId ? { sirenSettingId: meta.sirenSettingId } : {}),
      ...(meta.sequencerBpm ? { sequencerBpm: meta.sequencerBpm } : {}),
      shadeMatchingVersion: 1,
      embeddedTextureVersion: 1,
      patchExportVersion: 1,
      configurationVersion: 1,
    },
  };
}

/** Assert every decompressed byte outside disjoint, approved color ranges is unchanged. */
export function assertEmergencyRanges(original: Uint8Array, output: Uint8Array, ranges: Array<[number, number]>) {
  ensure(original.length === output.length, 'Native resource size changed.');
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0]); let previous = 0;
  for (const [start, length] of sorted) {
    ensure(Number.isSafeInteger(start) && Number.isSafeInteger(length) && start >= previous && length > 0 && start + length <= original.length, 'Overlapping or invalid approved color ranges.');
    for (let i = previous; i < start; i++) ensure(original[i] === output[i], 'Unapproved native resource byte changed.');
    previous = start + length;
  }
  for (let i = previous; i < original.length; i++) ensure(original[i] === output[i], 'Unapproved native resource byte changed.');
}

async function exportLights(loaded: Loaded, activeModel: string, edits: EmergencyColorEdit[], acknowledge: boolean, work: string, matchShade = false, changedFilesOnly = false, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS, fivemResourceLayout = false) {
  assertEmergencyControlBindings(controls, loaded.inspection.lights, acknowledge);
  const output = new Map(loaded.assets.map(a => [a.name, a.bytes])), changes: unknown[] = [], patches = new Map<string, { r: Resource; before: Uint8Array; ranges: Array<[number, number]> }>();
  const expectedPayloads = new Map<string, string>();
  const edited = edits.map(edit => { const binding = loaded.bindings.find(b => b.light.id === edit.id); ensure(binding?.light.editable, binding?.light.reason || 'Unknown or unsupported light binding.');
    ensure(!binding.light.shared || acknowledge, 'Acknowledge all shared light users before editing.'); return { edit, binding }; });
  const getPatch = async (name: string) => {
    let patch = patches.get(name);
    if (!patch) { const r = loaded.resources.get(name) || await resource(loaded.assets.find(a => a.name === name)!); patch = { r, before: r.bytes.slice(), ranges: [] }; patches.set(name, patch); }
    return patch;
  };
  for (const { edit, binding } of edited) {
    if (binding.native) {
      const p = await getPatch(binding.light.file), at = offset(p.r, binding.native.address, binding.native.length), rgb = colorRgb(edit.color);
      ensure(rgbColor(...p.r.bytes.subarray(at + 0x18, at + 0x1b) as unknown as [number, number, number]) === binding.native.color, 'Independent native RGB address mismatch.');
      ensure((binding.native.address >>> 28) === 5 && rgbColor(...p.r.bytes.subarray(at + 0x54, at + 0x57) as unknown as [number, number, number]) === binding.native.volumeColor, 'Independent native volume RGB address mismatch.');
      p.r.bytes.set(rgb, at + 0x18); p.r.bytes.set(rgb, at + 0x54);
      p.ranges.push([at + 0x18, 3], [at + 0x54, 3]);
      changes.push({ id: edit.id, file: binding.light.file, color: edit.color, type: 'native_rgb', address: binding.native.address });
    }
  }
  const textureGroups = new Map<string, typeof edited>();
  for (const item of edited.filter(e => e.binding.texture)) {
    const key = `${item.binding.light.file}:${item.binding.texture!.address}`;
    textureGroups.set(key, [...(textureGroups.get(key) || []), item]);
  }
  for (const group of textureGroups.values()) {
    const { binding } = group[0], entry = binding.texture!;
    const p = await getPatch(binding.light.file), at = offset(p.r, entry.address, entry.length);
    const result = mergeEmergencyTextureEdits(p.before.subarray(at, at + entry.length), entry.format,
      group.map(({ edit, binding }) => ({ color: edit.color, sourceColor: binding.light.sourceColor })), entry,
      { matchShade, references: binding.light.shadeReferences });
    for (const [start, length] of result.ranges) p.r.bytes.set(result.bytes.subarray(start, start + length), at + start);
    for (const [start, length] of result.ranges) p.ranges.push([at + start, length]);
    expectedPayloads.set(binding.light.file + ':' + entry.address, hash(p.r.bytes.subarray(at, at + entry.length)));
    const beforeColors = emergencyTextureColorCounts(p.before.subarray(at, at + entry.length), entry.format, entry.width, entry.height);
    const afterColors = emergencyTextureColorCounts(result.bytes, entry.format, entry.width, entry.height);
    for (const match of result.shadeMatches) if (match.strategy === 'requested_color_no_reference')
      loaded.inspection.warnings.push(`${entry.name}: no confident, unambiguous original target shade; matching uses the requested ${match.color} instead.`);
    for (const match of result.shadeMatches) if (match.targetNormalizationSkipped)
      loaded.inspection.warnings.push(`${entry.name}: ${match.targetNormalizationSkipped}`);
    for (const [index, { edit, binding: selected }] of group.entries()) changes.push({ id: edit.id, file: binding.light.file, color: edit.color,
      sourceColor: selected.light.sourceColor, effect: 'appearance', type: 'texture_rgb', texture: entry.name,
      storage: selected.light.storage,
      shadeMatch: matchShade ? result.shadeMatches[index] : null,
      sourcePixelsBefore: beforeColors.get(colorFamily(...colorRgb(selected.light.sourceColor!))!) || 0,
      sourcePixelsAfter: afterColors.get(colorFamily(...colorRgb(selected.light.sourceColor!))!) || 0,
      alphaAndIndices: 'byte_identical', levels: entry.levels, preservedLegacyMipTailBytes: result.preservedTailBytes });
    for (const { edit, binding: selected } of group) {
      const family = colorFamily(...colorRgb(selected.light.sourceColor!))!, residual = afterColors.get(family) || 0;
      if (residual && family !== colorFamily(...colorRgb(edit.color))) loaded.inspection.warnings.push(`${entry.name}: ${residual} visible ${family.toLowerCase()} top-mip pixels remain from mixed compressed endpoints. Recompression/mask repaint is unsupported; alpha and indices were preserved.`);
    }
  }
  const metaEdits = edited.filter(b => b.binding.light.kind === 'siren').map(b => b.edit);
  if (metaEdits.length || controls.edits.length || controls.bpm !== undefined) {
    const meta = patchEmergencyMeta(activeModel, loaded.metadata, metaEdits, acknowledge, controls);
    for (const [name, text] of meta) output.set(name, strToU8(text));
    changes.push(...metaEdits.map(e => ({ id: e.id, color: e.color, type: 'siren_meta_color', effect: 'corona_configuration_only' })));
    changes.push(...controls.edits.map(edit => ({ ...edit, type: 'siren_meta_controls' })), ...(controls.bpm !== undefined ? [{ type: 'siren_setting_tempo', bpm: controls.bpm, scope: 'entire original siren setting, including authored head/tail sequences and shared users' }] : []));
  }
  const rangeReport = [];
  for (const [name, p] of patches) {
    assertEmergencyRanges(p.before, p.r.bytes, p.ranges);
    const compressed = deflateSync(p.r.bytes, { level: 6 }), bytes = new Uint8Array(16 + compressed.length);
    bytes.set(p.r.asset.bytes.subarray(0, 16)); bytes.set(compressed, 16); output.set(name, bytes);
    rangeReport.push({ file: name, approvedColorRanges: p.ranges.length, bytesOutsideRanges: 'identical', originalResourceHash: hash(p.before), outputResourceHash: hash(p.r.bytes) });
  }
  const hasControls = controls.edits.length > 0 || controls.bpm !== undefined;
  let reopened: NativeReport;
  if (patches.size > 0) {
    const reopenDir = path.join(work, 'reopen'); await import('node:fs/promises').then(fs => fs.mkdir(reopenDir));
    reopened = await inspectNative([...output].map(([name, bytes]) => ({ name, bytes })), reopenDir, hasControls);
  } else {
    // No YFT or YTD bytes were modified; verify every binary stays byte-identical and independently inspect patched META.
    for (const asset of loaded.assets) {
      if (!/\.meta$/i.test(asset.name)) {
        ensure(output.get(asset.name) === asset.bytes, `Unexpected binary modification: ${asset.name}`);
      }
    }
    const metaAssets = [...output].filter(([name]) => /\.meta$/i.test(name)).map(([name, bytes]) => ({ name, bytes }));
    reopened = {
      ...loaded.report,
      metaSettings: hasControls ? metaAssets.map(inspectMetaSettingsBuiltin) : [],
    };
  }
  for (const before of loaded.report.models) {
    const after = reopened.models.find(m => m.file === before.file)!;
    ensure(after.skeletonFingerprint === before.skeletonFingerprint && JSON.stringify(before.vertexBuffers) === JSON.stringify(after.vertexBuffers)
      && JSON.stringify(before.nativeLayout) === JSON.stringify(after.nativeLayout) && JSON.stringify(before.textureReferences) === JSON.stringify(after.textureReferences), 'Independent reopening found changed geometry, UVs, skeleton or material bindings.');
    for (const light of before.emergencyLights) {
      const changed = edited.find(e => e.binding.light.file === before.file && e.binding.native?.address === light.address), actual = after.emergencyLights.find(l => l.address === light.address);
      ensure(actual, 'Native light lost during reopening.');
      ensure(changed ? actual.color === changed.edit.color.toUpperCase() && actual.volumeColor === changed.edit.color.toUpperCase() : JSON.stringify(actual) === JSON.stringify(light), 'Independent native light color verification failed.');
    }
  }
  const inventory = [];
  const originalInventories = [...loaded.report.inventories, ...loaded.report.models.map(m => ({ file: m.file, textures: m.embeddedTextures }))];
  const reopenedInventories = [...reopened.inventories, ...reopened.models.map(m => ({ file: m.file, textures: m.embeddedTextures }))];
  for (const before of originalInventories) {
    const after = reopenedInventories.find(d => d.file === before.file)!;
    ensure(after.textures.length === before.textures.length, 'Dictionary inventory changed.');
    const textures = before.textures.map(t => {
      const actual = after.textures.find(a => a.name === t.name && a.address === t.address), changed = edited.some(e => e.binding.light.file === before.file && e.binding.texture?.address === t.address);
      ensure(actual && actual.metadata === t.metadata && (changed || actual.payloadHash === t.payloadHash), `Unrelated texture or metadata changed: ${t.name}`);
      if (changed) ensure(actual.payloadHash === expectedPayloads.get(before.file + ':' + t.address), `Independent texture tint verification failed: ${t.name}`);
      return { name: t.name, status: changed ? 'recolored' : 'preserved', originalPayloadHash: t.payloadHash, outputPayloadHash: actual.payloadHash };
    }); inventory.push({ file: before.file, textures });
  }
  const metaReopened = inspectEmergencyMeta(activeModel, [...output].filter(([name]) => /\.meta$/i.test(name)).map(([name, bytes]) => decodeMeta({ name, bytes })));
  for (const edit of metaEdits) ensure(metaReopened.lights.find(l => l.id === edit.id)?.color === edit.color.toUpperCase(), 'META color failed reopening.');
  if (hasControls) for (const light of metaReopened.lights.filter(light => controls.bpm !== undefined || controls.edits.some(edit => edit.id === light.id))) {
    const identity = light.id.split(':'), settingId = Number(identity[identity.length - 2]);
    const setting = reopened.metaSettings?.find(meta => meta.file === light.file)?.settings.find(setting => setting.id === settingId);
    const actual = setting?.lights[(light.sirenIndex || 1) - 1], expected = light.playback;
    const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b)) * 1e-6;
    ensure(actual && expected && setting && actual.color === light.color && actual.sequencer === expected.sequencer && actual.multiples === expected.multiples
      && actual.flash === expected.flash && near(actual.intensity, expected.intensity!) && setting.bpm === expected.bpm && near(setting.timeMultiplier, expected.timeMultiplier!), 'Independent META control verification failed.');
  }
  const readerName = reopened.reader || loaded.report.reader || 'Skytool Built-in RSC7 Inspector';
  const validation = { version: 1, changes, nativeRanges: rangeReport, dictionaries: inventory,
    assets: [...output].map(([name, bytes]) => ({ name, originalSha256: hash(loaded.assets.find(a => a.name === name)!.bytes), outputSha256: hash(bytes) })),
    checks: { fullResourceAllowlist: 'passed', independentNativeReader: readerName, metadataColorReplay: 'passed', metadataControls: hasControls ? `${readerName} independent reader passed` : 'not_changed', OpenIV_GUI: 'not_run', CodeWalker_GUI: 'not_run', FiveM_runtime: 'not_run' },
    controls, colorMode: matchShade ? 'match_shade_and_brightness' : 'preserve_source_shading',
    warnings: loaded.inspection.warnings, missingFiles: loaded.inspection.missingFiles };
  if (fivemResourceLayout) {
    const boneNames = [...new Set(loaded.report.models.flatMap(m => m.nativeLayout.flatMap(c => c.boneNames)))];
    const detectedSirenSlots = [
      ...new Set([
        ...loaded.inspection.lights.map(l => l.sirenIndex).filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 20),
        ...boneNames.map(b => /^siren(\d+)$/i.exec(b)).filter((m): m is RegExpExecArray => Boolean(m)).map(m => Number(m[1])).filter(n => n >= 1 && n <= 20),
      ]),
    ].sort((a, b) => a - b);
    ensureCompleteFiveMMetaFiles(output, {
      modelName: activeModel,
      boneNames,
      bounds: loaded.vehicleBoundsMeters,
      hasEmergencyLights: true,
      sirenSettingId: loaded.inspection.sirenSettingId,
      detectedSirenSlots,
    });
    if (changedFilesOnly) {
      const changedNames = new Set(selectEmergencyPatchAssets(validation.assets).includedAssets);
      const compact = new Map<string, Uint8Array>();
      for (const [name, bytes] of output) {
        if (/\.meta$/i.test(name) || changedNames.has(name)) {
          compact.set(name, bytes);
        }
      }
      const resourceName = vehicleAssetKey(activeModel).replace(/[^a-z0-9_-]/gi, '_') || 'vehicle';
      return {
        bytes: zipSync(Object.fromEntries(compact), { level: 1 }),
        filename: `${resourceName}_fivem_patch.zip`,
      };
    }
    const packaged = packageFiveMResourceEntries(activeModel, output);
    return {
      bytes: zipSync(packaged.entries, { level: 1 }),
      filename: `${packaged.resourceName}_fivem.zip`,
    };
  }
  const delivery = changedFilesOnly ? selectEmergencyPatchAssets(validation.assets) : { mode: 'complete_supplied_assets', includedAssets: loaded.assets.map(a => a.name), preservedAssets: [] };
  const archive = changedFilesOnly ? new Map([...output].filter(([name]) => delivery.includedAssets.includes(name))) : output;
  archive.set('emergency-lights-report.json', strToU8(JSON.stringify({ ...validation, delivery }, null, 2)));
  if (changedFilesOnly) archive.set('APPLY_LIGHT_UPDATE.txt', strToU8(EMERGENCY_PATCH_INSTRUCTIONS));
  return { bytes: zipSync(Object.fromEntries(archive), { level: 1 }), filename: 'emergency_lights_vehicle.zip' };
}

interface MetaOnlyContext {
  boneNames?: string[];
  bounds?: VehicleBoundsMeters | null;
  sirenSettingId?: number | null;
  detectedSirenSlots?: number[];
}

function exportLightsMetaOnly(
  metaAssets: Asset[],
  activeModel: string,
  edits: EmergencyColorEdit[],
  acknowledge: boolean,
  controls: EmergencyControls,
  fivemResourceLayout: boolean,
  context: MetaOnlyContext = {}
) {
  const metadata = metaAssets.map(decodeMeta);
  const inspected = inspectEmergencyMeta(activeModel, metadata);
  for (const edit of edits) {
    const light = inspected.lights.find(l => l.id === edit.id);
    ensure(light && light.kind === 'siren' && light.editable, light?.reason || 'META-only export supports siren META edits only.');
    ensure(!light.shared || acknowledge, 'Acknowledge all shared light users before editing.');
  }
  assertEmergencyControlBindings(controls, inspected.lights, acknowledge);
  const output = new Map(metaAssets.map(a => [a.name, a.bytes]));
  const hasControls = controls.edits.length > 0 || controls.bpm !== undefined;
  if (edits.length || hasControls) {
    const patched = patchEmergencyMeta(activeModel, metadata, edits, acknowledge, controls);
    for (const [name, text] of patched) output.set(name, strToU8(text));
    const reopenedDocs = [...output].filter(([name]) => /\.meta$/i.test(name)).map(([name, bytes]) => decodeMeta({ name, bytes }));
    const metaReopened = inspectEmergencyMeta(activeModel, reopenedDocs);
    for (const edit of edits) {
      ensure(metaReopened.lights.find(l => l.id === edit.id)?.color === edit.color.toUpperCase(), 'META color failed reopening.');
    }
    if (hasControls) {
      const metaSettings = [...output].filter(([name]) => /\.meta$/i.test(name)).map(([name, bytes]) => inspectMetaSettingsBuiltin({ name, bytes }));
      for (const light of metaReopened.lights.filter(light => controls.bpm !== undefined || controls.edits.some(edit => edit.id === light.id))) {
        const identity = light.id.split(':'), settingId = Number(identity[identity.length - 2]);
        const setting = metaSettings.find(meta => meta.file === light.file)?.settings.find(setting => setting.id === settingId);
        const actual = setting?.lights[(light.sirenIndex || 1) - 1], expected = light.playback;
        const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b)) * 1e-6;
        ensure(actual && expected && setting && actual.color === light.color && actual.sequencer === expected.sequencer && actual.multiples === expected.multiples
          && actual.flash === expected.flash && near(actual.intensity, expected.intensity!) && setting.bpm === expected.bpm && near(setting.timeMultiplier, expected.timeMultiplier!),
          'Independent META control verification failed.');
      }
    }
  }
  if (fivemResourceLayout) {
    const boneNames = Array.isArray(context.boneNames) ? context.boneNames.filter((n): n is string => typeof n === 'string' && n.length <= 128).slice(0, 512) : [];
    const detectedSirenSlots = [
      ...new Set([
        ...inspected.lights.map(l => l.sirenIndex).filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 20),
        ...(Array.isArray(context.detectedSirenSlots) ? context.detectedSirenSlots.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 20) : []),
      ]),
    ].sort((a, b) => a - b);
    ensureCompleteFiveMMetaFiles(output, {
      modelName: activeModel,
      boneNames,
      bounds: context.bounds ?? null,
      hasEmergencyLights: true,
      sirenSettingId: inspected.sirenSettingId ?? (typeof context.sirenSettingId === 'number' ? context.sirenSettingId : undefined),
      detectedSirenSlots,
    });
  }
  const resourceName = vehicleAssetKey(activeModel).replace(/[^a-z0-9_-]/gi, '_') || 'vehicle';
  return {
    bytes: zipSync(Object.fromEntries(output), { level: 1 }),
    filename: `${resourceName}_meta_patch.zip`,
  };
}

export async function emergencyLightsRequest(input: Uint8Array) {
  ensure(input.length <= 96 * 1024 * 1024, 'Emergency request compressed budget exceeded.');
  let total = 0, count = 0; const names = new Set<string>();
  const files = unzipSync(input, { filter: file => {
    total += file.originalSize; count++;
    ensure(isSafeAssetName(file.name) && !names.has(file.name.toLowerCase()) && total <= 320 * 1024 * 1024 && count <= 40, 'Invalid, duplicate or oversized emergency asset archive.');
    names.add(file.name.toLowerCase()); return true;
  } });
  ensure(files['manifest.json']?.length > 0 && files['manifest.json'].length <= 128 * 1024, 'Missing or oversized emergency manifest.');
  const request = JSON.parse(strFromU8(files['manifest.json']));
  if (request?.action === 'convert-els') {
    return convertElsToNonElsRequest(input);
  }
  const isMetaOnly = request.action === 'export' && request.metaOnly === true;
  ensure(request.version === 1 && ['inspect', 'export'].includes(request.action) && typeof request.activeModel === 'string' && Array.isArray(request.files)
    && (isMetaOnly ? request.files.length >= 0 : request.files.length > 0) && request.files.length < 40 && new Set(request.files.map((n: unknown) => typeof n === 'string' ? n.toLowerCase() : null)).size === request.files.length, 'Invalid emergency light request.');
  ensure(request.files.every((n: unknown) => typeof n === 'string' && isSafeAssetName(n) && /\.(yft|ytd|meta)$/i.test(n) && files[n]?.length), 'Supply original YFT/YTD/META assets.');
  ensure(request.matchShade === undefined || typeof request.matchShade === 'boolean', 'Invalid light shade matching mode.');
  ensure(request.changedFilesOnly === undefined || typeof request.changedFilesOnly === 'boolean', 'Invalid light update delivery mode.');
  ensure(request.fivemResourceLayout === undefined || typeof request.fivemResourceLayout === 'boolean', 'Invalid FiveM resource packaging mode.');
  ensure(request.metaOnly === undefined || typeof request.metaOnly === 'boolean', 'Invalid META-only export flag.');
  const controls = request.controls === undefined ? EMPTY_EMERGENCY_CONTROLS : request.controls;
  validateEmergencyControls(controls);
  if (request.action === 'export') validateLightEdits(request.edits);
  ensure(Object.keys(files).length === request.files.length + 1 && !request.files.some((n: string) => /^(job|inspection|manifest)\.json$/i.test(n)), 'Unexpected emergency archive entries.');
  const assets: Asset[] = request.files.map((name: string) => ({ name, bytes: files[name] }));
  if (isMetaOnly) {
    ensure(isSafeAssetName(request.activeModel) && /\.yft$/i.test(request.activeModel), 'Supply a valid active YFT model name.');
    ensure(assets.every(a => /\.meta$/i.test(a.name)) && assets.length <= 16, 'META-only export accepts META files only.');
    const capability = await emergencyLightsCapabilities(); ensure(capability.available, capability.reason!);
    if (controls.edits.length || controls.bpm !== undefined) ensure(capability.configurationAvailable, 'Update the native siren control reader: run START-WINDOWS.cmd again.');
    return exportLightsMetaOnly(
      assets,
      request.activeModel,
      request.edits,
      request.acknowledgeShared === true,
      controls,
      request.fivemResourceLayout === true,
      (request.metaContext && typeof request.metaContext === 'object') ? request.metaContext as MetaOnlyContext : {}
    );
  }
  const models = assets.filter(a => /\.yft$/i.test(a.name));
  ensure(models.length > 0 && models.length <= 2 && models.some(a => a.name === request.activeModel)
    && models.every(a => vehicleAssetKey(a.name) === vehicleAssetKey(request.activeModel)), 'Supply one unambiguous original YFT base/hi pair and its active model.');
  ensure(assets.filter(a => /\.meta$/i.test(a.name)).length <= 16 && assets.filter(a => /\.ytd$/i.test(a.name)).length <= 16, 'Too many original dictionaries or META files.');
  const capability = await emergencyLightsCapabilities(); ensure(capability.available, capability.reason!);
  if (controls.edits.length || controls.bpm !== undefined) ensure(capability.configurationAvailable, 'Update the native siren control reader: run START-WINDOWS.cmd again.');
  const work = await mkdtemp(path.join(tmpdir(), 'fivem-emergency-'));
  try {
    const loaded = await load(assets, request.activeModel, work);
    if (request.action === 'inspect') return { inspection: loaded.inspection };
    const hasLightDraft = request.edits.length > 0 || controls.edits.length > 0 || controls.bpm !== undefined;
    if (request.changedFilesOnly === true && request.fivemResourceLayout !== true) {
      ensure(hasLightDraft, 'Select at least one supported light color or configuration edit.');
    }
    if (hasLightDraft || request.assetFingerprint !== undefined) {
      ensure(request.assetFingerprint === loaded.inspection.assetFingerprint, 'Original assets changed; rescan the vehicle before exporting.');
    }
    ensure(models.some(a => !/_hi\.yft$/i.test(a.name)), 'Supply the original base YFT before exporting; a missing companion cannot be synthesized.');
    return await exportLights(loaded, request.activeModel, request.edits, request.acknowledgeShared === true, work, request.matchShade === true, request.changedFilesOnly === true, controls, request.fivemResourceLayout === true);
  } finally { await rm(work, { recursive: true, force: true }); }
}
