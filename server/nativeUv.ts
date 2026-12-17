import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { deflateSync } from 'fflate';
import { DataUtils } from 'three';
import { runNativeAssetTool } from './nativeAssetTool.ts';
import { computeRsc7SegmentSize, inflateRsc7Stream, parseRsc7BinaryArchive, rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { shaderTextureUvChannel } from '../src/utils/vehicleTextureMapping.ts';
import { isSafeAssetName, isSafeTextureName } from '../src/utils/readyToPaint.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { ADVANCED_UV_LIMITATIONS, validateNativeUvEdit, type NativeUvEdit, type AdvancedUvInspection } from '../src/utils/advancedUv.ts';

const ensure: (value: unknown, reason: string) => asserts value = (value, reason) => { if (!value) throw new Error(reason); };
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const ab = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
interface Attribute { channel: number; offset: number; type: number }
interface Assignment { index: number; shaderHash: number; textures: Array<{ samplerHash: number; texture: string; embeddedAddress?: number }> }
export interface NativeDescriptor {
  id: string; drawable: number; geometry: number; shaderMapping: number; slot: number; shaderIndex: number;
  bone: string; boneNames: string[]; vertexBuffer: number; dataAddresses: number[]; vertices: number; stride: number;
  channels: Attribute[]; indices: number; indexCount: number; assignments: Assignment[];
}
interface NativeModel {
  sha256: string; skeletonFingerprint: string; drawables: number; geometries: number; skeletons: number;
  nativeLayout: NativeDescriptor[];
  textureReferences: Array<{ shaderHash: number; samplerHash: number; texture: string; embedded: boolean }>;
  vertexBuffers: Array<{ address: number; count: number; stride: number; sha256: string; channels: Array<{ channel: number; sha256: string }> }>;
}
export interface NativeUvAsset { name: string; bytes: Uint8Array }
type GlassAxis = [number, number, number];
type GlassRegion = NativeUvEdit['region'];
export interface NativeGlassProjection {
  partId: string;
  textureName: string;
  region: GlassRegion;
  basis: {
    right: GlassAxis; up: GlassAxis;
    minRight: number; maxRight: number; minUp: number; maxUp: number;
  };
}
interface LoadedModel { asset: NativeUvAsset; resource: Uint8Array; systemSize: number; view: DataView; independent: NativeModel; shaderNames: Map<number, string> }
const samplers = new Map(['DiffuseSampler', 'DiffuseSampler2', 'DiffuseSampler3', 'TextureSampler', 'diffuseTex'].map(name => [rageJoaat(name), name]));

async function inspect(assets: NativeUvAsset[]): Promise<NativeModel[]> {
  ensure(assets.length > 0 && assets.length <= 4 && assets.every(asset => isSafeAssetName(asset.name) && /\.yft$/i.test(asset.name)), 'Supply original PC YFT models.');
  for (const asset of assets) {
    ensure(asset.bytes.length > 16, 'Native YFT header is incomplete.');
    const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
    const size = computeRsc7SegmentSize(header.getUint32(8, true)) + computeRsc7SegmentSize(header.getUint32(12, true));
    ensure(header.getUint32(0, true) === 0x37435352 && header.getUint32(4, true) === 162 && size > 0 && size <= 128 * 1024 * 1024,
      'Advanced UV writing supports bounded unencrypted PC RSC7 v162 YFT only.');
  }
  const work = await mkdtemp(path.join(tmpdir(), 'fivem-native-uv-'));
  try {
    const paths: string[] = [];
    for (const [index, asset] of assets.entries()) { const file = path.join(work, `model-${index}.yft`); await writeFile(file, asset.bytes); paths.push(file); }
    const job = path.join(work, 'job.json'), report = path.join(work, 'report.json');
    await writeFile(job, JSON.stringify({ models: paths, dictionaries: [] })); await runNativeAssetTool(job, report);
    const result = JSON.parse(await readFile(report, 'utf8'));
    ensure(result.models?.length === assets.length, 'Independent model inventory is incomplete.');
    result.models.forEach((model: NativeModel, index: number) => {
      ensure(model.sha256 === hash(assets[index].bytes) && model.nativeLayout?.length, 'Native UV inspector is unavailable. Re-run scripts/setup-asset-export.ps1.');
      ensure(new Set(model.nativeLayout.map(component => component.id)).size === model.nativeLayout.length, 'Ambiguous native component identities.');
    });
    return result.models;
  } finally { if (work.startsWith(path.join(tmpdir(), 'fivem-native-uv-'))) await rm(work, { recursive: true, force: true }); }
}

async function load(assets: NativeUvAsset[]): Promise<LoadedModel[]> {
  const independent = await inspect(assets), models: LoadedModel[] = [];
  for (const [index, asset] of assets.entries()) {
    const header = new DataView(asset.bytes.buffer, asset.bytes.byteOffset, asset.bytes.byteLength);
    ensure(asset.bytes.length > 16 && header.getUint32(0, true) === 0x37435352 && header.getUint32(4, true) === 162, 'Advanced UV writing supports unencrypted PC RSC7 v162 YFT only.');
    const systemSize = computeRsc7SegmentSize(header.getUint32(8, true));
    const inflated = await inflateRsc7Stream(asset.bytes, systemSize + computeRsc7SegmentSize(header.getUint32(12, true)));
    ensure(inflated, 'Original native resource could not be fully decompressed.');
    const resource = inflated.slice(); // Never mutate an uncompressed input buffer alias.
    const raw = await parseRsc7BinaryArchive(asset.name, ab(asset.bytes));
    const shaderNames = new Map<number, string>();
    raw.shaders.forEach(shader => { shaderNames.set(rageJoaat(shader.name), shader.name); shaderNames.set(rageJoaat(shader.name.replace(/\.sps$/, '')), shader.name); });
    models.push({ asset, resource, systemSize, view: new DataView(resource.buffer, resource.byteOffset, resource.byteLength), independent: independent[index], shaderNames });
  }
  return models;
}

function address(model: LoadedModel, pointer: number, size: number): number {
  ensure(Number.isSafeInteger(pointer) && pointer > 0 && pointer <= 0xffffffff, 'Unsupported native pointer.');
  const segment = pointer >>> 28, offset = (pointer & 0x0fffffff) + (segment === 6 ? model.systemSize : 0);
  ensure((segment === 5 || segment === 6) && Number.isSafeInteger(size) && size >= 0 && offset + size <= (segment === 5 ? model.systemSize : model.resource.length), 'Native buffer is outside its declared segment.');
  return offset;
}

function bindings(model: LoadedModel, component: NativeDescriptor, index = component.shaderIndex) {
  const assignment = component.assignments.find(item => item.index === index), shader = assignment && model.shaderNames.get(assignment.shaderHash);
  if (!assignment || !shader || !/^vehicle_paint[1-9](?:[_.]|$)/.test(shader)) return [];
  return assignment.textures.flatMap(texture => {
    const sampler = samplers.get(texture.samplerHash);
    if (!sampler || !texture.texture || texture.texture.toLowerCase() === 'none') return [];
    try { return [{ index, texture: texture.texture, channel: shaderTextureUvChannel(shader, sampler), shader, sampler }]; } catch { return []; }
  });
}

function supported(model: LoadedModel, component: NativeDescriptor): string[] {
  const issues: string[] = [];
  const source = component.assignments.find(item => item.index === component.shaderIndex);
  const shader = source && model.shaderNames.get(source.shaderHash);
  if (!shader || !/^vehicle_(?:paint[1-9]|mesh|generic|interior|carbon|shuts)(?:[_.]|$)/.test(shader)) issues.push('This shader is protected or unsupported for paint reassignment.');
  if (component.boneNames.some(name => /^(wheel_|tire|tyre|window|windscreen|glass|siren|headlight|taillight|brakelight|indicator|reversinglight|engine|exhaust)/i.test(name))) issues.push('This component contains protected wheel, glass, lighting or mechanical bindings.');
  if (!component.channels.some(attribute => attribute.channel === 0 && attribute.type === 6)) issues.push('Position declaration is not Float3.');
  if (component.vertices < 3 || component.indexCount < 3 || component.indexCount % 3) issues.push('Native triangle buffer is invalid.');
  if (model.independent.nativeLayout.some(other => other.id !== component.id && other.dataAddresses.some(a => component.dataAddresses.some(b => a < b + component.vertices * component.stride && b < a + other.vertices * other.stride)))) issues.push('Vertex buffer is shared by another native component; independent editing requires a geometry split.');
  return issues;
}

function compatibleAssignment(model: LoadedModel, component: NativeDescriptor, index: number, channel: number): boolean {
  if (!component.channels.some(attribute => attribute.channel === channel + 6 && [1, 5].includes(attribute.type))) return false;
  // Require the non-UV vertex semantics of an actual native mesh already using
  // this material. Do not assume any arbitrary shader can consume this buffer.
  return model.independent.nativeLayout.some(user => user.drawable === component.drawable && user.shaderIndex === index
    && user.channels.filter(attribute => attribute.channel < 6 || attribute.channel > 13)
      .every(attribute => component.channels.some(source => source.channel === attribute.channel)));
}

function uvAttribute(component: NativeDescriptor, channel: number): Attribute {
  const attribute = component.channels.find(item => item.channel === channel + 6);
  ensure(attribute && (attribute.type === 1 || attribute.type === 5), `Required UV${channel} does not exist as Half2/Float2; adding vertex attributes is unsupported.`);
  ensure(attribute.offset >= 0 && attribute.offset + (attribute.type === 1 ? 4 : 8) <= component.stride, 'UV declaration exceeds the vertex stride.');
  return attribute;
}

function uv(model: LoadedModel, component: NativeDescriptor, vertex: number, channel: number): [number, number] {
  const attribute = uvAttribute(component, channel), size = attribute.type === 1 ? 2 : 4;
  const at = address(model, component.dataAddresses[0], component.vertices * component.stride) + vertex * component.stride + attribute.offset;
  const read = (offset: number) => size === 2 ? DataUtils.fromHalfFloat(model.view.getUint16(offset, true)) : model.view.getFloat32(offset, true);
  return [read(at), 1 - read(at + size)];
}

function indices(model: LoadedModel, component: NativeDescriptor): number[] {
  const start = address(model, component.indices, component.indexCount * 2);
  return Array.from({ length: component.indexCount }, (_, index) => {
    const vertex = model.view.getUint16(start + index * 2, true); ensure(vertex < component.vertices, 'Native index exceeds its vertex buffer.'); return vertex;
  });
}

// SAT intersection against actual triangles, with boundary contact allowed.
export function triangleIntersectsRegion(points: Array<[number, number]>, region: NativeUvEdit['region']): boolean {
  if (points.some(point => point.some(value => !Number.isFinite(value)))) return true;
  if (Math.abs((points[1][0] - points[0][0]) * (points[2][1] - points[0][1]) - (points[2][0] - points[0][0]) * (points[1][1] - points[0][1])) < 1e-12) return false;
  const axes: Array<[number, number]> = [[1, 0], [0, 1]];
  for (let i = 0; i < 3; i++) { const a = points[i], b = points[(i + 1) % 3]; axes.push([a[1] - b[1], b[0] - a[0]]); }
  const corners = [[region.u, region.v], [region.u + region.width, region.v], [region.u, region.v + region.height], [region.u + region.width, region.v + region.height]];
  return axes.every(([x, y]) => {
    if (Math.abs(x) + Math.abs(y) < 1e-12) return true;
    const a = points.map(p => p[0] * x + p[1] * y), b = corners.map(p => p[0] * x + p[1] * y);
    return Math.min(...a) < Math.max(...b) - 1e-8 && Math.min(...b) < Math.max(...a) - 1e-8;
  });
}

function regionOccupied(model: LoadedModel, target: string, region: NativeUvEdit['region'], excludedId?: string, assignments = new Map<string, number>()): boolean {
  for (const component of model.independent.nativeLayout) {
    if (component.id === excludedId) continue;
    const binding = bindings(model, component, assignments.get(component.id) ?? component.shaderIndex).find(item => item.texture.toLowerCase() === target.toLowerCase());
    if (!binding || !component.channels.some(item => item.channel === binding.channel + 6)) continue;
    const list = indices(model, component);
    for (let i = 0; i < list.length; i += 3) if (triangleIntersectsRegion(list.slice(i, i + 3).map(vertex => uv(model, component, vertex, binding.channel)), region)) return true;
  }
  return false;
}

export async function inspectAdvancedUv(assets: NativeUvAsset[]): Promise<AdvancedUvInspection> {
  const models = await load(assets);
  const components = models.flatMap(model => model.independent.nativeLayout.map(component => {
    const unsupported = supported(model, component), current = bindings(model, component);
    const targets = component.assignments.flatMap(assignment => bindings(model, component, assignment.index))
      .filter(binding => compatibleAssignment(model, component, binding.index, binding.channel)).map(binding => binding.texture);
    if (!targets.length) unsupported.push('No existing compatible paint material/UV channel is available in this drawable.');
    const source = component.assignments.find(item => item.index === component.shaderIndex);
    const texture = current[0]?.texture || source?.textures.find(item => samplers.has(item.samplerHash))?.texture || null;
    return { id: component.id, model: model.asset.name, parts: component.boneNames.length ? component.boneNames : [component.bone], triangles: component.indexCount / 3, texture,
      targets: [...new Set(targets)], unsupported };
  }));
  // A suggestion is only an empty region in the actual authored atlas; no island moves.
  const suggestedRegions: AdvancedUvInspection['suggestedRegions'] = Object.create(null);
  const targets = [...new Set(models.flatMap(model => model.independent.nativeLayout.flatMap(component => bindings(model, component).map(binding => binding.texture))))];
  for (const target of targets) {
    suggestedRegions[target] = null;
    outer: for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const candidate = { u: x / 8 + .005, v: y / 8 + .005, width: .11, height: .11 };
      if (models.every(model => !regionOccupied(model, target, candidate))) { suggestedRegions[target] = candidate; break outer; }
    }
  }
  return { components, suggestedRegion: Object.values(suggestedRegions).find(Boolean) || null, suggestedRegions, limitations: ADVANCED_UV_LIMITATIONS };
}

