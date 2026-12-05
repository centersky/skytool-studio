import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, expect, type Page } from '@playwright/test';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';

const [modelPath, assetPath, replacementArg] = process.argv.slice(2);
const texturePath = assetPath && !/\.(yft|ydr)$/i.test(assetPath) ? assetPath : undefined;
const replacementPath = replacementArg || (assetPath && /\.(yft|ydr)$/i.test(assetPath) ? assetPath : undefined);
if (!modelPath) throw new Error('Usage: npm run verify:import -- path/to/vehicle.yft [path/to/vehicle.ytd]');
const file = await readFile(modelPath);
const model = await parseUploadedVehicleBuffer(path.basename(modelPath), file.buffer.slice(file.byteOffset, file.byteOffset+file.byteLength));
const replacementFile = replacementPath ? await readFile(replacementPath) : null;
const replacement = replacementFile && replacementPath ? await parseUploadedVehicleBuffer(path.basename(replacementPath), replacementFile.buffer.slice(replacementFile.byteOffset, replacementFile.byteOffset + replacementFile.byteLength)) : null;
assert.equal(model.extractionMode, 'RSC7_EXACT_GEOMETRY', 'Use a real imported vehicle, not a procedural reconstruction');
const expectedTargets = model.uvLayoutAnalysis!.paintableTextureTargets!.map((target) => target.textureName).sort();
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/browser-verification');
const dictionaryFile = texturePath ? await readFile(texturePath) : null;
const dictionary = dictionaryFile && texturePath ? await parseRsc7BinaryArchive(path.basename(texturePath), dictionaryFile.buffer.slice(dictionaryFile.byteOffset, dictionaryFile.byteOffset + dictionaryFile.byteLength)) : null;
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors: string[] = [];
const reports: unknown[] = [];
let completed = false;
const newPage = async (url = process.env.STUDIO_URL || 'http://localhost:3000/app') => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // 4K texture uploads/PNG readbacks on SwiftShader can outlast ordinary UI waits.
  // The explicit 3-second interaction during parsing below stays unchanged.
  page.setDefaultTimeout(90000);
  await page.addInitScript('globalThis.__name = (target) => target;');
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  await page.addInitScript(() => {
    const state = { ticks: 0 };
    (window as unknown as { importHeartbeat: typeof state }).importHeartbeat = state;
    setInterval(() => state.ticks++, 50);
  });
  await page.goto(url);
  await expect(page.getByTestId('studio-status')).toBeVisible();
  // Complete the initial software-WebGL frame before measuring import interaction.
  // Shader/context startup is independent of the worker job and the real user file chooser.
  await page.screenshot();
  return page;
};
const heartbeat = (page: Page) => page.evaluate(() => (window as unknown as { importHeartbeat: { ticks: number } }).importHeartbeat.ticks);
const verifyGeometry = async (page: Page, expected = model) => {
  const footer = (await page.locator('footer').innerText()).replace(/[\s,]/g, '');
  assert.ok(footer.includes(`Objects:${expected.parts.length}/${expected.parts.length}`), 'Imported scene has the wrong part count');
  assert.ok(footer.includes(`Verts:${expected.parts.reduce((sum,part) => sum+part.vertexCount,0)}`), 'Imported scene lost vertices');
};

const verifyTargets = async (page: Page) => {
  await expect(page.getByTestId('livery-texture-target')).toBeVisible();
  const names = await page.getByTestId('livery-texture-target').locator('option').allTextContents();
  assert.deepEqual(names.sort(), expectedTargets, 'Texture import changed authored livery/non-livery classification');
};

async function waitForVehicleFrame(page: Page) {
  await expect.poll(() => page.getByTestId('three-viewport-canvas').locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const gl = canvas.getContext('webgl2');
    if (!gl || gl.isContextLost() || gl.getParameter(gl.FRAMEBUFFER_BINDING)) return 0;
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    if (!width || !height) return 0;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const colors = new Set<string>();
    for (let row = 1; row < 24; row++) for (let col = 1; col < 32; col++) {
      const offset = (Math.floor(row * height / 24) * width + Math.floor(col * width / 32)) * 4;
      colors.add(`${pixels[offset]},${pixels[offset+1]},${pixels[offset+2]}`);
    }
    return colors.size;
  }), { timeout: 90000, message: '3D viewport must present a rendered vehicle frame after import/resize, not an empty clear buffer' }).toBeGreaterThan(32);
}

