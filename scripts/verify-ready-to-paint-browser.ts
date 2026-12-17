import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { assertNativeExportMark } from './assert-native-export-mark.ts';

const [modelPath, dictionaryPath] = process.argv.slice(2);
if (!modelPath || !dictionaryPath) throw new Error('Usage: tsx scripts/verify-ready-to-paint-browser.ts model.yft textures.ytd');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/ready-to-paint-browser', path.basename(modelPath, '.yft'));
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors: string[] = [];
const dictionaryBytes = await readFile(dictionaryPath);
const dictionary = await parseRsc7BinaryArchive(path.basename(dictionaryPath), dictionaryBytes.buffer.slice(dictionaryBytes.byteOffset, dictionaryBytes.byteOffset + dictionaryBytes.byteLength));
try {
  const preservationTest = process.env.VERIFY_TEXTURE_PRESERVATION === '1';
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(90000);
  await page.addInitScript('globalThis.__name = (target) => target;');
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:43187');
  await expect(page.getByTestId('studio-status')).toBeVisible(); await page.screenshot();
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  if (preservationTest) {
    await page.locator('input[type=file]').first().setInputFiles(path.resolve(modelPath));
    await expect(page.getByTestId('studio-status')).toContainText('Model Loaded', { timeout: 60000 });
    await expect(page.getByTestId('cancel-import')).toBeHidden();
    await page.getByTestId('open-ready-paint-export').click();
    await expect(page.getByTestId('export-ready-paint-zip')).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: /Create a new YTD/ })).not.toBeChecked();
    await page.getByRole('button', { name: 'Close export', exact: true }).click();
    await page.locator('input[type=file]').first().setInputFiles(path.resolve(dictionaryPath));
  } else await page.locator('input[type=file]').first().setInputFiles([path.resolve(modelPath), path.resolve(dictionaryPath)]);
  await expect(page.getByTestId('studio-status')).toContainText(`from "${path.basename(dictionaryPath)}"`, { timeout: 45000 });
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  if (preservationTest) {
    // A malformed replacement must neither fabricate dictionary slots nor discard
    // the valid original archive retained from the successful import.
    await page.locator('input[type=file]').first().setInputFiles({ name: path.basename(dictionaryPath), mimeType: 'application/octet-stream', buffer: dictionaryBytes.subarray(0, 128) });
    await expect(page.getByTestId('studio-status')).toContainText('Import failed');
    await expect(page.getByTestId('cancel-import')).toBeHidden();
    const [templateDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export-template-png').click()]);
    const templatePath = path.join(destination, templateDownload.suggestedFilename()); await templateDownload.saveAs(templatePath);
    await page.locator('input[type=file]').first().setInputFiles(templatePath);
    await expect(page.getByTestId('studio-status')).toContainText('Loaded image texture');
  }
  await page.getByTestId('open-ready-paint-export').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(path.basename(modelPath), { exact: true })).toBeVisible();
  await expect(dialog.getByText(path.basename(dictionaryPath), { exact: true })).toBeVisible();
  await expect(dialog.getByRole('radio').nth(1)).toBeDisabled();
  await expect(page.getByTestId('export-ready-paint-zip')).toBeEnabled();
  for (const texture of preservationTest ? [] : dictionary.textures) {
    const checkbox = dialog.getByRole('checkbox', { name: texture.name, exact: true });
    if (await checkbox.count()) await checkbox.check();
  }
  await page.screenshot({ path: path.join(destination, 'export-dialog.png') });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 180000 }),
    page.getByTestId('export-ready-paint-zip').click(),
  ]);
  const file = path.join(destination, download.suggestedFilename()); await download.saveAs(file);
  const exported = unzipSync(await readFile(file)), report = JSON.parse(strFromU8(exported['validation-report.json']));
  await assertNativeExportMark(await readFile(modelPath), exported[path.basename(modelPath)]);
  assert.ok(exported[path.basename(dictionaryPath)]?.length);
  assert.equal(report.independentReader.status, 'passed');
  assert.ok(report.textures.every((texture: { dictionary: string }) => exported[texture.dictionary]?.length), 'Every exported livery must belong to a real output dictionary.');
  assert.equal(report.verification.fiveMRuntime, 'not_run');
  const sourceDictionary = report.dictionaries.find((entry: { name: string }) => entry.name === path.basename(dictionaryPath));
  assert.equal(sourceDictionary.sourceTextures, dictionary.textures.length, 'The native reader and studio must agree on the complete source dictionary.');
  for (const texture of sourceDictionary.textureInventory.filter((texture: { status: string }) => texture.status === 'preserved')) assert.equal(texture.sha256, texture.originalSha256, `Unrelated texture changed: ${texture.name}`);
  if (preservationTest) {
    assert.equal(report.textures.length, 1, 'Only the active exterior livery should be replaced');
    assert.equal(sourceDictionary.exportedTextures, sourceDictionary.sourceTextures);
    assert.equal(sourceDictionary.preservedTextures, sourceDictionary.sourceTextures - 1);
    assert.deepEqual(sourceDictionary.textureInventory.filter((texture: { status: string }) => texture.status === 'replaced').map((texture: { name: string }) => texture.name), [report.textures[0].name]);
  }
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('studio-status')).toContainText('offline validation report');
  await page.screenshot({ path: path.join(destination, 'export-success.png') });
  // A real editor transform requires native rewriting; Mode A must not download an original in its place.
  const mapping = page.getByRole('combobox').filter({ has: page.locator('option[value="box"]') });
  if (await mapping.count()) {
    await mapping.first().selectOption('box');
    await page.getByTestId('open-ready-paint-export').click();
    let unexpectedDownload = false;
    page.on('download', () => { unexpectedDownload = true; });
    await page.getByTestId('export-ready-paint-zip').click();
    await expect(page.getByRole('alert')).toContainText('Mode B is unavailable');
    assert.equal(unexpectedDownload, false);
    await page.screenshot({ path: path.join(destination, 'modified-uv-blocked.png') });
  }
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'browser-report.json'), JSON.stringify({ completed: true, file, report, browserErrors: errors }, null, 2));
  console.log(`Ready-to-Paint browser ZIP verified for ${path.basename(modelPath)}: ${report.textures.map((t: { name: string }) => t.name).join(', ')}`);
} finally { await browser.close(); }
