import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { nativeAssetTool as tool, runNativeAssetTool as runCodeWalker } from './nativeAssetTool.ts';
import { applyNativeUvEdits } from './nativeUv.ts';
import { markNativeModelExports } from './modelExportMark.ts';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { DataUtils } from 'three';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { computeRsc7SegmentSize, inflateRsc7Stream, parseRsc7BinaryArchive, rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { assertOriginalDictionaryPolicy, fingerprintVehicleGeometry, isSafeAssetName, isSafeTextureName, MODE_B_LIMITATION, resolvePaintDictionary, vehicleAssetKey, type ReadyToPaintRequest } from '../src/utils/readyToPaint.ts';
import { renderVehicleUvTemplateToCanvas, normalizeTextureTarget } from '../src/utils/uvTemplateRenderer.ts';
import { auditUvTemplateGeometry } from '../src/utils/uvGeometryAudit.ts';
import type { TopologicalUvIsland } from '../src/utils/uvTopology.ts';
import { getSharedSurfaceTargets, isSurfaceColor, withSharedSurfaceTemplates } from '../src/utils/surfaceTextures.ts';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const asBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
function ensure(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }

export async function assetExportCapabilities() {
  const installed = await access(tool).then(() => true, () => false);
  const protocol = await readFile(path.join(path.dirname(tool), 'protocol-version.txt'), 'utf8').catch(() => '');
  const markProtocol = await readFile(path.join(path.dirname(tool), 'export-mark-version.txt'), 'utf8').catch(() => '');
  const available = installed && protocol.trim() === '2' && markProtocol.trim() === '1';
  const nativeUv = installed && protocol.trim() === '2' && (await readFile(path.join(path.dirname(tool), 'native-uv-layout-version.txt'), 'utf8').catch(() => '')).trim() === '1';
  return { modeA: available, modeB: false, independentReader: available ? 'CodeWalker.Core' : null,
    advancedUv: nativeUv,
    reason: available ? null : 'Install or update the native asset adapter using scripts/setup-asset-export.ps1.', modeBReason: MODE_B_LIMITATION };
}

/** Lossless BGRA8 with valid native mip levels, also for non-square source textures. */
export function buildBgraMipChain(rgba: Uint8ClampedArray, width: number, height: number) {
  ensure(rgba.length === width * height * 4 && [width, height].every((v) => Number.isInteger(v) && v >= 4 && v <= 4096 && v % 4 === 0), 'Export texture dimensions must be multiples of 4 from 4 to 4096; original non-power-of-two dimensions are preserved.');
  const levels: Uint8Array[] = [];
  let pixels = rgba, w = width, h = height;
  while (true) {
    const bgra = new Uint8Array(pixels.length);
    for (let i = 0; i < pixels.length; i += 4) { bgra[i] = pixels[i + 2]; bgra[i + 1] = pixels[i + 1]; bgra[i + 2] = pixels[i]; bgra[i + 3] = pixels[i + 3]; }
    levels.push(bgra);
    if (Math.min(w, h) === 1 || w % 2 !== 0 || h % 2 !== 0) break;
    const next = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h / 2; y++) for (let x = 0; x < w / 2; x++) {
      const offsets = [(y * 2 * w + x * 2) * 4, (y * 2 * w + x * 2 + 1) * 4, ((y * 2 + 1) * w + x * 2) * 4, ((y * 2 + 1) * w + x * 2 + 1) * 4];
      const alpha = offsets.reduce((sum, offset) => sum + pixels[offset + 3], 0);
      for (let c = 0; c < 3; c++) next[(y * (w / 2) + x) * 4 + c] = alpha ? offsets.reduce((sum, offset) => sum + pixels[offset + c] * pixels[offset + 3], 0) / alpha : 0;
      next[(y * (w / 2) + x) * 4 + 3] = alpha / 4;
    }
    pixels = next; w /= 2; h /= 2;
  }
  const bytes = new Uint8Array(levels.reduce((sum, level) => sum + level.length, 0));
  let offset = 0; for (const level of levels) { bytes.set(level, offset); offset += level.length; }
  return { bytes, levels: levels.length, topMipSha256: hash(levels[0]) };
}