async function verifyColorPreview() {
  const page = await newPage(process.env.COLOR_PREVIEW_URL || process.env.STUDIO_URL || 'http://localhost:3000/app');
  const comparison = await page.evaluate(async () => {
    const threePath = performance.getEntriesByType('resource').find((entry) => new URL(entry.name).pathname.endsWith('/deps/three.js'))?.name || '/node_modules/.vite/deps/three.js';
    const configPath = '/src/three/textureMaterials.ts';
    const THREE = await import(threePath);
    const { configureVehicleColorPreview } = await import(configPath);
    const colors = [[0,30,225], [245,220,0], [240,25,35], [0,170,200], [128,128,128]];
    const texture = new THREE.DataTexture(new Uint8Array(colors.flatMap((color) => [...color,255])), colors.length, 1);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer:true });
    renderer.setPixelRatio(1);
    renderer.setSize(colors.length*16,16);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1,1,1,-1,0.1,10);
    camera.position.z = 1;
    const geometry = new THREE.PlaneGeometry(2,2);
    const material = new THREE.MeshBasicMaterial({map:texture});
    scene.add(new THREE.Mesh(geometry, material));
    const sample = () => {
      renderer.render(scene,camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(colors.length*16*16*4);
      gl.readPixels(0,0,colors.length*16,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const output = colors.map((_,index) => [...pixels.slice((8*colors.length*16+index*16+8)*4,(8*colors.length*16+index*16+8)*4+3)]);
      const error = Math.sqrt(output.reduce((sum,color,index) => sum+color.reduce((channelSum,value,c) => channelSum+(value-colors[index][c])**2,0),0)/(colors.length*3));
      return { output, error };
    };
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    const previous = sample();
    configureVehicleColorPreview(renderer);
    const current = sample();
    texture.dispose(); material.dispose(); geometry.dispose(); renderer.dispose();
    return { source:colors, previous, current };
  });
  assert.ok(comparison.current.error < comparison.previous.error, 'Color preview increased the source RGB error');
  reports.push({ scenario:'GPU color-chart comparison against source sRGB pixels', ...comparison });
  console.log(`Source-color RGB error reduced from ${comparison.previous.error.toFixed(2)} to ${comparison.current.error.toFixed(2)}.`);
  await page.close();
}

async function exportLiveryHash(page: Page, label: string, size: { width: number; height: number }) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout:90000 }),
    page.getByRole('button', { name:'Export Livery PNG',exact:true }).click(),
  ]);
  const file = path.join(destination, `livery-${label}.png`);
  await download.saveAs(file);
  const bytes = await readFile(file);
  assert.equal(bytes.readUInt32BE(16),size.width);
  assert.equal(bytes.readUInt32BE(20),size.height);
  return createHash('sha256').update(bytes).digest('hex');
}