export async function applyNativeUvEdits(assets: NativeUvAsset[], edits: NativeUvEdit[]) {
  ensure(Array.isArray(edits) && edits.length > 0 && edits.length <= 128, 'Supply 1–128 explicit native UV edits.'); edits.forEach(validateNativeUvEdit);
  ensure(edits.reduce((sum, edit) => sum + (edit.island?.triangles.length || 0), 0) <= 400000, 'Island selection exceeds the native face budget.');
  const models = await load(assets), modified: NativeUvAsset[] = [], reports: Array<Record<string, unknown>> = [];
  ensure(edits.every(edit => assets.some(asset => asset.name === edit.model)), 'An edit references a model that was not supplied.');
  for (const model of models) {
    const original = model.resource.slice(), ranges: Array<[number, number]> = [], assignments = new Map<string, number>();
    const uvDiagnostics: Array<{ componentId: string; collapsedUvTriangles: number; newlyCollapsedUvTriangles: number; negativeWindingTriangles: number; warnings: string[] }> = [];
    const selected = edits.filter(edit => edit.model === model.asset.name);
    for (const edit of selected) {
      const component = model.independent.nativeLayout.find(item => item.id === edit.componentId);
      ensure(component, 'Selected native component no longer exists.');
      const issues = supported(model, component); ensure(!issues.length, issues.join(' '));
      const candidates = component.assignments.flatMap(assignment => bindings(model, component, assignment.index))
        .filter(binding => binding.texture.toLowerCase() === edit.targetTexture.toLowerCase() && compatibleAssignment(model, component, binding.index, binding.channel));
      const currentIndex = assignments.get(component.id) ?? component.shaderIndex;
      const binding = candidates.find(item => item.index === currentIndex) || (!edit.island ? candidates[0] : undefined);
      ensure(binding, 'No compatible existing paint material maps this component to the selected texture.');
      const assignment = component.assignments.find(item => item.index === binding.index)!;
      const normalSamplers = ['BumpSampler', 'BumpSampler2', 'NormalSampler'].map(rageJoaat);
      ensure(!edit.island || (edit.island.matrix[0] > 0 && edit.island.matrix[3] > 0 && Math.abs(edit.island.matrix[1]) < 1e-10 && Math.abs(edit.island.matrix[2]) < 1e-10) || !assignment.textures.some(texture => normalSamplers.includes(texture.samplerHash) && texture.texture && texture.texture.toLowerCase() !== 'none'),
        'Rotating this normal-mapped UV island requires tangent regeneration, which is unsupported. Translation and positive uniform scaling remain available.');
      ensure(edit.projection === 'existing' || !assignment.textures.some(texture => normalSamplers.includes(texture.samplerHash) && texture.texture && texture.texture.toLowerCase() !== 'none'),
        'Projection into this normal-mapped material requires tangent regeneration, which is unsupported. Use existing UVs or another compatible material.');
      ensure(!edit.island || edit.projection === 'existing', 'Visual island edits preserve their existing material and UV channel.');
      const attribute = uvAttribute(component, binding.channel), allIndices = indices(model, component);
      const faces = edit.island ? new Set(edit.island.triangles) : null;
      ensure(!faces || [...faces].every(face => face * 3 + 2 < allIndices.length), 'An island face is outside the original native index buffer.');
      const list = faces ? [...faces].flatMap(face => allIndices.slice(face * 3, face * 3 + 3)) : allIndices;
      const vertices = [...new Set(list)];
      if (faces) {
        const used = new Set(vertices);
        for (let face = 0; face < allIndices.length / 3; face++) {
          ensure(faces.has(face) || !allIndices.slice(face * 3, face * 3 + 3).some(vertex => used.has(vertex)),
            'This island shares native vertices with another island. Independent editing requires a geometry seam split, which is unsupported. No model was changed.');
        }
      }
      const sourceUvs = new Map(vertices.map(vertex => [vertex, uv(model, component, vertex, binding.channel)]));
      if (!edit.island) ensure(!regionOccupied(model, edit.targetTexture, edit.region, component.id, assignments), 'The destination region overlaps an existing paint triangle. Choose an empty region; existing islands are never repacked.');
      const position = component.channels.find(item => item.channel === 0)!;
      const source = vertices.map(vertex => {
        if (edit.projection === 'existing') return uv(model, component, vertex, binding.channel);
        const base = address(model, component.dataAddresses[0], component.vertices * component.stride) + vertex * component.stride + position.offset;
        const axes = edit.projection === 'xy' ? [0, 1] : edit.projection === 'xz' ? [0, 2] : [1, 2];
        return axes.map(axis => model.view.getFloat32(base + axis * 4, true)) as [number, number];
      });
      ensure(source.every(point => point.every(Number.isFinite)), 'Source UV/position values are non-finite.');
      const min = [0, 1].map(axis => Math.min(...source.map(point => point[axis]))), max = [0, 1].map(axis => Math.max(...source.map(point => point[axis])));
      ensure(max[0] - min[0] > 1e-8 && max[1] - min[1] > 1e-8, 'The source mapping collapses on this projection. Choose another projection; missing area is never fabricated.');
      const normalized = new Map(vertices.map((vertex, index) => {
        const [u, v] = source[index], m = edit.island?.matrix;
        return [vertex, m ? [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]] :
          [edit.region.u + (u - min[0]) / (max[0] - min[0]) * edit.region.width, edit.region.v + (v - min[1]) / (max[1] - min[1]) * edit.region.height]];
      }));
      ensure([...normalized.values()].every(point => point.every(value => Number.isFinite(value) && value >= -1e-7 && value <= 1 + 1e-7)),
        'The edited island must fit inside the texture. Move or scale it back into the canvas.');
      for (const pointer of component.dataAddresses) for (const vertex of vertices) {
        const at = address(model, pointer, component.vertices * component.stride) + vertex * component.stride + attribute.offset;
        const [u, v] = normalized.get(vertex)!;
        if (attribute.type === 1) { model.view.setUint16(at, DataUtils.toHalfFloat(u), true); model.view.setUint16(at + 2, DataUtils.toHalfFloat(1 - v), true); ranges.push([at, at + 4]); }
        else { model.view.setFloat32(at, u, true); model.view.setFloat32(at + 4, 1 - v, true); ranges.push([at, at + 8]); }
      }
      if (!edit.island) {
        const at = address(model, component.shaderMapping, (component.slot + 1) * 2) + component.slot * 2;
        ensure(model.view.getUint16(at, true) === currentIndex, 'Native material mapping differs from its independent descriptor.');
        model.view.setUint16(at, binding.index, true); ranges.push([at, at + 2]); assignments.set(component.id, binding.index);
      }
      const outputUvs = new Map(vertices.map(vertex => [vertex, uv(model, component, vertex, binding.channel)]));
      const area = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      let collapsedUvTriangles = 0, newlyCollapsedUvTriangles = 0, negativeWindingTriangles = 0;
      for (let i = 0; i < list.length; i += 3) {
        const vertices = list.slice(i, i + 3), output = area(outputUvs.get(vertices[0])!, outputUvs.get(vertices[1])!, outputUvs.get(vertices[2])!);
        if (output < 0) negativeWindingTriangles++;
        if (output === 0) {
          collapsedUvTriangles++;
          if (area(sourceUvs.get(vertices[0])!, sourceUvs.get(vertices[1])!, sourceUvs.get(vertices[2])!) !== 0) newlyCollapsedUvTriangles++;
        }
      }
      ensure(collapsedUvTriangles < list.length / 3, 'This mapping has no usable UV triangle area. Choose another projection.');
      ensure(!edit.island || !newlyCollapsedUvTriangles, 'Native UV precision would collapse an edited face. Increase the island size.');
      const warnings = collapsedUvTriangles ? [`${component.boneNames.join(', ') || component.bone}: ${collapsedUvTriangles} triangles have collapsed UV area (${newlyCollapsedUvTriangles} newly collapsed). They cannot be painted independently; choose another projection or region if needed.`] : [];
      if (edit.island && regionOccupied(model, edit.targetTexture, edit.region, component.id, assignments)) warnings.push('The edited island overlaps other paint UVs. Shared pixels affect every overlapping surface.');
      uvDiagnostics.push({ componentId: component.id, collapsedUvTriangles, newlyCollapsedUvTriangles, negativeWindingTriangles, warnings });
    }
    const merged: Array<[number, number]> = [];
    for (const range of ranges.sort((a, b) => a[0] - b[0])) { const last = merged.at(-1); if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else merged.push([...range]); }
    let cursor = 0, changedBytes = 0;
    const untouchedBefore = createHash('sha256'), untouchedAfter = createHash('sha256');
    for (const [start, end] of [...merged, [original.length, original.length]]) {
      const before = original.subarray(cursor, start), after = model.resource.subarray(cursor, start);
      ensure(Buffer.from(before).equals(after), 'A write changed unrelated native resource data.'); untouchedBefore.update(before); untouchedAfter.update(after);
      for (let at = start; at < end; at++) if (original[at] !== model.resource[at]) changedBytes++;
      cursor = end;
    }
    const compressed = selected.length ? deflateSync(model.resource, { level: 6 }) : null;
    const bytes = compressed ? new Uint8Array(16 + compressed.length) : model.asset.bytes;
    if (compressed) { bytes.set(model.asset.bytes.subarray(0, 16)); bytes.set(compressed, 16); }
    modified.push({ name: model.asset.name, bytes });
    reports.push({ name: model.asset.name, sourceSha256: hash(model.asset.bytes), sha256: hash(bytes), modified: selected.length > 0,
      operations: selected, uvDiagnostics, changedBytes, approvedRanges: merged.length, unchangedResourceSha256: untouchedBefore.digest('hex'), outputUnchangedResourceSha256: untouchedAfter.digest('hex'),
      allOtherResourceBytesPreserved: true });
  }
  const reopened = await inspect(modified);
  for (const [index, model] of models.entries()) {
    const actual = reopened[index], before = model.independent;
    ensure(actual.skeletonFingerprint === before.skeletonFingerprint && actual.drawables === before.drawables && actual.geometries === before.geometries && actual.skeletons === before.skeletons,
      'Independent reopening changed the skeleton or native geometry inventory.');
    for (const edit of edits.filter(item => item.model === model.asset.name)) {
      const component = actual.nativeLayout.find(item => item.id === edit.componentId)!;
      const target = bindings(model, component).find(item => item.texture.toLowerCase() === edit.targetTexture.toLowerCase());
      ensure(target, 'Independent reader did not recover the edited material texture assignment.');
      for (const pointer of component.dataAddresses) {
        const attribute = uvAttribute(component, target.channel), decoded = new Float32Array(component.vertices * 2);
        for (let vertex = 0; vertex < component.vertices; vertex++) {
          const at = address(model, pointer, component.vertices * component.stride) + vertex * component.stride + attribute.offset;
          decoded[vertex * 2] = attribute.type === 1 ? DataUtils.fromHalfFloat(model.view.getUint16(at, true)) : model.view.getFloat32(at, true);
          decoded[vertex * 2 + 1] = 1 - (attribute.type === 1 ? DataUtils.fromHalfFloat(model.view.getUint16(at + 2, true)) : model.view.getFloat32(at + 4, true));
        }
        ensure(actual.vertexBuffers.find(buffer => buffer.address === pointer)?.channels.find(channel => channel.channel === target.channel)?.sha256 === hash(new Uint8Array(decoded.buffer)),
          'Independent reader UV coordinates disagree with the edited model.');
      }
    }
  }
  const paintTargets = (await Promise.all(modified.map(asset => parseUploadedVehicleBuffer(asset.name, ab(asset.bytes)))))
    .flatMap(model => model.uvLayoutAnalysis?.paintableTextureTargets || []);
  return { assets: modified, report: { writer: 'bounded RSC7 UV/material patch v1', models: reports, paintTargets, independentReader: 'CodeWalker.Core', independentReopen: 'passed',
    limitations: ADVANCED_UV_LIMITATIONS, externalVerification: { openIV: 'not_run', codeWalkerGui: 'not_run', fiveMRuntime: 'not_run' } } };
}

