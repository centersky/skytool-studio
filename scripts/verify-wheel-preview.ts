import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 120000 });
const inputs = process.argv.slice(2); if (!inputs.some(file => /\.yft$/i.test(file))) throw new Error('Supply actual YFT and optional YTD.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/wheel-preview', path.basename(inputs[0], '.yft'));
await mkdir(destination, { recursive: true });
const hashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const originals = await hashes(), errors: string[] = [];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: { width: 1480, height: 960 }, deviceScaleFactor: .65 });
  page.setDefaultTimeout(120000); await page.addInitScript('globalThis.__name = target => target;');
  await page.routeWebSocket('**', () => {}); page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__wheelVerification = { nodes:()=>nodesRef.current, parts:()=>stateRef.current.parts };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 });
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  const snapshot = () => page.evaluate(() => {
    const api = (globalThis as any).__wheelVerification, nodes = api.nodes(), parts = api.parts() as any[];
    return parts.map(part => ({ id: part.id, wheel: part.category === 'wheel' || part.boneName.toLowerCase().startsWith('wheel_'),
      authoredVisibility: part.visible, visible: nodes.partGroups.get(part.id).visible, meshes: nodes.partMeshes.get(part.id).map((mesh: any) => ({
        shader: mesh.userData.authoredShader, target: mesh.userData.diffuseTextureName || null, color: mesh.material.color.getHexString(),
        roughness: mesh.material.roughness, texture: mesh.material.map?.userData?.name || null, geometry: mesh.geometry.uuid,
      })) }));
  });
  const normal = await snapshot(), wheels = normal.filter(part => part.wheel);
  assert.ok(wheels.length >= 4); assert.ok(wheels.every(part => part.visible));
  const tires = wheels.flatMap(part => part.meshes).filter(mesh => mesh.shader === 'vehicle_tire.sps');
  assert.ok(tires.length);
  for (const tire of tires) {
    if (tire.texture) { assert.equal(tire.texture, tire.target?.toLowerCase()); assert.equal(tire.color, 'ffffff'); }
    else { assert.equal(tire.color, '1c1c1c'); assert.ok(tire.roughness >= .8); }
  }
  await page.getByTitle('Right Orthographic View (X)', { exact: true }).click();
  await page.screenshot({ path: path.join(destination, 'normal.png') });
  const control = page.getByRole('combobox', { name: 'Wheel display', exact: true });
  await control.selectOption('hidden');
  await expect.poll(async () => (await snapshot()).filter(part => part.wheel).every(part => !part.visible)).toBe(true);
  const hidden = await snapshot();
  assert.deepEqual(hidden.filter(part => !part.wheel), normal.filter(part => !part.wheel));
  assert.deepEqual(hidden.map(({ visible, ...part }) => part), normal.map(({ visible, ...part }) => part));
  await page.screenshot({ path: path.join(destination, 'hidden.png') });
  await control.selectOption('normal'); await expect.poll(snapshot).toEqual(normal);
  assert.deepEqual(await hashes(), originals); assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, inputs, tires, wheelParts: wheels.length, hiddenRestored: true,
    bodyUnchanged: true, originalFilesUnchanged: true, browserErrors: errors, runtime: 'browser_only' }, null, 2));
  console.log(`Verified actual wheel material bindings and Normal/Hidden restoration: ${destination}`);
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap(context => context.pages()).entries()) await page.screenshot({ path: path.join(destination, `failure-${index}.png`) });
  throw error;
} finally { await browser.close(); }