try {
  if (process.env.VERIFY_SKIP_COLOR !== '1') await verifyColorPreview();
  const page = await newPage();
  let workers = 0;
  page.on('worker', () => workers++);
  const ticks = await heartbeat(page);
  const started = performance.now();
  await page.locator('input[type=file]').first().setInputFiles(path.resolve(modelPath));
  await expect(page.getByTestId('cancel-import')).toBeVisible();
  // This real interaction must work while parsing, before the model has committed.
  await page.getByRole('button', { name: 'UV Template', exact: true }).click({ timeout: 3000 });
  await expect(page.getByTestId('studio-status')).toContainText(`Model Loaded (${path.basename(modelPath)})`, { timeout: 30000 });
  const durationMs = Math.round(performance.now()-started);
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  await verifyGeometry(page);
  await verifyTargets(page);
  await waitForVehicleFrame(page);
  assert.ok(workers > 0, 'Import ran on the main thread');
  assert.ok(await heartbeat(page) > ticks+2, 'UI timers stopped while the import was running');
  await expect(page.getByTestId('uv-editor-2d-canvas')).toBeVisible();
  await page.screenshot({ path: path.join(destination, 'model-import.png') });
  reports.push({ scenario: 'YFT import, responsive UI and UV editor', durationMs, parts: model.parts.length, workers });
  console.log(`YFT imported in ${durationMs} ms; UI interaction and ${model.parts.length} scene parts verified.`);

  if (texturePath) {
    const textureStarted = performance.now();
    await page.locator('input[type=file]').first().setInputFiles(path.resolve(texturePath));
    await expect(page.getByTestId('studio-status')).toContainText('Applied Live Livery', { timeout: 30000 });
    await expect(page.getByTestId('cancel-import')).toBeHidden();
    await verifyTargets(page);
    const target = await page.getByTestId('livery-texture-target').inputValue();
    const sourceTexture = dictionary!.textures.find((texture) => texture.name.toLowerCase() === target.toLowerCase());
    assert.ok(sourceTexture, 'Selected target must resolve to an actual dictionary texture');
    const dimensions = `${sourceTexture.width}x${sourceTexture.height}`;
    await expect(page.getByTestId('tpl-res-original')).toContainText(`${sourceTexture.width} x ${sourceTexture.height}`);
    await page.getByRole('button', { name: 'Existing livery', exact: true }).click();
    const originalLivery = await page.getByRole('img', { name: `${target} existing livery`, exact: true }).getAttribute('src');
    assert.ok(originalLivery?.startsWith('data:image/'), 'Existing livery preview is missing');
    await page.getByRole('button', { name: 'Template', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout:90000 }),
      page.getByTestId('btn-export-template-png').click(),
    ]);
    await download.saveAs(path.join(destination, download.suggestedFilename()));
    assert.ok(download.suggestedFilename().endsWith(`${dimensions}.png`));
    const png = await readFile(path.join(destination, download.suggestedFilename()));
    assert.equal(png.readUInt32BE(16), sourceTexture.width);
    assert.equal(png.readUInt32BE(20), sourceTexture.height);
    assert.ok(download.suggestedFilename().includes(`_${target}_uv_template_white_`));
    await page.getByRole('button', { name: 'Existing livery', exact: true }).click();
    assert.equal(await page.getByRole('img', { name: `${target} existing livery`, exact: true }).getAttribute('src'), originalLivery, 'Template export replaced the existing livery');
    await page.getByRole('button', { name: 'Template', exact: true }).click();
    await page.screenshot({ path: path.join(destination, 'textured-model-and-uv.png') });
    reports.push({ scenario: 'YTD import and original-resolution template download', durationMs: Math.round(performance.now()-textureStarted), filename: download.suggestedFilename() });
    console.log(`YTD texture, 3D preview and ${dimensions} template download verified.`);
    const baseline = await exportLiveryHash(page,'before-selection',sourceTexture);
    const slots = page.getByRole('combobox',{name:'Live Livery Template',exact:true});
    const options = await slots.locator('option').evaluateAll((elements) => elements.map((element) => ({ value: (element as HTMLOptionElement).value, text: element.textContent || '' })));
    const equipment = options.find((option) => dictionary!.textures.some((texture) => option.text.startsWith(`${texture.name} `) && !expectedTargets.includes(texture.name)))?.value;
    if (equipment) {
      await slots.selectOption(equipment);
      await expect(page.getByTestId('studio-status')).toContainText('Inspecting texture');
      assert.equal(await page.getByTestId('livery-texture-target').inputValue(), target);
      assert.equal(await exportLiveryHash(page,'after-equipment-selection',sourceTexture),baseline,'Selecting equipment changed the body livery pixels');
    }
    if (expectedTargets.length > 1) {
      const other = expectedTargets.find((name) => name !== target)!;
      await page.getByTestId('livery-texture-target').selectOption(other);
      await page.getByTestId('livery-texture-target').selectOption(target);
      await expect(page.getByTestId('studio-status')).toContainText(`Activated livery texture "${target}"`);
      assert.equal(await exportLiveryHash(page,'after-target-switch',sourceTexture),baseline,'Switching texture domains moved another image onto the body');
    }
    reports.push({scenario:'Equipment inspection and livery target switching preserve exact body texture pixels', result:'passed',sha256:baseline});
    console.log('Equipment selection and livery target switching preserved the original body texture.');

  }
  await page.locator('input[type=file]').first().setInputFiles({ name: 'invalid-reference.yft', mimeType: 'application/octet-stream', buffer: Buffer.from('Unsupported vehicle resource') });
  await expect(page.getByTestId('studio-status')).toContainText('Import failed');
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  await verifyGeometry(page);
  await verifyTargets(page);
  reports.push({ scenario: 'Rejected import preserves the previous actual vehicle', result: 'passed' });
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await expect(page.getByTestId('uv-editor-2d-canvas')).toBeHidden();
  await waitForVehicleFrame(page);
  await page.screenshot({ path: path.join(destination, 'vehicle-full-view.png') });
  if (texturePath && process.env.VERIFY_CAPTURE_VIEWS === '1') {
    for (const [name, file] of [['Right Orthographic', 'vehicle-side.png'], ['Top Orthographic', 'vehicle-roof.png']] as const) {
      await page.getByRole('button', { name: 'View', exact: true }).first().click();
      await page.getByRole('button', { name: new RegExp(name) }).click();
      // Let the existing camera transition settle before documenting texture placement.
      await page.waitForTimeout(1500);
      await waitForVehicleFrame(page);
      await page.screenshot({ path: path.join(destination, file) });
    }
    reports.push({ scenario: 'Authored material UV mapping documented from side and roof views', files: ['vehicle-side.png', 'vehicle-roof.png'] });
  }
  if (replacement && replacementPath) {
    await page.locator('input[type=file]').first().setInputFiles(path.resolve(replacementPath));
    await expect(page.getByTestId('studio-status')).toContainText(`Model Loaded (${path.basename(replacementPath)})`, { timeout: 30000 });
    await expect(page.getByTestId('cancel-import')).toBeHidden();
    await verifyGeometry(page, replacement);
    await page.getByTestId('topbar-uv-template-maker-btn').click();
    const replacementTargets = replacement.uvLayoutAnalysis!.paintableTextureTargets!.map((target) => target.textureName).sort();
    assert.deepEqual((await page.getByTestId('livery-texture-target').locator('option').allTextContents()).sort(), replacementTargets);
    await expect(page.getByRole('button', { name: 'Existing livery', exact: true })).toBeDisabled();
    await page.getByTestId('topbar-uv-template-maker-btn').click();
    await waitForVehicleFrame(page);
    await page.screenshot({ path: path.join(destination, 'replacement-vehicle.png') });
    reports.push({ scenario: 'Different actual vehicle replaces geometry without retaining previous UV targets or textures', file: replacementPath, parts: replacement.parts.length, result: 'passed' });
  }
  await page.close();

  const cancelled = await newPage();
  let releaseWorker!: () => void;
  const workerGate = new Promise<void>((resolve) => { releaseWorker = resolve; });
  // Hold the worker fetch so cancellation is tested while a job is guaranteed
  // to be pending, instead of racing the successfully completed model import.
  await cancelled.route(/vehicleImport\.worker/, async (route) => {
    await workerGate;
    await route.continue().catch(() => {}); // Terminating the worker aborts its fetch.
  });
  try {
    await cancelled.locator('input[type=file]').first().setInputFiles(path.resolve(modelPath));
    await expect(cancelled.getByTestId('cancel-import')).toBeVisible();
    await cancelled.getByTestId('cancel-import').click();
  } finally {
    releaseWorker();
  }
  await expect(cancelled.getByTestId('studio-status')).toHaveText('Import cancelled');
  await expect(cancelled.getByTestId('cancel-import')).toBeHidden();
  await cancelled.waitForTimeout(500);
  await expect(cancelled.locator('footer')).toContainText('Objects: 1/1');
  reports.push({ scenario: 'Cancelled import keeps the previous scene', result: 'passed' });
  await cancelled.close();

  if (texturePath) {
    const batch = await newPage();
    // Open the UV panel before loading the model so the software GPU does not
    // queue a full-width 3D render just to resize it immediately afterwards.
    await batch.getByTestId('topbar-uv-template-maker-btn').click();
    const batchStarted = performance.now();
    await batch.locator('input[type=file]').first().setInputFiles([path.resolve(modelPath), path.resolve(texturePath)]);
    await expect(batch.getByTestId('studio-status')).toContainText('Applied Live Livery', { timeout: 30000 });
    await expect(batch.getByTestId('cancel-import')).toBeHidden();
    await verifyGeometry(batch);
    await verifyTargets(batch);
    await batch.screenshot({ path: path.join(destination, 'batch-import.png') });
    reports.push({ scenario: 'YFT + YTD in one upload', durationMs: Math.round(performance.now()-batchStarted), result: 'passed' });
    await batch.close();
  }
  assert.deepEqual(errors, [], 'Browser reported an uncaught application error');
  completed = true;
  console.log('Cancellation, batch upload and browser error checks passed.');
} finally {
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ url:process.env.STUDIO_URL || 'http://localhost:3000/app', completed, reports, errors }, null, 2));
  await browser.close();
}