const glassShaders = new Set([rageJoaat('vehicle_vehglass.sps'), rageJoaat('vehicle_vehglass')]);
const diffuseSampler = rageJoaat('DiffuseSampler');
const normalSamplers = new Set(['BumpSampler', 'BumpSampler2', 'NormalSampler'].map(rageJoaat));
const insideAtlas = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

type GlassTriangle = [[number, number], [number, number], [number, number]];

function isExternalGlassDiffuse(ref: NativeModel['textureReferences'][number]): boolean {
  return glassShaders.has(ref.shaderHash) && ref.samplerHash === diffuseSampler && !ref.embedded;
}

function glassAssignment(component: NativeDescriptor, textureName: string) {
  const assignment = component.assignments.find(item => item.index === component.shaderIndex);
  if (!assignment || !glassShaders.has(assignment.shaderHash)) return undefined;
  const textures = assignment.textures.filter(item => item.samplerHash === diffuseSampler);
  return textures.length === 1 && textures[0].texture.toLowerCase() === textureName && !textures[0].embeddedAddress
    ? assignment : undefined;
}

/** Covers even collapsed source triangles, which still sample their UV point or line. */
function occupiesGlassRegion(triangle: GlassTriangle, region: GlassRegion): boolean {
  const [a, b, c] = triangle;
  const x = [a[0], b[0], c[0]], y = [a[1], b[1], c[1]];
  if (Math.max(...x) < region.u || Math.min(...x) > region.u + region.width ||
      Math.max(...y) < region.v || Math.min(...y) > region.v + region.height) return false;
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  return area < 1e-12 || triangleIntersectsRegion(triangle, region);
}

