import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, ImageData, loadImage } from '@napi-rs/canvas';
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate';
import { exportReadyToPaint } from '../server/readyToPaintExport.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { fingerprintVehicleGeometry, type ReadyToPaintRequest } from '../src/utils/readyToPaint.ts';
import { resolveTextureUvChannel } from '../src/utils/vehicleTextureMapping.ts';
import { assertNativeExportMark } from './assert-native-export-mark.ts';

const [modelPath, dictionaryPath, companionPath] = process.argv.slice(2);
if (!modelPath || !dictionaryPath) throw new Error('Usage: tsx scripts/verify-ready-to-paint.ts vehicle.yft vehicle.ytd [vehicle_hi.yft]');
const source = await readFile(modelPath), dictionarySource = await readFile(dictionaryPath);
const arrayBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const model = await parseUploadedVehicleBuffer(path.basename(modelPath), arrayBuffer(source));
const dictionary = await parseRsc7BinaryArchive(path.basename(dictionaryPath), arrayBuffer(dictionarySource));
const candidates = model.uvLayoutAnalysis!.paintableTextureTargets!;
const targets = candidates.filter((target) => model.uvLayoutAnalysis!.boneIslands?.some((island) => island.textureTarget === target.textureName && island.boundaryEdges.length > 0));
const unsupportedTargets = candidates.filter((target) => !targets.includes(target)).map((target) => ({ name: target.textureName, reason: 'No usable authored UV area; Mode B would be required.' }));
assert.ok(targets.length, 'The model must contain an authored paintable texture target.');
const files: Record<string, Uint8Array> = { [path.basename(modelPath)]: source, [path.basename(dictionaryPath)]: dictionarySource };
if (companionPath) files[path.basename(companionPath)] = await readFile(companionPath);
const textures: ReadyToPaintRequest['textures'] = [];
for (const [index, target] of targets.entries()) {
  const texture = dictionary.textures.find((texture) => texture.name.toLowerCase() === target.textureName.toLowerCase());
  const sourceCanvas = createCanvas(texture?.width || 1024, texture?.height || 1024);
  if (texture) sourceCanvas.getContext('2d').putImageData(new ImageData(texture.rgbaPixels!, texture.width, texture.height), 0, 0);
  else { sourceCanvas.getContext('2d').fillStyle = '#FFFFFF'; sourceCanvas.getContext('2d').fillRect(0, 0, sourceCanvas.width, sourceCanvas.height); }
  const canvas = createCanvas(sourceCanvas.width, process.env.VERIFY_RECTANGLE === '1' ? sourceCanvas.height / 2 : sourceCanvas.height), context = canvas.getContext('2d');
  context.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
  context.fillStyle = '#E800C4'; context.fillRect(31, 53, 32, 32); // Actual texture edit, no geometry or template substitution.
  const png = `paint-${index}.png`; files[png] = canvas.toBuffer('image/png'); textures.push({ name: target.textureName, png });
}
const request: ReadyToPaintRequest = { version: 1, mode: 'preserve', activeModel: path.basename(modelPath),
  models: [path.basename(modelPath), ...(companionPath ? [path.basename(companionPath)] : [])], dictionaries: [path.basename(dictionaryPath)],
  geometryFingerprint: await fingerprintVehicleGeometry(model.parts), textures, templateBackground: 'white', templateResolution: 'original' };
