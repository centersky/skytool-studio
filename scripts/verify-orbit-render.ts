import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 120000 }), inputs = process.argv.slice(2);
if (!inputs.some(file => /\.yft$/i.test(file))) throw new Error('Supply actual YFT and optional original YTD.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/orbit-render-verification', path.basename(inputs[0], '.yft'));
await mkdir(destination, { recursive: true });
const hashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const originals = await hashes(), errors: string[] = [], warnings: string[] = [];
let stage = 'import';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    const text = message.text();
    if (/Shader Error|GL_INVALID|Feedback loop|CONTEXT_LOST/i.test(text)) errors.push(`${stage}: ${text}`);
    else if (/WebGLProgram|WebGLRenderer/i.test(text)) warnings.push(text);
  });
  // Test-only response injection selects the actual interactive graphics path.
  // Production has no debug API and no added driver/browser feature switches.
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const original = /const isHeadless =\s*navigator.webdriver \|\| \/HeadlessChrome\/i.test\(navigator.userAgent\);/;
    assert.match(body, original); body = body.replace(original, 'const isHeadless = false;');
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}\nglobalThis.__orbitRender={renderer,scene,camera,controls:orbitControls,nodes:()=>nodesRef.current,pose:(angle,height)=>{cameraPresetTransitionRef.current=false;orbitControls.enableDamping=false;camera.position.set(Math.cos(angle)*4.5,height,Math.sin(angle)*4.5);orbitControls.target.set(0,.5,0);orbitControls.update();dirtyFramesRef.current=3;}};`);
    await route.fulfill({ response, body });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app'); await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 }); await expect(page.getByTestId('cancel-import')).toBeHidden();
  const pose = async (angle: number, height: number) => {
    await page.evaluate(({ angle, height }) => (globalThis as any).__orbitRender.pose(angle, height), { angle, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const state = () => page.evaluate(() => {
    const api = (globalThis as any).__orbitRender, nodes = api.nodes(), meshes = [...nodes.partMeshes.values()].flat() as any[];
    const glass = meshes.filter(mesh => mesh.userData.authoredShader === 'vehicle_vehglass.sps').map(mesh => ({
      part: mesh.userData.partId, target: mesh.userData.diffuseTextureName || null, texture: mesh.material.map?.userData?.name || null,
      transmission: mesh.material.transmission, opacity: mesh.material.opacity, single: mesh.material.forceSinglePass,
      cast: mesh.castShadow, receive: mesh.receiveShadow, depthWrite: mesh.material.depthWrite,
    }));
    const masks = meshes.filter(mesh => ['vehicle_lightsemissive.sps', 'vehicle_interior2.sps'].includes(mesh.userData.authoredShader)).map(mesh => ({ part: mesh.userData.partId, alphaTest: mesh.material.alphaTest }));
    return { glass, masks, shadows: api.renderer.shadowMap.enabled, aa: api.renderer.getContext().getContextAttributes().antialias, error: api.renderer.getContext().getError() };
  });
  await expect.poll(async () => (await state()).glass.length).toBeGreaterThan(0);
  const initial = await state(); assert.ok(initial.shadows && initial.aa, 'Interactive shadows/MSAA must be enabled');
  assert.ok(initial.glass.every(glass => glass.transmission === 0 && glass.single && !glass.cast && !glass.receive && !glass.depthWrite));
  assert.ok(initial.masks.length && initial.masks.every(mask => mask.alphaTest > 0)); assert.equal(initial.error, 0);
  const fingerprint = () => page.evaluate(() => {
    const api = (globalThis as any).__orbitRender, result: Record<string, number> = {}, seen = new Set();
    const hash = (array: ArrayBufferView) => { const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength); let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return value >>> 0; };
    for (const meshes of api.nodes().partMeshes.values()) for (const mesh of meshes) {
      for (const attribute of ['position', 'normal', 'uv', 'uv2']) if (mesh.geometry.getAttribute(attribute)) result[`${mesh.userData.partId}:${attribute}`] = hash(mesh.geometry.getAttribute(attribute).array);
      if (mesh.geometry.index) result[`${mesh.userData.partId}:indices`] = hash(mesh.geometry.index.array);
      const map = mesh.material.map; if (!map?.image || seen.has(map.uuid)) continue; seen.add(map.uuid);
      const canvas = document.createElement('canvas'); canvas.width = map.image.width; canvas.height = map.image.height;
      canvas.getContext('2d')!.drawImage(map.image, 0, 0);
      result[`texture:${map.userData.name || map.uuid}`] = hash(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data);
    }
    return result;
  });
  const before = await fingerprint(); await pose(1.2, 1.7);
  stage = 'orbit';
  const pixels = () => page.evaluate(() => (globalThis as any).__orbitRender.renderer.domElement.toDataURL('image/png'));
  const reference = await pixels();
  for (const height of [1.7, .5, -.6]) for (let index = 0; index < 24; index++) await pose(index * Math.PI / 12, height);
  await pose(1.2, 1.7); assert.equal(await pixels(), reference, 'Returning to the same pose changed a static rendered image');
  await page.getByTestId('three-viewport-canvas').screenshot({ path: path.join(destination, 'glass-after-orbit.png') });
  stage = 'shading';
  await page.getByRole('button', { name: 'Solid', exact: true }).click(); await page.getByRole('button', { name: 'Rendered', exact: true }).click();
  await expect.poll(async () => (await state()).glass.every(glass => glass.transmission === 0 && glass.single && !glass.cast)).toBe(true);
  await page.getByTestId('toggle-emergency-lights').click(); const editor = page.getByRole('region', { name: 'Emergency Lights editor' });
  stage = 'lights';
  const toggle = editor.getByTestId('toggle-emergency-playback'); await expect(toggle).toBeEnabled();
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady'); await toggle.click();
  for (let index = 0; index < 12; index++) await pose(index * Math.PI / 6, 1.5);
  await pose(1.2, 1.7); await page.getByTestId('three-viewport-canvas').screenshot({ path: path.join(destination, 'lights-after-orbit.png') });
  await toggle.click(); await editor.getByRole('button', { name: 'Close Emergency Lights' }).click();
  await expect.poll(fingerprint).toEqual(before); assert.deepEqual(await hashes(), originals);
  assert.equal((await state()).error, 0); assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, actualFiles: inputs, interactiveGraphics: initial,
    orbitPositions: 84, samePosePixelsIdentical: true, materialResets: true, geometryUvsPixelsPreserved: true, sourceFilesPreserved: true,
    lightsPreview: true, errors, warnings, externalRuntime: 'not_run' }, null, 2));
  console.log(`Verified full-quality orbit, thin glass, masked lights and unchanged geometry/UV/pixels: ${destination}`);
} catch (error) {
  for (const page of browser.contexts().flatMap(context => context.pages())) await writeFile(path.join(destination, 'diagnostic-errors.json'), JSON.stringify({ stage, errors, warnings, graphics: await page.evaluate(() => { const api = (globalThis as any).__orbitRender; return api ? { error: api.renderer.getContext().getError() } : null; }) }, null, 2));
  for (const [index, page] of browser.contexts().flatMap(context => context.pages()).entries()) await page.screenshot({ path: path.join(destination, `failure-${index}.png`) });
  throw error;
} finally { await browser.close(); }