function glassTextureTriangles(models: LoadedModel[], textureName: string): GlassTriangle[] {
  const triangles: GlassTriangle[] = [];
  for (const model of models) {
    const refs = model.independent.textureReferences.filter(ref => ref.texture.toLowerCase() === textureName);
    ensure(refs.every(isExternalGlassDiffuse), `Glass target ${textureName} is embedded or is shared by a protected shader/sampler.`);
    for (const component of model.independent.nativeLayout) {
      if (!glassAssignment(component, textureName)) continue;
      const source = indices(model, component);
      const coordinates = new Map<number, [number, number]>();
      for (const vertex of new Set(source)) {
        const point = uv(model, component, vertex, 0);
        ensure(point.every(insideAtlas), `Glass texture ${textureName} has tiled or invalid authored UVs.`);
        coordinates.set(vertex, point);
      }
      for (let i = 0; i < source.length; i += 3) {
        ensure(i + 2 < source.length, 'Native glass index count must contain complete triangles.');
        triangles.push([coordinates.get(source[i])!, coordinates.get(source[i + 1])!, coordinates.get(source[i + 2])!]);
      }
    }
  }
  ensure(triangles.length > 0, `No independently verified external glass surface uses ${textureName}.`);
  return triangles;
}

function glassRegionClear(occupied: GlassTriangle[], region: GlassRegion): boolean {
  const gutter = 1 / 512;
  const guarded = { u: region.u - gutter, v: region.v - gutter, width: region.width + 2 * gutter, height: region.height + 2 * gutter };
  return !occupied.some(triangle => occupiesGlassRegion(triangle, guarded));
}

