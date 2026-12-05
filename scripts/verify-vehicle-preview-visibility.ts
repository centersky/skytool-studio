import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { chromium, expect as baseExpect } from '@playwright/test';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { isVehicleDecalShader } from '../src/utils/vehicleTextureAlpha.ts';

const expect = baseExpect.configure({ timeout: 120000 });
const [modelPath, texturePath] = process.argv.slice(2); if (!texturePath) throw new Error('Supply actual YFT and YTD files.');
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const model = await parseUploadedVehicleBuffer(path.basename(modelPath), ab(await readFile(modelPath)));
const decalNames = [...new Set(model.parts.filter(part => isVehicleDecalShader(part.authoredShader)).map(part => part.liveryTextureName || part.diffuseTextureName).filter(Boolean))] as string[];
assert.ok(decalNames.length, 'This regression needs a real authored decal layer');
const paintName = model.parts.find(part => part.isLiveryPaint && !isVehicleDecalShader(part.authoredShader))!.liveryTextureName!;
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/vehicle-preview-visibility'); await mkdir(destination, { recursive: true });
const hashFiles = async () => Promise.all([modelPath, texturePath].map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const originals = await hashFiles();
const browser = await chromium.launch({ channel: 'msedge', headless: true,
  args: [process.env.BROWSER_SOFTWARE_GPU === '1' ? '--use-angle=swiftshader' : '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1520, height: 1000 }, deviceScaleFactor: .65 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {}); page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /WebGLProgram|Shader Error|VALIDATE_STATUS/i.test(message.text())) errors.push(message.text()); });
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__visibilityVerification = { nodes:()=>nodesRef.current, playback:()=>emergencyPlaybackRef.current, bloom:()=>emergencyBloomRef.current, renderer };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles([modelPath, texturePath]);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(texturePath), { timeout: 300000 }); await expect(page.getByTestId('cancel-import')).toBeHidden();
  const alphaState = () => page.evaluate(names => {
    const api = (globalThis as any).__visibilityVerification, meshes = [...api.nodes().partMeshes.values()].flat() as any[];
    const samples = new Map();
    return meshes.filter(mesh => names.includes(mesh.userData.liveryTextureName || mesh.userData.diffuseTextureName)).map(mesh => {
      const texture = mesh.material.map;
      if (!samples.has(texture.uuid)) {
        const image = texture.image, canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d')!.drawImage(image, 0, 0);
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, image.width, image.height).data; let transparent = 0, opaqueBlack = 0;
        for (let i = 0; i < pixels.length; i += 4) { if (pixels[i + 3] < 255) transparent++; if (pixels[i + 3] === 255 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 8) opaqueBlack++; }
        samples.set(texture.uuid, { transparent, opaqueBlack, width: image.width, height: image.height });
      }
      return { part: mesh.userData.partId, blend: mesh.material.transparent, depthWrite: mesh.material.depthWrite, polygonOffset: mesh.material.polygonOffset, ...samples.get(texture.uuid) };
    });
  }, decalNames);
  const alpha = await alphaState(); assert.ok(alpha.length); assert.ok(alpha.every(mesh => mesh.blend && !mesh.depthWrite && mesh.polygonOffset && mesh.transparent > mesh.width * mesh.height * .5));
  console.log('Actual decal overlay retains transparency and alpha blending.');
  await page.screenshot({ path: path.join(destination, 'paint-restored.png') });
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await page.getByTestId('livery-texture-target').selectOption(decalNames[0]);
  await expect.poll(alphaState).toEqual(alpha);
  const downloadEvent = page.waitForEvent('download'); await page.getByRole('button', { name: 'File', exact: true }).click(); await page.getByRole('button', { name: 'Save Livery Texture (.png)', exact: true }).click();
  const download = await downloadEvent, image = await loadImage(await readFile((await download.path())!));
  const canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height).data; let exportedTransparent = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) exportedTransparent++;
  assert.equal(exportedTransparent, alpha[0].transparent, 'Livery PNG flattened the decal alpha');
  await page.getByTestId('livery-texture-target').selectOption(paintName); await expect.poll(alphaState).toEqual(alpha);
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await page.getByTestId('toggle-emergency-lights').click(); const editor = page.getByRole('region', { name: 'Emergency Lights editor' });
  const toggle = editor.getByTestId('toggle-emergency-playback'); await expect(toggle).toBeEnabled();
  const snapshot = () => page.evaluate(() => {
    const api = (globalThis as any).__visibilityVerification, controller = api.playback(); let circles = 0, glows = 0, lamps = 0; const colors: string[] = [];
    api.nodes().rootGroup.traverse((object: any) => { if (object.userData.emergencyMarker) circles++; if (object.isSprite && object.userData.emergencyDiagnostic) { glows++; colors.push(object.material.color.getHexString()); } if (object.isPointLight && object.userData.emergencyDiagnostic) lamps++; });
    const materials = controller ? [...controller.originalMaterials.keys()] as any[] : [];
    return { circles, glows, lamps, colors, bloom: !!api.bloom(), count: controller?.emitterCount || 0, levels: materials.map(material => material.emissiveIntensity), frames: api.renderer.info.render.frame as number };
  });
  assert.equal((await snapshot()).circles, 0);
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady'); await toggle.click();
  await expect.poll(async () => (await snapshot()).count).toBeGreaterThan(0);
  const steady = await snapshot(); assert.ok(steady.glows > 0 && steady.lamps > 0, 'No-META preview needs genuine mapped-color glow'); assert.equal(steady.circles, 0);
  await expect.poll(async () => (await snapshot()).bloom).toBe(true);
  assert.ok(steady.colors.some(color => color !== 'ffffff')); assert.ok(steady.levels.every(level => level > 0));
  await page.screenshot({ path: path.join(destination, 'lights-on-no-markers.png') });
  await editor.getByRole('slider', { name: 'Emergency preview brightness' }).focus(); await page.keyboard.press('End');
  await expect.poll(async () => Math.max(...(await snapshot()).levels)).toBeGreaterThan(Math.max(...steady.levels));
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('flashing');
  const phase = (await snapshot()).levels.join(','); await expect.poll(async () => (await snapshot()).levels.join(',')).not.toBe(phase);
  await toggle.click(); await expect.poll(async () => (await snapshot()).glows).toBe(0); assert.equal((await snapshot()).circles, 0);
  await expect.poll(async () => (await snapshot()).bloom).toBe(false);
  await toggle.click(); await expect.poll(async () => (await snapshot()).bloom).toBe(true);
  await toggle.click(); await expect.poll(async () => (await snapshot()).bloom).toBe(false);
  await expect.poll(alphaState).toEqual(alpha); assert.deepEqual(await hashFiles(), originals); assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, model: path.basename(modelPath), importedMeta: false, alpha, exportedTransparent,
    targetSwitchStable: true, markers: 0, actualEmitters: steady.count, glows: steady.glows, sampledColors: steady.colors, brightnessControl: true, fallbackFlashes: true, cleanStop: true,
    selectiveBloom: true, sourceFilesUnchanged: true, browserErrors: errors, externalRuntime: 'not_run' }, null, 2));
  console.log(`Verified actual alpha layers, transparent PNG, target switching and circle-free bright playback: ${destination}`);
} catch (error) { for (const [i, page] of browser.contexts().flatMap(context => context.pages()).entries()) { console.log(page.url()); await page.screenshot({ path: path.join(destination, `failure-${i}.png`) }); } throw error; }
finally { await browser.close(); }
