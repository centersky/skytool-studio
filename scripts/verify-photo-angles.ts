import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { loadImage } from '@napi-rs/canvas';

const expect = baseExpect.configure({ timeout: 120000 }), inputs = process.argv.slice(2);
assert.ok(inputs.some(file => /\.yft$/i.test(file)), 'Supply actual YFT and original YTD files.');
const directory = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/photo-angle-verification'); await mkdir(directory, { recursive: true });
const hashFiles = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const sourceHashes = await hashFiles(), errors: string[] = [], results: unknown[] = [];
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: .8 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    body = body.replace(/const isHeadless =\s*navigator.webdriver \|\| \/HeadlessChrome\/i.test\(navigator.userAgent\);/, 'const isHeadless = false;');
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}globalThis.__photoAngles={THREE,renderer,scene,camera,controls:orbitControls,nodes:()=>nodesRef.current,stage:()=>photoStageRef.current,ready:()=>photoTextureDecodeReadyRef.current,dirty:()=>{dirtyFramesRef.current=2;}};`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 });
  await expect.poll(() => page.evaluate(() => !!(globalThis as any).__photoAngles?.nodes() && (globalThis as any).__photoAngles.ready()), { timeout: 300000 }).toBe(true);
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  const state = () => page.evaluate(() => {
    const { nodes, camera, controls } = (globalThis as any).__photoAngles, arrays: Record<string, number> = {};
    const hash = (data: any) => { let hash = 2166136261; for (const byte of new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) hash = Math.imul(hash ^ byte, 16777619); return hash >>> 0; };
    for (const [id, meshes] of nodes().partMeshes) for (const [i, mesh] of meshes.entries()) {
      for (const [key, attribute] of Object.entries(mesh.geometry.attributes)) arrays[`${id}:${i}:${key}`] = hash((attribute as any).array);
      if (mesh.geometry.index) arrays[`${id}:${i}:index`] = hash(mesh.geometry.index.array);
    }
    return { arrays, camera: camera.toJSON().object, target: controls.target.toArray() };
  });
  await settle(); const editor = await state(); await page.getByTestId('toggle-photoshooting').click();
  const panel = page.getByRole('region', { name: 'Photoshooting studio' }); await expect(panel).toBeVisible(); await settle();
  await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('hd');
  const audit = () => page.evaluate(async () => {
    const { THREE, nodes, stage, camera } = (globalThis as any).__photoAngles;
    const modulePath = '/src/three/photoStageVisibility.ts', { withPhotoStageView } = await import(modulePath);
    const vehicles: any[] = [], bounds = new THREE.Box3();
    for (const meshes of nodes().partMeshes.values()) for (const mesh of meshes) {
      let visible = true; for (let parent = mesh; parent; parent = parent.parent) if (!parent.visible) visible = false;
      if (visible) { vehicles.push(mesh); if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox(); bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)); }
    }
    const center = bounds.getCenter(new THREE.Vector3()); stage().group.updateMatrixWorld(true);
    return withPhotoStageView(stage().group, camera, center, () => {
      const room: any[] = [], hidden: string[] = [], blockers: string[] = []; let samples = 0;
      stage().group.traverseVisible((object: any) => { if (object.isMesh) room.push(object); });
      stage().group.traverse((object: any) => { if (object.userData.photoCutaway && !object.visible) hidden.push(object.name); });
      const ray = new THREE.Raycaster();
      for (let x = -8; x <= 8; x++) for (let y = -6; y <= 6; y++) {
        ray.setFromCamera(new THREE.Vector2(x / 10, y / 10), camera);
        const vehicle = ray.intersectObjects(vehicles, false)[0]; if (!vehicle) continue; samples++;
        const blocker = ray.intersectObjects(room, false).find((hit: any) => hit.distance < vehicle.distance - .005);
        if (blocker) blockers.push(blocker.object.name);
      }
      return { samples, blockers: [...new Set(blockers)], hidden, fov: camera.fov, camera: camera.position.toArray() };
    });
  });
  for (const background of ['garage', 'studio']) {
    await panel.getByRole('combobox', { name: 'Photo background' }).selectOption(background); await settle();
    for (const name of ['Front ¾', 'Rear ¾', 'Front left ¾', 'Rear left ¾', 'Front', 'Rear', 'Right side', 'Left side']) {
      await panel.getByRole('button', { name, exact: true }).click(); await settle();
      const result = await audit(); assert.ok(result.samples > 5, `${name}: no actual vehicle samples`); assert.deepEqual(result.blockers, [], `${background}/${name}: room blocks original geometry`);
      assert.equal(result.fov, 32); results.push({ background, name, ...result });
      await page.screenshot({ path: path.join(directory, `${background}-${name.replace(/[^A-Za-z]+/g, '-').toLowerCase()}.png`) });
      console.log(`${background}/${name}: ${result.samples} original vehicle rays, no foreground room obstruction.`);
    }
  }
  await panel.getByRole('combobox', { name: 'Photo background' }).selectOption('garage');
  for (const aspect of ['landscape', 'square', 'portrait']) {
    await panel.getByRole('combobox', { name: 'Photo aspect' }).selectOption(aspect);
    await panel.getByRole('button', { name: 'Rear', exact: true }).click(); await settle();
    const result = await audit(); assert.deepEqual(result.blockers, []); assert.ok(result.samples > 5); results.push({ aspect, ...result });
    if (aspect === 'square') continue;
    const download = page.waitForEvent('download'); await panel.getByRole('button', { name: 'Capture PNG', exact: true }).click();
    const file = path.join(directory, `rear-${aspect}-hd.png`); await (await download).saveAs(file);
    const png = await loadImage(file); assert.equal(png.width, aspect === 'portrait' ? 1440 : 1920); assert.equal(png.height, aspect === 'portrait' ? 1920 : 1080);
  }
  await settle(); await page.waitForTimeout(500);
  const frames = () => page.evaluate(() => (globalThis as any).__photoAngles.renderer.info.render.frame);
  const settled = await frames(); await page.waitForTimeout(600); assert.equal(await frames(), settled);
  await panel.getByRole('button', { name: 'Close Photoshooting', exact: true }).click(); await settle();
  assert.deepEqual(await state(), editor, 'Photo session changed vehicle buffers or editor camera');
  assert.deepEqual(await hashFiles(), sourceHashes); assert.deepEqual(errors, []);
  await writeFile(path.join(directory, 'report.json'), JSON.stringify({ passed: true, results, sourceHashes, buffersAndEditorRestored: true, idleSettles: true, errors, renderer: 'headless Edge D3D11', Cycles: 'separate verification' }, null, 2));
} catch (error) {
  for (const page of browser.contexts().flatMap(context => context.pages())) await page.screenshot({ path: path.join(directory, 'failure.png') });
  await writeFile(path.join(directory, 'failure.json'), JSON.stringify({ error: String(error), results, errors }, null, 2)); throw error;
} finally { await browser.close(); }