function regionCorners(region: GlassRegion): GlassTriangle[] {
  const a: [number, number] = [region.u, region.v];
  const b: [number, number] = [region.u + region.width, region.v];
  const c: [number, number] = [region.u + region.width, region.v + region.height];
  const d: [number, number] = [region.u, region.v + region.height];
  return [[a, b, c], [a, c, d]];
}

/** Reserve independent tiles in the unmodified atlas, including its untouched and degenerate UVs. */
export async function inspectNativeGlassAtlas(
  assets: NativeUvAsset[],
  requests: Array<{ textureName: string; count: number }>,
): Promise<Record<string, GlassRegion[]>> {
  ensure(requests.length > 0 && requests.length <= 8 && requests.every(request =>
    isSafeTextureName(request.textureName) && Number.isInteger(request.count) && request.count >= 1 && request.count <= 16),
  'Invalid glass atlas tile request.');
  const models = await load(assets);
  const result: Record<string, GlassRegion[]> = Object.create(null);
  for (const request of requests) {
    const textureName = request.textureName.toLowerCase();
    ensure(!result[textureName], 'A glass atlas target was requested more than once.');
    const original = glassTextureTriangles(models, textureName);
    let best: GlassRegion[] = [];
    for (const divisions of [2, 3, 4, 6, 8]) {
      const areas: GlassRegion[] = [];
      const step = 1 / divisions, inset = .008;
      for (let row = 0; row < divisions; row++) for (let column = 0; column < divisions; column++) {
        const region = { u: column * step + inset, v: row * step + inset, width: step - 2 * inset, height: step - 2 * inset };
        if (glassRegionClear(original, region)) areas.push(region);
      }
      if (areas.length > best.length) best = areas;
      if (best.length >= request.count) break;
    }
    result[textureName] = best.slice(0, request.count);
  }
  return result;
}

