import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { detectPlateMounts, type PlateInspection, type PlateMount } from '../src/utils/licensePlates.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { runNativeAssetTool } from './nativeAssetTool.ts';
import { buildBgraMipChain } from './readyToPaintExport.ts';

const plateArt = fileURLToPath(new URL('../public/assets/plates/sk-plate.png', import.meta.url));
const plateFont = fileURLToPath(new URL('./assets/sk-plate-font.png', import.meta.url));
const geometry = fileURLToPath(new URL('../public/assets/plates/sk-geometry.json', import.meta.url));
const shaders = fileURLToPath(new URL('./assets/sk-plate-shaders.xml', import.meta.url));
const assetName = /^[a-z0-9][a-z0-9_ .-]{0,117}\.(?:yft|ytd|meta)$/i;
const plateTextures = ['sky_sk_plate_art', 'sky_sk_plate_frame', 'sky_sk_plate_signature', 'sky_sk_plate_font', 'sky_sk_plate_editor_bg'];
const key = (name: string) => name.replace(/(?:_hi)?\.yft$|\.ytd$/i, '').toLowerCase();
const buffer = (data: Uint8Array) => Uint8Array.from(data).buffer;
function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function isResource(data: Uint8Array | undefined, version: number) {
  if (!data || data.length < 16) return false;
  const header = new DataView(data.buffer, data.byteOffset, 16);
  return header.getUint32(0, true) === 0x37435352 && header.getUint32(4, true) === version;
}

async function readModel(name: string, data: Uint8Array) {
  ensure(isResource(data, 162), 'Import an unencrypted PC RSC7 YFT.');
  const bytes = buffer(data);
  const parsed = await parseRsc7BinaryArchive(name, bytes);
  ensure(parsed.meshes.length && parsed.bones.length, 'No supported vehicle geometry or skeleton was found in the YFT.');
  return { bytes, parsed };
}

function validMount(mount: PlateMount, bones: string[], extents: number[]) {
  return mount && ['front', 'rear'].includes(mount.side) && bones.includes(mount.bone)
    && Array.isArray(mount.normal) && mount.normal.length === 3 && mount.normal.every(Number.isFinite)
    && Math.abs(Math.hypot(...mount.normal) - 1) <= .01
    && mount.normal[2] * (mount.side === 'front' ? 1 : -1) > .3
    && Array.isArray(mount.center) && mount.center.length === 3
    && mount.center.every((v, i) => Number.isFinite(v) && v >= extents[i] - .3 && v <= extents[i + 3] + .3)
    && (mount.center[2] - (extents[2] + extents[5]) / 2) * (mount.side === 'front' ? 1 : -1) > (extents[5] - extents[2]) * .22
    && Number.isFinite(mount.width) && mount.width >= .18 && mount.width <= .85
    && Number.isFinite(mount.height) && mount.height >= .045 && mount.height <= .27;
}