interface IndependentModel {
  file: string; sha256: string; skeletonFingerprint: string; drawables: number; geometries: number; skeletons: number;
  textureReferences: Array<{ texture: string; shaderHash: number; samplerHash: number; embedded: boolean }>;
  vertexBuffers: Array<{ address: number; count: number; stride: number; sha256: string; channels: Array<{ channel: number; sha256: string }> }>;
}

/** Compare UVs decoded by CodeWalker with a direct declared-buffer read, independently of our island renderer. */
async function verifyIndependentUvs(buffer: Uint8Array, raw: Awaited<ReturnType<typeof parseRsc7BinaryArchive>>, model: IndependentModel) {
  const header = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength), systemSize = computeRsc7SegmentSize(header.getUint32(8, true));
  const resource = await inflateRsc7Stream(buffer, systemSize + computeRsc7SegmentSize(header.getUint32(12, true)));
  ensure(resource, 'The preserved YFT did not decompress completely.');
  const view = new DataView(resource.buffer, resource.byteOffset, resource.byteLength);
  const pointer = (at: number) => {
    const value = view.getUint32(at, true), segment = value >>> 28;
    ensure(view.getUint32(at + 4, true) === 0 && (segment === 5 || segment === 6), 'Invalid source pointer.');
    return { address: value, offset: (value & 0x0fffffff) + (segment === 6 ? systemSize : 0) };
  };
  let channelsVerified = 0;
  const checked = new Set<number>();
  for (const geometry of raw.geometryAudit?.geometries || []) {
    if (!geometry.retainedTriangles) continue;
    const vb = pointer(geometry.geometryOffset + 0x18).offset;
    const data = pointer(vb + (view.getBigUint64(vb + 0x10, true) ? 0x10 : 0x20));
    if (checked.has(data.address)) continue;
    checked.add(data.address);
    const independent = model.vertexBuffers.find((entry) => entry.address === data.address);
    ensure(independent, 'A retained vertex buffer was not found by CodeWalker.');
    ensure(hash(resource.subarray(data.offset, data.offset + independent.count * independent.stride)) === independent.sha256, 'CodeWalker vertex bytes disagree with the source.');
    const declaration = pointer(vb + 0x30).offset, flags = view.getUint32(declaration, true), types = view.getBigUint64(declaration + 8, true);
    let offset = 0;
    for (let channel = 0; channel < 16; channel++) {
      if (!(flags & (1 << channel))) continue;
      const type = Number((types >> BigInt(channel * 4)) & 15n), size = [0, 4, 4, 8, 0, 8, 12, 16, 4, 4, 4][type];
      ensure(size, 'Unsupported declared vertex component.');
      if (channel === 6 || channel === 7) {
        ensure(type === 1 || type === 5, 'Unsupported declared UV format.');
        const uv = new Float32Array(independent.count * 2);
        for (let vertex = 0; vertex < independent.count; vertex++) {
          const at = data.offset + vertex * independent.stride + offset;
          uv[vertex * 2] = type === 1 ? DataUtils.fromHalfFloat(view.getUint16(at, true)) : view.getFloat32(at, true);
          uv[vertex * 2 + 1] = 1 - (type === 1 ? DataUtils.fromHalfFloat(view.getUint16(at + 2, true)) : view.getFloat32(at + 4, true));
        }
        ensure(independent.channels.find((entry) => entry.channel === channel - 6)?.sha256 === hash(new Uint8Array(uv.buffer)), 'The independent reader UV coordinates disagree with the template source.');
        channelsVerified++;
      }
      offset += size;
    }
  }
  return { vertexBuffers: checked.size, uvChannels: channelsVerified, status: 'passed' };
}