function glassProjectionUv(plan: NativeGlassProjection, xyz: ArrayLike<number>): [number, number] {
  const { basis, region } = plan;
  const u = (dot(xyz, basis.right) - basis.minRight) / (basis.maxRight - basis.minRight);
  const v = (dot(xyz, basis.up) - basis.minUp) / (basis.maxUp - basis.minUp);
  ensure([u, v].every(value => Number.isFinite(value) && value >= -1e-6 && value <= 1 + 1e-6),
    `The selected mesh exceeds the declared projection bounds for ${plan.partId}.`);
  return [region.u + Math.min(1, Math.max(0, u)) * region.width, region.v + Math.min(1, Math.max(0, v)) * region.height];
}

function validateGlassProjection(plan: NativeGlassProjection) {
  ensure(typeof plan.partId === 'string' && plan.partId.length > 0 && plan.partId.length <= 200 &&
    isSafeTextureName(plan.textureName), 'Invalid native glass placement.');
  const { basis, region } = plan;
  ensure(region && [region.u, region.v, region.u + region.width, region.v + region.height].every(insideAtlas) &&
    region.width >= .02 && region.height >= .02, 'Glass atlas tile must fit inside the texture and have positive size.');
  ensure(basis && [basis.right, basis.up].every(axis => Array.isArray(axis) && axis.length === 3 && axis.every(Number.isFinite) &&
    Math.abs(dot(axis, axis) - 1) < 1e-4) && Math.abs(dot(basis.right, basis.up)) < 1e-4 &&
    [basis.minRight, basis.maxRight, basis.minUp, basis.maxUp].every(Number.isFinite) &&
    basis.maxRight - basis.minRight > 1e-6 && basis.maxUp - basis.minUp > 1e-6, 'Invalid native glass projection axes.');
}

