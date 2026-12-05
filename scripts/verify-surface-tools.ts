import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { unzipSync, strFromU8 } from 'fflate';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { getSharedSurfaceTargets } from '../src/utils/surfaceTextures.ts';

const [modelPath, dictionaryPath] = process.argv.slice(2);
if (!modelPath || !dictionaryPath) throw new Error('Usage: tsx scripts/verify-surface-tools.ts vehicle.yft vehicle.ytd');
const ab = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const modelBytes = await readFile(modelPath), model = await parseUploadedVehicleBuffer(path.basename(modelPath), ab(modelBytes));
const colorTarget = getSharedSurfaceTargets(model.parts).find((target) => target.boneNames.some((bone) => /^bumper_f$/.test(bone)));
assert.ok(colorTarget, 'A real shared diffuse texture used by a front bumper is required.');
const front = model.parts.find((part) => colorTarget.partIds.includes(part.id) && part.boneName === 'bumper_f')!;
const rear = model.parts.find((part) => part.isLiveryPaint && part.boneName === 'boot') || model.parts.find((part) => part.isLiveryPaint && part.boneName === 'bumper_r');
assert.ok(rear, 'A rear surface using the authored livery is required.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/surface-tools', path.basename(modelPath, '.yft'));
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.setDefaultTimeout(90000);
  await page.addInitScript('globalThis.__name = (target) => target;'); page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app'); await page.screenshot();
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await page.locator('input[type=file]').first().setInputFiles([path.resolve(modelPath), path.resolve(dictionaryPath)]);
  await expect(page.getByTestId('studio-status')).toContainText(`from "${path.basename(dictionaryPath)}"`, { timeout: 90000 }); await expect(page.getByTestId('cancel-import')).toBeHidden();
  const exportTemplate = async () => { const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export-template-png').click()]); return readFile((await download.path())!); };
  const before = await exportTemplate();
  await page.getByTestId('surface-material-tools').locator('summary').click();
  await page.getByRole('combobox', { name: 'Surface part', exact: true }).selectOption(rear.id);
  await page.getByTestId('focus-surface-uv').click();
  await expect(page.getByTestId('focus-surface-uv')).toHaveText('Show full template');
  await page.screenshot({ path: path.join(destination, 'rear-detail.png') });
  assert.deepEqual(await exportTemplate(), before, 'Preview detail changed the actual template coordinates or export');
  await page.getByRole('combobox', { name: 'Surface part', exact: true }).selectOption(front.id);
  await expect(page.getByRole('note')).toContainText(colorTarget.boneNames.join(', '));
  const pinkPixels = async () => {
    const image = await loadImage(await page.screenshot()), canvas = createCanvas(image.width, image.height); canvas.getContext('2d').drawImage(image, 0, 0);
    const pixels = canvas.getContext('2d').getImageData(560, 100, 480, 650).data; let count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 90 && pixels[i + 2] > 90 && pixels[i + 1] < Math.min(pixels[i], pixels[i + 2]) * .6) count++;
    return count;
  };
  const baseline = await pinkPixels();
  await page.getByLabel('New shared color', { exact: true }).fill('#e020e0');
  await page.getByTestId('apply-shared-surface-color').click();
  await expect(page.getByTestId('studio-status')).toContainText(`Changed shared texture ${colorTarget.textureName}`);
  await expect.poll(pinkPixels, { timeout: 30000 }).toBeGreaterThan(baseline + 300);
  await page.screenshot({ path: path.join(destination, 'shared-front-color.png') });
  await page.getByTestId('open-ready-paint-export').click();
  const dialog = page.getByRole('dialog');
  // Export just the explicit shared color edit; even the main livery's native
  // payload and all of its original mips must remain untouched in this test.
  for (const target of model.uvLayoutAnalysis!.paintableTextureTargets || []) await dialog.getByRole('checkbox', { name: target.textureName, exact: true }).uncheck();
  await expect(dialog.getByText(`Shared color: ${colorTarget.boneNames.join(', ')}`, { exact: true })).toBeVisible();
  const failedExport = page.getByRole('alert').waitFor({ state: 'visible', timeout: 180000 }).then(async () => {
    await page.screenshot({ path: path.join(destination, 'export-error.png') });
    throw new Error(await page.getByRole('alert').innerText());
  });
  const [download] = await Promise.all([Promise.race([page.waitForEvent('download', { timeout: 180000 }), failedExport]), page.getByTestId('export-ready-paint-zip').click()]);
  const file = path.join(destination, download.suggestedFilename()); await download.saveAs(file);
  const exported = unzipSync(await readFile(file)), report = JSON.parse(strFromU8(exported['validation-report.json']));
  assert.deepEqual(exported[path.basename(modelPath)], new Uint8Array(modelBytes));
  assert.equal(report.textures.length, 1); assert.equal(report.textures[0].name, colorTarget.textureName); assert.equal(report.textures[0].usage, 'shared_material_color');
  assert.equal(report.textures[0].includedTriangles, colorTarget.triangleCount); assert.deepEqual(report.textures[0].affectedParts, colorTarget.partIds);
  const dictionary = report.dictionaries.find((dictionary: { name: string }) => dictionary.name === path.basename(dictionaryPath));
  assert.equal(dictionary.sourceTextures, dictionary.exportedTextures); assert.equal(dictionary.preservedTextures, dictionary.sourceTextures - 1);
  for (const texture of dictionary.textureInventory.filter((texture: { status: string }) => texture.status === 'preserved')) assert.equal(texture.sha256, texture.originalSha256);
  const decoded = await parseRsc7BinaryArchive(path.basename(dictionaryPath), ab(exported[path.basename(dictionaryPath)]));
  const colored = decoded.textures.find((texture) => texture.name === colorTarget.textureName)!;
  assert.ok(colored.rgbaPixels![0] > 200 && colored.rgbaPixels![1] < 50 && colored.rgbaPixels![2] > 200);
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, rear: rear.id, front: front.id, templateExportUnchanged: true, livePreviewColorVerified: true, file, report, browserErrors: errors }, null, 2));
  console.log(JSON.stringify({ completed: true, rear: rear.id, front: front.id, texture: colorTarget.textureName, sharedWith: colorTarget.boneNames, sourceTextures: dictionary.sourceTextures, preservedTextures: dictionary.preservedTextures, includedTriangles: report.textures[0].includedTriangles, file }, null, 2));
} finally { await browser.close(); }