if (process.env.VERIFY_CREATE_YTD === '1') { request.dictionaries = []; request.allowNewDictionary = true; delete files[path.basename(dictionaryPath)]; }
files['manifest.json'] = strToU8(JSON.stringify(request));
const result = await exportReadyToPaint(zipSync(files, { level: 1 }));
const exported = unzipSync(result.bytes), report = JSON.parse(strFromU8(exported['validation-report.json']));
await assertNativeExportMark(source, exported[path.basename(modelPath)]);
if (companionPath) await assertNativeExportMark(files[path.basename(companionPath)], exported[path.basename(companionPath)]);
assert.equal(report.independentReader.status, 'passed');
assert.equal(report.verification.openIV, 'not_run'); assert.equal(report.verification.fiveMRuntime, 'not_run');
for (const dictionary of report.dictionaries) {
  assert.equal(dictionary.exportedTextures, dictionary.textureInventory.length);
  assert.ok(dictionary.exportedTextures >= dictionary.sourceTextures, 'Source textures were removed');
  for (const texture of dictionary.textureInventory.filter((texture: { status: string }) => texture.status === 'preserved')) {
    assert.equal(texture.sha256, texture.originalSha256, `Unrelated texture payload changed: ${texture.name}`);
  }
}
for (const texture of textures) {
  const owner = report.textures.find((entry: { name: string }) => entry.name === texture.name).dictionary;
  const written = await parseRsc7BinaryArchive(owner, arrayBuffer(exported[owner]));
  const decoded = written.textures.find((entry) => entry.name === texture.name)!;
  assert.ok(decoded?.rgbaPixels, 'Exported native YTD texture was not decoded');
  const expected = await loadImage(Buffer.from(files[texture.png])), canvas = createCanvas(expected.width, expected.height);
  canvas.getContext('2d').drawImage(expected, 0, 0);
  const sample = (64 * expected.width + 42) * 4;
  assert.ok(decoded.rgbaPixels[sample] > 220 && decoded.rgbaPixels[sample + 1] < 15 && decoded.rgbaPixels[sample + 2] > 180, 'The actual painted marker moved, flipped, or changed color');
  const quality = report.textures.find((entry: { name: string }) => entry.name === texture.name).compression;
  assert.ok(quality.rgbRmse < 12 && quality.alphaRmse < 8);
  assert.equal(decoded.formatName, 'DXT5');
  const template = await loadImage(Buffer.from(exported[`${texture.name}_template.png`]));
  assert.equal(template.width, expected.width); assert.equal(template.height, expected.height);
  assert.ok(report.textures.find((entry: { name: string }) => entry.name === texture.name).includedTriangles > 0);
  const channels = [...new Set(model.parts.filter((part) => part.isLiveryPaint && (part.liveryTextureName || part.diffuseTextureName) === texture.name).map((part) => resolveTextureUvChannel(part)))].sort();
  assert.deepEqual(report.textures.find((entry: { name: string }) => entry.name === texture.name).uvChannels.sort(), channels);
}
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/ready-to-paint', path.basename(modelPath, '.yft') + (process.env.VERIFY_CREATE_YTD === '1' ? '-new-dictionary' : ''));
await mkdir(destination, { recursive: true });
await writeFile(path.join(destination, result.filename), result.bytes);
await writeFile(path.join(destination, 'validation-report.json'), exported['validation-report.json']);
for (const texture of textures) await writeFile(path.join(destination, `${texture.name}_template.png`), exported[`${texture.name}_template.png`]);
// The server must reject UV mutations and Mode B, even when bypassing the UI.
model.parts[0].uvs[0] += .125;
files['manifest.json'] = strToU8(JSON.stringify({ ...request, geometryFingerprint: await fingerprintVehicleGeometry(model.parts) }));
await assert.rejects(exportReadyToPaint(zipSync(files, { level: 1 })), /differs from the original YFT/);
files['manifest.json'] = strToU8(JSON.stringify({ ...request, mode: 'modify' }));
await assert.rejects(exportReadyToPaint(zipSync(files, { level: 1 })), /Mode B is unavailable/);
console.log(JSON.stringify({ completed: true, file: path.join(destination, result.filename), textures: textures.map((texture) => texture.name),
  unsupportedTargets,
  nativeModelBytes: 'verified_outside_export_mark_pointers', nativeYtdPixels: 'paint_coordinates_and_compression_error_verified', independentReader: report.independentReader, modeB: 'rejected', models: report.models }, null, 2));