/** Move isolated glass faces into verified vacant atlas tiles while preserving the original shader and every other resource byte. */
export async function projectNativeGlass(
  asset: NativeUvAsset, plans: NativeGlassProjection[], resources: NativeUvAsset[] = [],
) {
  ensure(resources.every(item => item.name.toLowerCase() !== asset.name.toLowerCase() || hash(item.bytes) === hash(asset.bytes)),
    'Different YFT files were supplied under the same name.');
  const assets = [asset, ...resources.filter(item => item.name.toLowerCase() !== asset.name.toLowerCase())];
  ensure(new Set(assets.map(item => item.name.toLowerCase())).size === assets.length, 'Duplicate YFT names in the glass projection.');
  ensure(plans.length > 0 && plans.length <= 24 && new Set(plans.map(plan => plan.partId)).size === plans.length,
    'Supply 1–24 distinct verified glass panels.');
  plans.forEach(validateGlassProjection);
  const models = await load(assets), model = models[0];
  const parsed = await parseUploadedVehicleBuffer(asset.name, ab(asset.bytes));
  const occupiedByTexture = new Map<string, GlassTriangle[]>();
  const modifiedVertices = new Map<string, Set<number>>();
  const ranges: Array<[number, number]> = [];
  const original = model.resource.slice();
  const panels = [];
  for (const plan of plans) {
    const textureName = plan.textureName.toLowerCase();
    const occupied = occupiedByTexture.get(textureName) ?? glassTextureTriangles(models, textureName);
    ensure(glassRegionClear(occupied, plan.region), `Glass atlas tile overlaps an authored or reserved UV on ${plan.textureName}.`);
    occupied.push(...regionCorners(plan.region));
    occupiedByTexture.set(textureName, occupied);
    const exact = parsed.parts.filter(part => part.id === plan.partId);
    const part = exact[0];
    ensure(exact.length === 1 && part.shader === 'vehicle_vehglass.sps' && part.hasAuthoredUvs &&
      part.textureUvChannel === 0 && part.diffuseTextureName?.toLowerCase() === textureName &&
      part.nativeUvSources?.length, `No supported native glass part matches ${plan.partId}.`);
    let vertexCount = 0;
    for (const source of part.nativeUvSources) {
      const component = model.independent.nativeLayout.find(item => item.id === source.componentId);
      ensure(component && component.dataAddresses.length > 0, 'The glass component is missing from the independent native inventory.');
      const assignment = glassAssignment(component, textureName);
      ensure(assignment && !assignment.textures.some(item => normalSamplers.has(item.samplerHash) && item.texture && item.texture.toLowerCase() !== 'none'),
        'The glass shader has an incompatible texture assignment or normal map.');
      const length = component.vertices * component.stride;
      ensure(!model.independent.nativeLayout.some(other => other.id !== component.id && other.dataAddresses.some(a =>
        component.dataAddresses.some(b => a < b + length && b < a + other.vertices * other.stride))),
      'Glass vertex buffer is shared with another native component.');
      const attribute = uvAttribute(component, 0);
      const size = attribute.type === 1 ? 2 : 4;
      const nativeIndices = indices(model, component);
      const faces = new Set(source.triangleIndices);
      ensure(faces.size > 0 && faces.size === source.triangleIndices.length && source.vertexIndices.length === faces.size * 3 &&
        source.vertexOffset * 3 + source.vertexIndices.length * 3 <= part.positions.length,
      'Glass mesh has incomplete native face or vertex provenance.');
      const vertices = new Map<number, [number, number]>();
      const alreadyEdited = modifiedVertices.get(component.id) ?? new Set<number>();
      for (const [i, face] of source.triangleIndices.entries()) {
        const fromMesh = Array.from(source.vertexIndices.subarray(i * 3, i * 3 + 3));
        const fromNative = nativeIndices.slice(face * 3, face * 3 + 3).sort((a, b) => a - b);
        ensure(fromNative.length === 3 && [...fromMesh].sort((a, b) => a - b).every((vertex, corner) => vertex === fromNative[corner]),
          'Imported glass face disagrees with the original native index buffer.');
        for (const [corner, vertex] of fromMesh.entries()) {
          ensure(!alreadyEdited.has(vertex), 'Separate glass placements share native vertices.');
          const offset = (source.vertexOffset + i * 3 + corner) * 3;
          const point = glassProjectionUv(plan, part.positions.subarray(offset, offset + 3));
          const old = vertices.get(vertex);
          ensure(!old || Math.abs(old[0] - point[0]) + Math.abs(old[1] - point[1]) < 1e-6,
            'One native glass vertex has incompatible projected positions.');
          vertices.set(vertex, point);
        }
      }
      for (let i = 0; i < nativeIndices.length; i += 3) {
        ensure(faces.has(i / 3) || !nativeIndices.slice(i, i + 3).some(vertex => vertices.has(vertex)),
          'The glass panel shares native vertices with unselected faces.');
      }
      const starts = component.dataAddresses.map(pointer => address(model, pointer, length)).sort((a, b) => a - b);
      ensure(starts.every((start, index) => !index || start >= starts[index - 1] + length),
        'Glass is backed by overlapping copies of a native vertex buffer.');
      for (const [vertex, [u, v]] of vertices) for (const start of starts) {
        const at = start + vertex * component.stride + attribute.offset;
        if (size === 2) {
          model.view.setUint16(at, DataUtils.toHalfFloat(u), true);
          model.view.setUint16(at + size, DataUtils.toHalfFloat(1 - v), true);
        } else {
          model.view.setFloat32(at, u, true);
          model.view.setFloat32(at + size, 1 - v, true);
        }
        ranges.push([at, at + size * 2]);
      }
      ensure(source.triangleIndices.some(face => {
        const [a, b, c] = nativeIndices.slice(face * 3, face * 3 + 3).map(vertex => uv(model, component, vertex, 0));
        return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) > 1e-12;
      }), 'The projected glass panel has no usable triangle area.');
      for (const vertex of vertices.keys()) alreadyEdited.add(vertex);
      modifiedVertices.set(component.id, alreadyEdited);
      vertexCount += vertices.size;
    }
    panels.push({ partId: part.id, textureName: plan.textureName, uvChannel: 0, vertices: vertexCount, region: plan.region });
  }

  const sorted = ranges.sort((a, b) => a[0] - b[0]);
  let cursor = 0, changedBytes = 0;
  for (const [start, end] of [...sorted, [original.length, original.length]]) {
    ensure(start >= cursor && Buffer.from(original.subarray(cursor, start)).equals(model.resource.subarray(cursor, start)),
      'Native glass write touched an unapproved or duplicate resource range.');
    for (let i = start; i < end; i++) if (original[i] !== model.resource[i]) changedBytes++;
    cursor = end;
  }
  const payload = deflateSync(model.resource, { level: 6 });
  const bytes = new Uint8Array(16 + payload.length);
  bytes.set(asset.bytes.subarray(0, 16));
  bytes.set(payload, 16);
  const result = { name: asset.name, bytes };
  const [verified] = await inspect([result]);
  const before = model.independent;
  ensure(verified.skeletonFingerprint === before.skeletonFingerprint && verified.drawables === before.drawables &&
    verified.geometries === before.geometries && verified.skeletons === before.skeletons &&
    JSON.stringify(verified.nativeLayout) === JSON.stringify(before.nativeLayout) &&
    JSON.stringify(verified.textureReferences) === JSON.stringify(before.textureReferences),
  'Independent glass reopening changed native geometry, skeleton or material references.');
  const modifiedBuffers = new Map<number, NativeDescriptor>();
  for (const id of modifiedVertices.keys()) {
    const descriptor = before.nativeLayout.find(component => component.id === id)!;
    for (const pointer of descriptor.dataAddresses) modifiedBuffers.set(pointer, descriptor);
  }
  ensure(verified.vertexBuffers.length === before.vertexBuffers.length, 'Independent glass reopening changed the vertex buffer inventory.');
  for (const originalBuffer of before.vertexBuffers) {
    const current = verified.vertexBuffers.find(buffer => buffer.address === originalBuffer.address);
    ensure(current, 'An original vertex buffer is missing after the glass write.');
    const descriptor = modifiedBuffers.get(current.address);
    if (!descriptor) {
      ensure(current.sha256 === originalBuffer.sha256, 'An unrelated vertex buffer changed during glass projection.');
      continue;
    }
    const attribute = uvAttribute(descriptor, 0), size = attribute.type === 1 ? 2 : 4;
    const start = address(model, current.address, descriptor.vertices * descriptor.stride);
    const values = new Float32Array(descriptor.vertices * 2);
    const read = (offset: number) => size === 2 ? DataUtils.fromHalfFloat(model.view.getUint16(offset, true)) : model.view.getFloat32(offset, true);
    for (let vertex = 0; vertex < descriptor.vertices; vertex++) {
      const offset = start + vertex * descriptor.stride + attribute.offset;
      values[vertex * 2] = read(offset);
      values[vertex * 2 + 1] = 1 - read(offset + size);
    }
    ensure(current.channels.find(channel => channel.channel === 0)?.sha256 === hash(new Uint8Array(values.buffer)) &&
      JSON.stringify(current.channels.filter(channel => channel.channel !== 0)) ===
        JSON.stringify(originalBuffer.channels.filter(channel => channel.channel !== 0)),
    'Independent UV decoding disagrees with the executed glass projection.');
  }
  return { asset: result, report: {
    model: asset.name, sourceSha256: before.sha256, outputSha256: verified.sha256, panels, changedBytes,
    allOtherResourceBytesPreserved: true, independentReopen: 'CodeWalker.Core passed',
  } };
}