export async function exportReadyToPaint(input: Uint8Array): Promise<{ filename: string; bytes: Uint8Array }> {
  let totalSize = 0, count = 0;
  const files = unzipSync(input, { filter: (file) => {
    totalSize += file.originalSize; count++;
    ensure(isSafeAssetName(file.name) && totalSize <= 192 * 1024 * 1024 && count <= 64, 'Invalid or oversized export request.');
    return true;
  } });
  ensure(files['manifest.json']?.length <= 4 * 1024 * 1024, 'Missing or oversized export manifest.');
  const request = JSON.parse(strFromU8(files['manifest.json'])) as ReadyToPaintRequest;
  ensure(request.version === 1 && ['preserve', 'advanced_uv'].includes(request.mode), MODE_B_LIMITATION);
  ensure(Array.isArray(request.models) && request.models.length >= 1 && request.models.length <= 2 && request.models.includes(request.activeModel), 'Import the original vehicle model first.');
  const key = vehicleAssetKey(request.activeModel);
  ensure(request.models.some((name) => name.toLowerCase() === `${key}.yft`), 'Import the matching base .yft as well as the _hi.yft before exporting a complete vehicle.');
  ensure(request.models.every((name) => name.toLowerCase() === `${key}.yft` || name.toLowerCase() === `${key}_hi.yft`), 'The YFT pair belongs to different vehicles.');
  ensure(Array.isArray(request.dictionaries) && request.dictionaries.length <= 12 && request.dictionaries.every((name) => isSafeAssetName(name) && /\.ytd$/i.test(name)), 'Invalid dictionary list.');
  assertOriginalDictionaryPolicy(request.dictionaries, request.allowNewDictionary);
  ensure((await assetExportCapabilities()).modeA, 'Install or update the native asset exporter using scripts/setup-asset-export.ps1.');
  ensure(Array.isArray(request.textures) && request.textures.length >= 1 && request.textures.length <= 16 && new Set(request.textures.map((t) => normalizeTextureTarget(t.name))).size === request.textures.length, 'Select distinct paintable texture targets.');
  ensure(['white', 'transparent'].includes(request.templateBackground) && ['original', 2048, 4096].includes(request.templateResolution), 'Invalid template settings.');
  for (const name of [...request.models, ...request.dictionaries]) ensure(isSafeAssetName(name) && files[name]?.length, `Missing original asset: ${name}`);
  let nativeUvReport: Awaited<ReturnType<typeof applyNativeUvEdits>>['report'] | null = null;
  if (request.mode === 'advanced_uv') {
    ensure((await assetExportCapabilities()).advancedUv, 'Update the native UV inspector using scripts/setup-asset-export.ps1.');
    const edited = await applyNativeUvEdits(request.models.map(name => ({ name, bytes: files[name] })), request.nativeUvEdits || []);
    edited.assets.forEach(asset => { files[asset.name] = new Uint8Array(asset.bytes); }); nativeUvReport = edited.report;
  } else ensure(!request.nativeUvEdits?.length, 'Native UV edits require the explicit advanced_uv export mode.');
  const source = files[request.activeModel], model = await parseUploadedVehicleBuffer(request.activeModel, asBuffer(source));
  ensure(model.extractionMode === 'RSC7_EXACT_GEOMETRY', 'Studio demos and reconstructed meshes cannot be exported as native vehicles.');
  ensure(await fingerprintVehicleGeometry(model.parts) === request.geometryFingerprint, `${MODE_B_LIMITATION} The current mesh or UV data differs from the original YFT.`);
  const raw = await parseRsc7BinaryArchive(request.activeModel, asBuffer(source));
  const surfaceColors = request.surfaceColors || {};
  ensure(typeof surfaceColors === 'object' && !Array.isArray(surfaceColors) && Object.keys(surfaceColors).length <= 16, 'Invalid shared surface color edits.');
  Object.setPrototypeOf(surfaceColors, null);
  const colorTargets = getSharedSurfaceTargets(model.parts);
  for (const [name, color] of Object.entries(surfaceColors)) ensure(isSurfaceColor(color) && colorTargets.some((target) => target.targetId === normalizeTextureTarget(name)) && request.textures.some((texture) => texture.name === name), 'Only explicitly selected shared diffuse textures can be recolored.');
  const activeView = withSharedSurfaceTemplates(model.parts, model.uvLayoutAnalysis!, Object.keys(surfaceColors));
  const analysis = activeView.analysis;
  const sourceModels = [{ name: request.activeModel, model, raw }];
  for (const name of request.models.filter((name) => name !== request.activeModel)) {
    const companion = await parseUploadedVehicleBuffer(name, asBuffer(files[name]));
    ensure(companion.extractionMode === 'RSC7_EXACT_GEOMETRY', 'The companion YFT cannot be validated as native geometry.');
    sourceModels.push({ name, model: companion, raw: await parseRsc7BinaryArchive(name, asBuffer(files[name])) });
  }
  const templateAnalysis = { ...analysis, boneIslands: sourceModels.flatMap(({ name, model }) => withSharedSurfaceTemplates(model.parts, model.uvLayoutAnalysis!, Object.keys(surfaceColors)).analysis.boneIslands.map((island) => ({ ...island, id: `${name}:${island.id}`, partId: `${name}:${island.partId}` }))) };
  const targets = nativeUvReport ? sourceModels.flatMap(({ model }) => model.uvLayoutAnalysis?.paintableTextureTargets || []) : analysis.paintableTextureTargets || [];
  for (const texture of request.textures) ensure(isSafeTextureName(texture.name) && isSafeAssetName(texture.png) && files[texture.png]?.length && targets.some((target) => normalizeTextureTarget(target.textureName) === normalizeTextureTarget(texture.name)), `Texture ${texture.name} is not an authored paint or selected shared-color target.`);
  const dictionaries = await Promise.all(request.dictionaries.map(async (name) => ({ name, parsed: await parseRsc7BinaryArchive(name, asBuffer(files[name])) })));
  for (const dictionary of dictionaries) ensure(dictionary.parsed.isRsc7 && dictionary.parsed.version === 13 && dictionary.parsed.decompressedByteLength > 0, `Unsupported source YTD: ${dictionary.name}`);
  const work = await mkdtemp(path.join(tmpdir(), 'fivem-paint-export-'));
  try {
    const output: Record<string, Uint8Array> = {}, jobs: Array<{ input: string | null; output: string; updates: unknown[]; name: string }> = [];
    const modelPaths = [];
    for (const [index, name] of request.models.entries()) {
      const file = path.join(work, `model-${index}.yft`); await writeFile(file, files[name]); modelPaths.push(file); output[name] = files[name];
    }
    for (const [index, dictionary] of dictionaries.entries()) {
      const input = path.join(work, `dictionary-${index}.ytd`); await writeFile(input, files[dictionary.name]);
      jobs.push({ input, output: path.join(work, `output-${index}.ytd`), updates: [], name: dictionary.name });
    }
    const textureReports: Array<Record<string, unknown>> = [];
    for (const [index, texture] of request.textures.entries()) {
      const dictionaryName = resolvePaintDictionary(texture.name, dictionaries.map((dictionary) => ({ name: dictionary.name, textures: dictionary.parsed.textures.map((entry) => entry.name) })), key);
      let job = jobs.find((job) => job.name === dictionaryName);
      if (!job) { job = { input: null, output: path.join(work, 'new.ytd'), updates: [], name: dictionaryName }; jobs.push(job); }
      const png = files[texture.png];
      // Bound dimensions are inspected before invoking the native image decoder.
      ensure(png.length > 24 && png[0] === 137 && png[1] === 80 && png[2] === 78 && png[3] === 71, 'Expected a PNG paint texture.');
      const pngView = new DataView(png.buffer, png.byteOffset, png.byteLength), width = pngView.getUint32(16), height = pngView.getUint32(20);
      ensure([width, height].every((v) => v >= 4 && v <= 4096 && v % 4 === 0), 'Paint texture dimensions must be multiples of 4 from 4 to 4096.');
      const canvas = createCanvas(width, height); canvas.getContext('2d').drawImage(await loadImage(Buffer.from(png)), 0, 0);
      if (surfaceColors[texture.name]) {
        const expected = surfaceColors[texture.name].slice(1).match(/../g)!.map((hex) => parseInt(hex, 16));
        const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
        ensure(pixels.every((value, i) => value === (i % 4 === 3 ? 255 : expected[i % 4])), 'A shared color update must be a solid opaque texture, without livery layers or UV edits.');
      }
      const mip = buildBgraMipChain(canvas.getContext('2d').getImageData(0, 0, width, height).data, width, height);
      const pixelsFile = path.join(work, `paint-${index}.bgra`); await writeFile(pixelsFile, mip.bytes);
      job.updates.push({ name: texture.name, file: pixelsFile, width, height, levels: mip.levels });
      output[`${texture.name}_livery.png`] = png;
      const templateWidth = request.templateResolution === 'original' ? width : request.templateResolution;
      const templateHeight = request.templateResolution === 'original' ? height : request.templateResolution;
      const template = createCanvas(templateWidth, templateHeight);
      renderVehicleUvTemplateToCanvas(template as unknown as HTMLCanvasElement, null, templateAnalysis, { targetTextureName: texture.name, templateStyle: request.templateBackground, uvDisplayMode: 'clean_template', showPanelLabels: false, showBeltlineGuides: false });
      output[`${texture.name}_template.png`] = template.toBuffer('image/png');
      const audit = auditUvTemplateGeometry(activeView.parts, analysis.boneIslands as TopologicalUvIsland[], texture.name);
      ensure(audit.validUvTriangles === audit.includedTriangles && (nativeUvReport || audit.includedTriangles > 0), 'Template geometry does not cover the valid source UV triangles.');
      ensure(surfaceColors[texture.name] || templateAnalysis.boneIslands?.some((island) => normalizeTextureTarget(island.textureTarget || '') === normalizeTextureTarget(texture.name) && island.boundaryEdges.length > 0), `Texture ${texture.name} has no usable authored UV area. Creating UVs requires Mode B.`);
      const modelAudits = sourceModels.map(({ name, model }) => { const view = withSharedSurfaceTemplates(model.parts, model.uvLayoutAnalysis!, Object.keys(surfaceColors)); return { name, audit: auditUvTemplateGeometry(view.parts, view.analysis.boneIslands as TopologicalUvIsland[], texture.name) }; });
      ensure(modelAudits.every(({ audit }) => audit.validUvTriangles === audit.includedTriangles), 'The companion UV template lost valid source triangles.');
      ensure(modelAudits.some(({ audit }) => audit.includedTriangles > 0), 'No supplied model maps to this template.');
      textureReports.push({ name: texture.name, dictionary: dictionaryName, width, height, levels: mip.levels, topMipSha256: mip.topMipSha256, templateWidth, templateHeight,
        usage: surfaceColors[texture.name] ? 'shared_material_color' : 'livery', color: surfaceColors[texture.name] || null,
        affectedParts: surfaceColors[texture.name] ? colorTargets.find((target) => target.targetId === normalizeTextureTarget(texture.name))!.partIds : undefined,
        templateSha256: hash(output[`${texture.name}_template.png`]), sourceTriangles: modelAudits.reduce((sum, item) => sum + item.audit.sourceTriangles, 0), includedTriangles: modelAudits.reduce((sum, item) => sum + item.audit.includedTriangles, 0),
        excludedTriangles: modelAudits.reduce((sum, item) => sum + item.audit.excludedTriangles, 0),
        templateModels: modelAudits.map(({ name, audit }) => ({ name, includedTriangles: audit.includedTriangles })),
        excludedGeometry: modelAudits.flatMap(({ name, audit }) => audit.parts.filter((part) => part.targetMatches && part.exclusions.length).map((part) => ({ model: name, part: part.partId, channel: part.uvChannel, exclusions: part.exclusions }))),
        collapsedUvTriangles: modelAudits.reduce((sum, { audit }) => sum + audit.parts.filter((part) => part.targetMatches).reduce((sum, part) => sum + part.collapsedUvTriangles, 0), 0),
        uvChannels: [...new Set(modelAudits.flatMap(({ audit }) => audit.parts.filter((p) => p.includedTriangles).map((p) => p.uvChannel)))], mapping: 'Original coordinates; no unwrap, scaling, repacking or annotations.' });
    }
    const jobFile = path.join(work, 'job.json'), reportFile = path.join(work, 'independent.json');
    await writeFile(jobFile, JSON.stringify({ models: modelPaths, dictionaries: jobs }));
    await runCodeWalker(jobFile, reportFile);
    const independent = JSON.parse(await readFile(reportFile, 'utf8')) as { protocolVersion: number; reader: string; sourceCommit: string; models: IndependentModel[]; dictionaries: Array<{ file: string; textures: Array<{ name: string; updated: boolean; sourcePixelSha256: string; sha256: string; originalSha256: string | null; levels: number }>; preservedTextures: number; sourceTextures: number; exportedTextures: number }> };
    ensure(independent.protocolVersion === 2, 'Rebuild the native YTD exporter using scripts/setup-asset-export.ps1 before exporting.');
    ensure(new Set(independent.models.map((model) => model.skeletonFingerprint)).size === 1, 'The base and high-detail YFT skeletons do not match. Import the original compatible pair.');
    const modelReports = [];
    for (const [index, name] of request.models.entries()) {
      const entry = independent.models[index];
      ensure(entry?.sha256 === hash(output[name]), 'The exported YFT bytes disagree with the independently read model.');
      const parsed = sourceModels.find((model) => model.name === name)!.raw;
      const uvs = await verifyIndependentUvs(output[name], parsed, entry);
      for (const texture of request.textures) {
        const refs = entry.textureReferences.filter((ref) => normalizeTextureTarget(ref.texture) === normalizeTextureTarget(texture.name));
        if (name === request.activeModel) ensure(refs.length > 0, `${name} does not reference ${texture.name}. The model needs matching material assignments.`);
        ensure(!refs.some((ref) => ref.embedded), `Texture ${texture.name} is embedded in ${name}. Updating it requires Mode B; an external YTD would be misleading.`);
        if (surfaceColors[texture.name]) ensure(refs.every((ref) =>
          ['vehicle_mesh.sps', 'vehicle_generic.sps', 'vehicle_interior.sps'].some((shader) => ref.shaderHash === rageJoaat(shader)) &&
          ['DiffuseSampler', 'TextureSampler', 'diffuseTex'].some((sampler) => ref.samplerHash === rageJoaat(sampler))),
          `Shared texture ${texture.name} also has a protected shader or non-color sampler reference. It cannot be recolored safely as a whole.`);
      }
      for (const shader of parsed.shaders.filter((shader) => request.textures.some((texture) => normalizeTextureTarget(texture.name) === normalizeTextureTarget(shader.liveryTextureName || shader.diffuseTextureName || '')))) {
        ensure(entry.textureReferences.some((ref) => ref.shaderHash === rageJoaat(shader.name) && ref.samplerHash === rageJoaat(shader.textureSampler || '') && normalizeTextureTarget(ref.texture) === normalizeTextureTarget(shader.liveryTextureName || shader.diffuseTextureName || '')), 'CodeWalker material/sampler references disagree with the imported mapping.');
      }
      const nativeChange = nativeUvReport?.models.find(model => model.name === name);
      modelReports.push({ name, sha256: entry.sha256, originalBytesPreserved: !nativeChange?.modified, nativeUvChange: nativeChange || undefined, drawables: entry.drawables, geometries: entry.geometries, skeletons: entry.skeletons, independentUvVerification: uvs });
    }
    for (const [index, job] of jobs.entries()) {
      output[job.name] = await readFile(job.output);
      for (const texture of independent.dictionaries[index].textures.filter((t) => t.updated)) {
        const expected = textureReports.find((t) => normalizeTextureTarget(String(t.name)) === normalizeTextureTarget(texture.name))!;
        ensure(texture.sourcePixelSha256 === expected.topMipSha256, 'The native encoder received different livery pixels.');
        expected.levels = texture.levels; expected.format = 'DXT5 / BC3';
      }
      // The studio's separate reader must also find every updated texture by exact name.
      const reopened = await parseRsc7BinaryArchive(job.name, asBuffer(output[job.name]));
      for (const update of job.updates as Array<{ name: string; width: number; height: number }>) {
        const decoded = reopened.textures.find((t) => normalizeTextureTarget(t.name) === normalizeTextureTarget(update.name));
        ensure(decoded?.rgbaPixels && decoded.width === update.width && decoded.height === update.height, `The native YTD cannot be read by the studio: ${reopened.diagnosticMessage}`);
        const sourcePng = request.textures.find((t) => normalizeTextureTarget(t.name) === normalizeTextureTarget(update.name))!;
        const canvas = createCanvas(update.width, update.height); canvas.getContext('2d').drawImage(await loadImage(Buffer.from(files[sourcePng.png])), 0, 0);
        const sourcePixels = canvas.getContext('2d').getImageData(0, 0, update.width, update.height).data;
        let rgbError = 0, alphaError = 0;
        for (let i = 0; i < sourcePixels.length; i += 4) {
          for (let c = 0; c < 3; c++) rgbError += ((decoded.rgbaPixels[i + c] - sourcePixels[i + c]) * sourcePixels[i + 3] / 255) ** 2;
          alphaError += (decoded.rgbaPixels[i + 3] - sourcePixels[i + 3]) ** 2;
        }
        const quality = { rgbRmse: Math.sqrt(rgbError / (update.width * update.height * 3)), alphaRmse: Math.sqrt(alphaError / (update.width * update.height)), lossy: true };
        ensure(quality.rgbRmse < 20 && quality.alphaRmse < 8, 'DXT5 compression did not pass the image quality check. No vehicle was exported.');
        textureReports.find((t) => normalizeTextureTarget(String(t.name)) === normalizeTextureTarget(update.name))!.compression = quality;
      }
    }
    const suppliedNames = new Set(dictionaries.flatMap((d) => d.parsed.textures.map((t) => normalizeTextureTarget(t.name))));
    request.textures.forEach((t) => suppliedNames.add(normalizeTextureTarget(t.name)));
    const unresolvedTextureReferences = [...new Set(independent.models.flatMap((m) => m.textureReferences.filter((r) => !r.embedded && !suppliedNames.has(normalizeTextureTarget(r.texture))).map((r) => r.texture)))];
    const marks = await markNativeModelExports(output);
    const markedModels = modelReports.map(model => {
      const exportMark = marks.find(mark => mark.name === model.name)!;
      return { ...model, sha256: exportMark.sha256, originalBytesPreserved: model.originalBytesPreserved && !exportMark.added, exportMark };
    });
    const report = { version: 1, mode: nativeUvReport ? 'B_bounded_native_uv_edit' : 'A_preserve_existing_uvs', createdAt: new Date().toISOString(), models: markedModels,
      nativeUv: nativeUvReport,
      textures: textureReports, dictionaries: jobs.map((job, index) => ({ name: job.name, sha256: hash(output[job.name]),
        sourceTextures: independent.dictionaries[index].sourceTextures, exportedTextures: independent.dictionaries[index].exportedTextures,
        preservedTextures: independent.dictionaries[index].preservedTextures,
        textureInventory: independent.dictionaries[index].textures.map((texture) => ({ name: texture.name,
          status: texture.updated ? (texture.originalSha256 ? 'replaced' : 'added') : 'preserved',
          sha256: texture.sha256, originalSha256: texture.originalSha256, levels: texture.levels })) })),
      independentReader: { name: independent.reader, sourceCommit: independent.sourceCommit, status: 'passed', checks: ['YFT fragments reopened', 'Texture/sampler references matched', 'Decoded UV0/UV1 matched source buffers', 'SKYTOOL drawable mark verified', 'YTDs reopened', 'Encoder input pixels matched; DXT5 payloads survived round trip; decoded RGB/alpha error measured', 'Unrelated texture payloads and metadata preserved'] },
      uvWriter: { modeB: nativeUvReport ? 'bounded_uv_material_edits_validated' : 'disabled', reason: MODE_B_LIMITATION },
      verification: { offline: 'passed', codeWalkerCore: 'passed', codeWalkerGui: 'not_run', openIV: 'not_run', fiveMRuntime: 'not_run' },
      highDetailCompanion: request.models.some((name) => /_hi\.yft$/i.test(name)) ? (nativeUvReport?.models.some(model => /_hi\.yft$/i.test(String(model.name)) && model.modified) ? 'included_modified_and_validated' : 'included_preserved_with_export_mark') : 'not_supplied',
      nativeGeometryExclusions: sourceModels.map(({ name, raw }) => ({ name, entries: raw.geometryAudit?.geometries.filter((entry) => entry.exclusions.length) || [] })),
      unresolvedTextureReferences, limitations: ['This is a vehicle asset update, not a new FiveM resource. Retain the original vehicle.meta, handling.meta, carcols, carvariations, shared dictionaries and resource manifest.', 'Unresolved references may require original shared/game dictionaries.', 'External tool GUI and in-game behavior have not been verified by offline checks.'] };
    output['validation-report.json'] = strToU8(JSON.stringify(report, null, 2));
    output['README.txt'] = strToU8(`Ready-to-Paint Vehicle — Mode A\n\nThe YFT assets carry a SKYTOOL marker in the root drawable's metadata. Authored geometry, UVs, textures, skeletons and LODs are preserved.\nThe YTD files are real PC RSC7 texture dictionaries written and reopened by CodeWalker.Core. Selected livery textures use DXT5/BC3 compression with block-aligned mip levels compatible with the legacy reader; non-power-of-two sizes may retain a single level. All other source texture payloads and mipmaps remain unchanged.\n\nOpen the YFT and matching YTD in CodeWalker or import them into OpenIV. Keep the original vehicle resource metadata and shared texture dependencies. Place updated assets into the existing FiveM resource's stream directory and retain its original manifest/meta configuration.\n\nPaint the matching *_template.png at its exported resolution. Import the result into the studio under the same texture target and export again. *_livery.png is the lossless paint source. The YTD contains its DXT5-compressed version; compression errors are measured in the report. The guide template is never automatically baked into the livery.\n\nOffline validation passed. OpenIV GUI, CodeWalker GUI and FiveM runtime checks are NOT performed by this export. See validation-report.json for exact checks, missing companion files and unresolved shared texture references.\n`);
    if (nativeUvReport) {
      output['native-uv-report.json'] = strToU8(JSON.stringify(nativeUvReport, null, 2));
      output['README.txt'] = strToU8(`Ready-to-Paint Vehicle — bounded native UV editing\n\nSelected native UV coordinates and material mapping entries were modified in the real YFT resources. The exported models carry a SKYTOOL provenance marker. CodeWalker.Core verified the UV/material mappings and mark. See native-uv-report.json and validation-report.json for the approved ranges and model checks.\n\nThe YTD contains the checked paint textures; unrelated textures and mipmaps remain intact. Paint the matching template PNG and retain original FiveM metadata/shared dependencies. Missing hi companions are never generated.\n\nOffline validation passed. OpenIV GUI, CodeWalker GUI and FiveM runtime verification were not performed. General topology edits, new vertex attributes and shader cloning remain unsupported.\n`);
    }
    return { filename: `${key}_ready_to_paint.zip`, bytes: zipSync(output, { level: 6 }) };
  } finally {
    // work is an absolute mkdtemp path created by this process, never a user-provided directory.
    if (work.startsWith(path.join(tmpdir(), 'fivem-paint-export-'))) await rm(work, { recursive: true, force: true });
  }
}
