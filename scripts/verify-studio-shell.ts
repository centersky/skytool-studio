import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 30000 }), destination = path.resolve('.local/studio-shell');
await mkdir(destination, { recursive: true });
const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: process.cwd(), windowsHide: true,
  env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port) }, stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`, errors: string[] = [], requests: string[] = [];
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Isolated production server exited');
    try { if ((await fetch(`${url}/api/health`)).ok) { ready = true; break; } } catch { /* Wait for server. */ }
    await delay(100);
  }
  assert.ok(ready);
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: .7 });
  page.on('pageerror', error => errors.push(error.message)); page.on('request', request => requests.push(request.url()));
  await page.goto(`${url}/app`); await expect(page.getByRole('button', { name: 'Skytool menu', exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Skytool/);
  const icon = await fetch(`${url}/skytool.svg`); assert.ok(icon.ok); assert.match(await icon.text(), /<svg/);
  await page.getByRole('tab', { name: 'Materials', exact: true }).click();
  await page.getByRole('tab', { name: 'Texture Properties', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Texture Type', exact: true })).toBeVisible();
  assert.equal(await page.getByRole('option', { name: /Clouds|Voronoi/ }).count(), 0);
  assert.ok(!requests.some(request => /GLTF(?:Loader|Exporter)-/.test(request)), 'GLTF code was downloaded during startup');
  let exportedUvs: number[] = [];
  const exportGlb = async () => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('button', { name: 'Export Binary glTF (.glb)', exact: true }).click();
    const bytes = await readFile((await (await download).path())!);
    assert.equal(bytes.readUInt32LE(0), 0x46546c67); assert.equal(bytes.readUInt32LE(4), 2);
    const document = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    const primitive = document.meshes.flatMap((mesh: any) => mesh.primitives).find((item: any) => item.attributes.TEXCOORD_0 !== undefined);
    exportedUvs = [];
    if (primitive) {
      const accessor = document.accessors[primitive.attributes.TEXCOORD_0], view = document.bufferViews[accessor.bufferView];
      assert.equal(accessor.componentType, 5126);
      const start = 28 + bytes.readUInt32LE(12) + (view.byteOffset || 0) + (accessor.byteOffset || 0);
      for (let i = 0; i < accessor.count; i++) for (let axis = 0; axis < 2; axis++) exportedUvs.push(bytes.readFloatLE(start + i * (view.byteStride || 8) + axis * 4));
    }
    return document.meshes.reduce((sum: number, mesh: any) => sum + mesh.primitives.reduce((total: number, primitive: any) =>
      total + (primitive.mode === undefined || primitive.mode === 4 ? document.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3 : 0), 0), 0);
  };
  assert.equal(await exportGlb(), 12, 'Cube GLB must contain its 12 actual triangles');
  assert.ok(requests.some(request => /GLTFExporter-/.test(request))); assert.ok(!requests.some(request => /GLTFLoader-/.test(request)));
  // Explicit ordinary glTF regression fixture; never represented as a native vehicle.
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const uv = new Float32Array([.1, .2, .8, .2, .1, .9]), payload = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(uv.buffer)]);
  const fixture = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: uv.byteLength }], buffers: [{ byteLength: payload.byteLength, uri: `data:application/octet-stream;base64,${payload.toString('base64')}` }] };
  await page.getByTestId('topbar-yft-upload-input').setInputFiles({ name: 'triangle-regression.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(fixture)) });
  await expect.poll(() => requests.some(request => /GLTFLoader-/.test(request))).toBe(true);
  await expect.poll(exportGlb, { message: 'Lazy glTF import must replace the cube with the actual fixture triangle' }).toBe(1);
  assert.deepEqual(exportedUvs, Array.from(uv), 'Source glTF UVs must survive actual import/export');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles({ name: 'invalid.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from('{"asset":{"version":"2.0"},"scenes":[{"nodes":[]}],"scene":0}') });
  await expect(page.getByTestId('studio-status')).toContainText('Import failed');
  assert.equal(await exportGlb(), 1, 'Rejected glTF must preserve the current actual model');
  await page.getByTestId('toggle-emergency-lights').click(); await expect(page.getByRole('region', { name: 'Emergency Lights editor' })).toBeVisible();
  await page.getByRole('button', { name: 'Close Emergency Lights', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Livery', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('generate-ai-livery-btn')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Output & RAGE Export Properties', exact: true }).click();
  await expect(page.locator('pre').filter({ hasText: '<' })).toBeVisible();
  await page.screenshot({ path: path.join(destination, 'skytool.png') });
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, production: true, brand: 'Skytool',
    gltfDeferredAtStartup: true, exportedCubeTriangles: 12, importedFixtureTriangles: 1, sourceUvsPreserved: true, rejectedInputPreservesScene: true, optionalPanels: true, xmlPreview: true, errors }, null, 2));
  console.log(`Verified production branding, deferred GLTF, real import/export and panels: ${destination}`);
} catch (error) {
  for (const [index, page] of (browser?.contexts().flatMap(context => context.pages()) || []).entries()) await page.screenshot({ path: path.join(destination, `failure-${index}.png`) });
  throw error;
} finally { await browser?.close(); server.kill(); }