export async function licensePlateRequest(input: Uint8Array): Promise<{ inspection: PlateInspection } | { bytes: Uint8Array; filename: string }> {
  let total = 0, count = 0;
  const names = new Set<string>();
  const files = unzipSync(input, { filter(entry) {
    total += entry.originalSize;
    ensure(++count <= 40 && total <= 192 * 1024 * 1024 && (entry.name === 'manifest.json' || assetName.test(entry.name)), 'Invalid or oversized plate archive.');
    ensure(!names.has(entry.name.toLowerCase()), 'Duplicate asset names in the plate archive.');
    names.add(entry.name.toLowerCase());
    if (entry.name === 'manifest.json') ensure(entry.originalSize <= 16 * 1024, 'Invalid plate request manifest.');
    return true;
  } });
  ensure(files['manifest.json']?.length, 'Missing plate request manifest.');
  const request = JSON.parse(strFromU8(files['manifest.json'])) as { action: string; model: string; mounts?: PlateMount[] };
  ensure(request && ['inspect', 'export'].includes(request.action) && typeof request.model === 'string'
    && assetName.test(request.model) && /\.yft$/i.test(request.model) && Object.hasOwn(files, request.model), 'Select a matching vehicle YFT.');
  const { bytes, parsed } = await readModel(request.model, files[request.model]);
  const bones = parsed.bones.filter(bone => bone.index < 256).map(bone => bone.name);
  const alreadyInstalled = parsed.shaders.some(shader => plateTextures.includes(shader.diffuseTextureName || ''));
  if (request.action === 'inspect') {
    const mounts = alreadyInstalled ? [] : detectPlateMounts(parsed);
    const { sourceSpace } = await parseUploadedVehicleBuffer(request.model, bytes, parsed);
    ensure(sourceSpace, 'Vehicle coordinates could not be verified.');
    return { inspection: { mounts, sourceSpace, bones, alreadyInstalled } };
  }
  ensure(!alreadyInstalled, 'This file already has the BY SKY Slovak plate. Import the original to reposition it.');
  const mounts = request.mounts;
  const extents = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const mesh of parsed.meshes) {
    if (mesh.isWheelMesh) continue;
    for (let i = 0; i < mesh.positions.length; ++i) {
      const axis = i % 3, value = mesh.positions[i];
      extents[axis] = Math.min(extents[axis], value);
      extents[axis + 3] = Math.max(extents[axis + 3], value);
    }
  }
  ensure(Array.isArray(mounts) && mounts.length >= 1 && mounts.length <= 2 && mounts.every(m => validMount(m, bones, extents))
    && new Set(mounts.map(m => m.side)).size === mounts.length, 'Select one valid mounting surface per vehicle end.');
  const base = key(request.model);
  const supplied = Object.keys(files);
  const modelNames = supplied.filter(name => /\.yft$/i.test(name) && key(name) === base);
  ensure(modelNames.length <= 2, 'Supply only the matching base and high-detail YFT.');
  for (const name of modelNames.filter(name => name !== request.model)) {
    const companion = await readModel(name, files[name]);
    ensure(mounts.every(mount => {
      const source = parsed.bones.find(bone => bone.name === mount.bone);
      const counterpart = companion.parsed.bones.find(bone => bone.name.toLowerCase() === mount.bone.toLowerCase());
      return source && counterpart && source.tag === counterpart.tag
        && source.translation.every((v, i) => Math.abs(v - counterpart.translation[i]) < .02);
    }), 'The _hi YFT uses a different skeleton. Import the matching pair.');
    ensure(!companion.parsed.shaders.some(shader => plateTextures.includes(shader.diffuseTextureName || '')),
      'The companion already has the BY SKY plate. Import the original pair.');
  }
  const dictionaries = supplied.filter(name => /\.ytd$/i.test(name));
  const existing = dictionaries.find(name => key(name) === base) || (dictionaries.length === 1 ? dictionaries[0] : null);
  ensure(existing && isResource(files[existing], 13), `Import the original matching YTD for ${request.model} to keep its textures.`);
  const work = await mkdtemp(path.join(tmpdir(), 'skytool-license-plates-'));
  try {
    const inputs = await Promise.all(modelNames.map(async (name, i) => {
      const inputPath = path.join(work, `source-${i}.yft`);
      await writeFile(inputPath, files[name]);
      return { input: inputPath, output: path.join(work, `patched-${i}.yft`), geometry, shaders, mounts };
    }));
    const dictionary = { input: path.join(work, 'source.ytd'), output: path.join(work, 'patched.ytd') };
    await writeFile(dictionary.input, files[existing]);
    const [art, font] = await Promise.all([loadImage(plateArt), loadImage(plateFont)]);
    const updates = await Promise.all(plateTextures.map(async (name, i) => {
      const artwork = i === 0 ? art : i === 3 ? font : null;
      const canvas = createCanvas(artwork?.width || 4, artwork?.height || 4);
      const ctx = canvas.getContext('2d');
      if (artwork) ctx.drawImage(artwork, 0, 0);
      else {
        ctx.fillStyle = i === 1 ? '#101410' : i === 2 ? '#666a66' : '#eeeef1';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const mip = buildBgraMipChain(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      const file = path.join(work, `plate-${i}.bgra`);
      await writeFile(file, mip.bytes);
      return { name, file, width: canvas.width, height: canvas.height, levels: mip.levels };
    }));
    const job = path.join(work, 'job.json'), report = path.join(work, 'report.json');
    await writeFile(job, JSON.stringify({ models: [], dictionaries: [{ ...dictionary, updates }], plates: inputs }));
    await runNativeAssetTool(job, report);
    const nativeReport = JSON.parse(await readFile(report, 'utf8'));
    ensure(nativeReport.licensePlatesVersion === 1 && nativeReport.plates?.length === inputs.length, 'Update the native Asset Export CLI to enable plate export.');
    const output: Record<string, Uint8Array> = Object.create(null);
    for (const [i, name] of modelNames.entries()) output[name] = await readFile(inputs[i].output);
    await Promise.all(dictionaries.map(async name => { output[name] = name === existing ? await readFile(dictionary.output) : files[name]; }));
    for (const name of supplied.filter(name => /\.meta$/i.test(name))) output[name] = files[name];
    output['plate-report.json'] = strToU8(JSON.stringify({ reader: nativeReport.reader, modelNames, mounts, models: nativeReport.plates,
      preservedTextures: nativeReport.dictionaries[0].preservedTextures }, null, 2));
    output['README-plates.txt'] = strToU8('Slovak license plates — BY SKY\n\nReplace the matching streamed YFT and YTD files in the original FiveM resource. Keep its manifest, shared assets and metadata. The registration uses the game’s dynamic plate shader and font. If the vehicle’s original metadata suppresses plates, set plateType on its existing vehicles.meta entry to the appropriate GTA front/rear plate option.\n\nThe resources were reopened by CodeWalker.Core. Check plate text and visibility in your FiveM resource. Keep the original assets to reset or reinstall at a different position.\n');
    return { filename: `${base}_SK_plates.zip`, bytes: zipSync(output, { level: 0 }) };
  } finally { await rm(work, { recursive: true, force: true }); }
}
