import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { strFromU8, unzipSync } from 'fflate';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { chromium, expect } from '@playwright/test';

const files = process.argv.slice(2);
assert.ok(files.some((file) => /\.yft$/i.test(file)), 'Pass native YFT/YTD fixture paths.');
const fileHashes = async () => Promise.all(files.map(async (file) => createHash('sha256').update(await readFile(file)).digest('hex')));
const originalHashes = await fileHashes();
const screenshotDir = process.env.VERIFY_LIVERY_SCREENSHOT_DIR;
const verifyFlanks = process.env.VERIFY_LIVERY_FLANKS === '1';
const verifyNative = process.env.VERIFY_LIVERY_NATIVE === '1';
const verifyRiotPlates = process.env.VERIFY_LIVERY_RIOT_PLATES === '1';
const requireGemini = process.env.VERIFY_LIVERY_REQUIRE_GEMINI === '1';
const screenshots = new Map<string, Buffer>();
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1550, height: 1000 } });
  page.setDefaultTimeout(30_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript('globalThis.__name = target => target;');
  await page.routeWebSocket('**', () => {});
  await page.route('**/src/App.tsx*', async (route) => {
    const response = await route.fetch();
    const marker = 'const projectSnapshot =';
    const body = await response.text();
    assert.ok(body.includes(marker), 'Run against the Vite development server.');
    await route.fulfill({ response, body: body.replace(marker, `
      globalThis.__liveryV1Test = {
        read: () => ({
          model: activeCustomYftName,
          geometry: customPartGeometries,
          archive: originalVehicleAssets,
          snapshot: JSON.stringify({
            activeLiveryTextureTarget, activeLiveryEntryId, liveryPreset, textureTransform, stamps, photoshopLayers,
            binding: customTextureBinding?.image.src, entries: ytdEntries.map(e => [e.id, e.dataUrl]),
          }),
          canvas: liveryCanvas,
        }),
      };
      ${marker}
    `) });
  });
  if (screenshotDir || verifyFlanks) {
    await page.route('**/src/components/Viewport3D.tsx*', async (route) => {
      const response = await route.fetch();
      const marker = 'const liveryCaptureIdRef =';
      const body = await response.text();
      assert.ok(body.includes(marker), 'Run against the Vite development server.');
      await route.fulfill({ response, body: body.replace(marker, `
        globalThis.__liveryScreenshot = (view) => {
          const renderer = rendererRef.current;
          const nodes = nodesRef.current;
          const scene = sceneRef.current;
          const size = renderer.getSize(new THREE.Vector2());
          const ratio = renderer.getPixelRatio();
          const camera = new THREE.PerspectiveCamera(32, 1100 / 620, 0.05, 160);
          fitPhotoCamera(camera, photoSubjectBounds(nodes), view);
          try {
            renderer.setPixelRatio(1);
            renderer.setSize(1100, 620, false);
            return withoutPhotoHelpers(scene, [
              overlaysGroupRef.current, selectionBoxHelperRef.current,
              transformControlsRef.current?.getHelper(), nodes.editModeOverlayGroup, nodes.uvSeamOverlayGroup,
            ].filter(Boolean), () => {
              renderer.render(scene, camera);
              return renderer.domElement.toDataURL('image/png');
            });
          } finally {
            renderer.setPixelRatio(ratio);
            renderer.setSize(size.x, size.y, false);
            dirtyFramesRef.current = 2;
          }
        };
        ${marker}
      `) });
    });
  }
  const capture = async (label: string, view: string) => {
    if (!screenshotDir && !verifyFlanks) return;
    const url = await page.evaluate((view) => (globalThis as any).__liveryScreenshot(view), view);
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    screenshots.set(label, bytes);
    if (screenshotDir) await writeFile(join(screenshotDir, `${label}.png`), bytes);
  };
  const requireVisibleChange = async (before: string, after: string) => {
    const canvas = createCanvas(1100, 620), ctx = canvas.getContext('2d');
    ctx.drawImage(await loadImage(screenshots.get(before)!), 0, 0);
    const src = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    ctx.drawImage(await loadImage(screenshots.get(after)!), 0, 0);
    const out = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let changed = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (Math.max(Math.abs(src[i] - out[i]), Math.abs(src[i + 1] - out[i + 1]), Math.abs(src[i + 2] - out[i + 2])) > 35) changed++;
    }
    assert.ok(changed > 14_000, `Expected a visibly different livery on the flank, measured ${changed} changed pixels`);
    return changed;
  };
  const requests: string[][] = [];
  await page.route('**/api/livery-studio/identify', async (route) => {
    const body = route.request().postDataJSON();
    requests.push([body.frontImage, body.sideImage, body.rearImage]);
    await route.continue();
  });
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const panel = page.getByTestId('livery-studio-v1-panel');
  const cancel = page.getByTestId('livery-v1-cancel-btn');
  const apply = page.getByTestId('livery-v1-apply-btn');
  const generate = page.getByTestId('livery-v1-generate-btn');
  const preview = (index: number) => page.getByTestId(`livery-v1-preview-${index}`);
  const summary = () => page.evaluate(async () => {
    const { snapshot, canvas } = (globalThis as any).__liveryV1Test.read();
    const digest = async (data: Uint8Array<ArrayBuffer>) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join(',');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return { committed: await digest(new TextEncoder().encode(snapshot)), image: await digest(new Uint8Array(pixels)), width: canvas.width, height: canvas.height };
  });
  const fingerprint = () => page.evaluate(async () => {
    const { geometry, archive } = (globalThis as any).__liveryV1Test.read();
    const digest = async (buffer: BufferSource) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))).join(',');
    return {
      assetHashes: await Promise.all(archive.map(async (asset: any) => [asset.name, await digest(asset.buffer)])),
      geometryHashes: await Promise.all(Array.from(geometry, async ([key, data]: any) =>
        [key, ...await Promise.all([data.positions, data.indices, data.uvs, data.uvsSecondary].map((array) =>
          array ? digest(array) : null))])),
    };
  });

  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await tab('Livery').click();
  await expect(panel.getByRole('button', { name: /Import vehicle/ })).toBeVisible();
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(files);
  await expect(page.getByTestId('livery-v1-make-input')).toBeVisible({ timeout: 120_000 });
  await expect.poll(() => requests.length, { timeout: 120_000 }).toBe(1);
  assert.equal(new Set(requests[0]).size, 3, 'Front, side and rear must be distinct captures');
  for (const capture of requests[0]) assert.match(capture, /^data:image\/jpeg;base64,.{1000}/);
  const snapshots = await panel.locator('img').evaluateAll((images) =>
    images.map((image) => [(image as HTMLImageElement).naturalWidth, (image as HTMLImageElement).naturalHeight]));
  assert.deepEqual(snapshots, [[640, 400], [640, 400], [640, 400]]);
  const identity = page.getByTestId('livery-v1-identity-badge');
  await expect(identity).toContainText(requireGemini ? 'Gemini' : /Filename|Gemini/, { timeout: 90_000 });
  if (requireGemini && verifyRiotPlates) {
    await expect(page.getByTestId('livery-v1-make-input')).toHaveValue(/Volkswagen/i);
    await expect(page.getByTestId('livery-v1-model-input')).toHaveValue(/Crafter/i);
    await expect(page.getByTestId('livery-v1-bodytype-select')).toHaveValue('van');
  }
  console.log(`Identity source: ${await identity.textContent()}`);
  const make = verifyFlanks ? 'Volkswagen' : 'Verified Make';
  const model = verifyFlanks ? 'Crafter' : 'Verified Model';
  await page.getByTestId('livery-v1-make-input').fill(make);
  await page.getByTestId('livery-v1-model-input').fill(model);
  if (verifyFlanks) await page.getByTestId('livery-v1-bodytype-select').selectOption('van');
  await expect(identity).toContainText('Manual');
  await expect(generate).toBeEnabled({ timeout: 120_000 });
  if (process.env.VERIFY_LIVERY_PROMPT) await page.getByTestId('livery-v1-prompt').fill(process.env.VERIFY_LIVERY_PROMPT);
  const original = await fingerprint();
  const baseline = await summary();
  await capture('riot-original-left', 'side');
  await capture('riot-original-right', 'left');
  const generated = page.waitForResponse((response) =>
    response.request().method() === 'POST' && response.url().endsWith('/api/livery-studio/concepts'), { timeout: 90_000 });
  await generate.click();
  const generatedResponse = await generated;
  const plans = await generatedResponse.json();
  assert.ok(generatedResponse.ok(), 'Concept generation request failed');
  assert.equal(plans.concepts.length, 3);
  if (requireGemini) assert.equal(plans.source, 'gemini');
  if (verifyFlanks) {
    assert.ok(plans.concepts[0].stripes.some((stripe: any) => stripe.panels.includes('left_side') && stripe.panels.includes('right_side')));
    assert.ok(plans.concepts[0].texts.some((text: any) => text.panel === 'left_side'));
    assert.ok(plans.concepts[0].texts.some((text: any) => text.panel === 'right_side'));
  }
  if (plans.source === 'deterministic_v1') await expect(page.getByTestId('livery-v1-concept-0')).toContainText(`${make} ${model}`);
  console.log(`Concept source: ${plans.source}`);
  await expect(page.getByTestId('livery-v1-concept-2')).toBeVisible();

  await preview(0).click();
  await expect(apply).toBeEnabled({ timeout: 120_000 });
  const first = await summary();
  await capture('riot-preview-01-left', 'side');
  await capture('riot-preview-01-right', 'left');
  if (verifyFlanks) {
    const left = await requireVisibleChange('riot-original-left', 'riot-preview-01-left');
    const right = await requireVisibleChange('riot-original-right', 'riot-preview-01-right');
    console.log(`High-contrast changed pixels, left ${left}, right ${right}`);
  }
  assert.equal(first.committed, baseline.committed, 'Preview modified saved project data');
  assert.notEqual(first.image, baseline.image, 'Preview did not repaint the 3D texture');
  assert.deepEqual([first.width, first.height], [baseline.width, baseline.height]);
  await cancel.click();
  await expect.poll(summary).toEqual(baseline);

  await preview(1).click();
  await expect(apply).toBeEnabled({ timeout: 120_000 });
  const second = await summary();
  assert.notEqual(second.image, first.image);
  await capture('riot-preview-02', 'front-quarter');
  await apply.click();
  await expect(apply).toBeDisabled();
  const applied = await summary();
  assert.notEqual(applied.committed, baseline.committed);
  assert.equal(applied.image, second.image, 'Apply must retain the exact preview pixels');
  await capture('riot-applied-02', 'front-quarter');
  await capture('riot-applied-rear', 'rear');
  if (screenshotDir || verifyFlanks) {
    assert.deepEqual(screenshots.get('riot-applied-02'), screenshots.get('riot-preview-02'));
  }

  if (verifyFlanks) {
    await page.getByRole('button', { name: 'More export formats', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Save Livery Texture (.png)', exact: true }).click(),
    ]);
    const png = await readFile((await download.path())!);
    const image = await loadImage(png);
    assert.deepEqual([image.width, image.height], [baseline.width, baseline.height]);
    if (screenshotDir) await writeFile(join(screenshotDir, 'riot-applied-texture.png'), png);
    if (verifyRiotPlates) {
      const file = files.find((path) => /\.ytd$/i.test(path))!;
      const bytes = await readFile(file);
      const dictionary = await parseRsc7BinaryArchive('riot.ytd', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const source = dictionary.textures.find((texture) => texture.name === 'car_sign_1')?.rgbaPixels;
      assert.ok(source);
      const canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const result = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (const [top, bottom] of [[1400, 1610], [1680, 1910]]) {
        for (let y = top; y < bottom; y++) {
          const offset = (y * canvas.width + 910) * 4;
          assert.deepEqual(result.subarray(offset, offset + 1020 * 4), source.subarray(offset, offset + 1020 * 4), `Original plate byte changed in exported row ${y}`);
        }
      }
      console.log('Both original plate regions are pixel-identical in the exported PNG.');
    }
  }
  if (verifyNative) {
    await page.getByTestId('open-ready-paint-export').click();
    const button = page.getByTestId('export-ready-paint-zip');
    await expect(button).toBeEnabled();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 150_000 }),
      button.click(),
    ]);
    const zip = await readFile((await download.path())!);
    const exported = unzipSync(zip);
    const report = JSON.parse(strFromU8(exported['validation-report.json']));
    assert.equal(report.independentReader.status, 'passed');
    assert.equal(report.textures.length, 1);
    for (const file of files.filter((path) => /\.yft$/i.test(path))) {
      const name = file.split(/[\\/]/).at(-1)!;
      assert.deepEqual(exported[name], new Uint8Array(await readFile(file)));
    }
    assert.ok(report.textures.every((texture: { dictionary: string }) => exported[texture.dictionary]?.length));
    if (screenshotDir) await writeFile(join(screenshotDir, 'riot-native-export.zip'), zip);
    console.log('Native YTD reopened by CodeWalker.Core. Supplied YFT bytes are unchanged.');
  }

  await preview(2).click();
  await expect(cancel).toBeEnabled({ timeout: 120_000 });
  await capture('riot-preview-03', 'side');
  await cancel.click();
  await expect.poll(summary).toEqual(applied);
  await preview(0).click();
  await expect(cancel).toBeEnabled({ timeout: 120_000 });
  await tab('Model').click();
  await tab('Livery').click();
  await expect(apply).toBeDisabled();
  await expect.poll(summary).toEqual(applied);
  assert.deepEqual(await fingerprint(), original, 'Geometry, authored UVs, or imported archives changed');
  await preview(0).click();
  await expect(apply).toBeEnabled({ timeout: 120_000 });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: /New Scene \(Default Cube\)/ }).click();
  await expect(panel.getByRole('button', { name: /Import vehicle/ })).toBeVisible();
  await expect(apply).toBeDisabled();
  await expect(page.getByTestId('livery-v1-concept-0')).toHaveCount(0);
  assert.deepEqual(await fileHashes(), originalHashes);
  assert.deepEqual(errors, []);
  console.log('Verified native import, three view captures, recognition and manual editing, three concepts, and reversible Preview / Apply / Cancel.');
} finally {
  await browser.close();
}
