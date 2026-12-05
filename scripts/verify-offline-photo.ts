import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { decodePhotoArchive, photoRenderExecutable } from '../server/offlinePhoto.ts';

const expect = baseExpect.configure({ timeout: 120000 });
const inputs = process.argv.slice(2).filter(value => !value.startsWith('--'));
const validateOnly = process.argv.includes('--validate-only');
if (!inputs.some(file => /\.yft$/i.test(file)) || !inputs.some(file => /\.ytd$/i.test(file))) throw new Error('Supply an actual YFT/YTD pair.');
const directory = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/offline-photo-verification', path.basename(inputs[0], '.yft'));
await mkdir(directory, { recursive: true });
const sourceHashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const originals = await sourceHashes(), errors: string[] = [];
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: [validateOnly ? '--use-angle=swiftshader' : '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
let snapshotBytes: Buffer | null = null, jobId = '';
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(120000); await page.addInitScript('globalThis.__name = target => target;');
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}globalThis.__offlineView={nodes:()=>nodesRef.current,ready:()=>photoTextureDecodeReadyRef.current,stage:()=>photoStageRef.current,camera,dirty:()=>{dirtyFramesRef.current=2;}};`);
    await route.fulfill({ response, body });
  });
  await page.route('**/api/photo-render/jobs', async route => {
    snapshotBytes = route.request().postDataBuffer(); if (snapshotBytes) await writeFile(path.join(directory, 'snapshot.zip'), snapshotBytes);
    // Large binary uploads evict DevTools response bodies. Proxy through Node so
    // validation does not rely on that inspector cache.
    const response = await fetch(route.request().url(), { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: snapshotBytes! as Uint8Array<ArrayBuffer> });
    const text = await response.text(), value = JSON.parse(text); if (response.status !== 202) throw new Error(text); jobId = value.id;
    await route.fulfill({ status: response.status, contentType: 'application/json', body: text });
  });
  await page.route('**/__verify-offline-snapshot', async route => {
    snapshotBytes = route.request().postDataBuffer(); assert.ok(snapshotBytes);
    await writeFile(path.join(directory, 'snapshot.zip'), snapshotBytes);
    await route.fulfill({ status: 200, body: 'ok' });
  });
  console.log('Importing actual vehicle and original textures…');
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 });
  await expect.poll(() => page.evaluate(() => !!(globalThis as any).__offlineView?.nodes() && (globalThis as any).__offlineView.ready()), { timeout: 300000 }).toBe(true);
  if (!validateOnly) await page.getByTestId('toggle-photoshooting').click();
  const panel = page.getByRole('region', { name: 'Photoshooting studio' });
  if (!validateOnly) { await expect(panel).toBeVisible(); await expect(panel.getByTestId('ultra-photo-render')).toBeEnabled(); }
  if (!validateOnly && process.argv.includes('--rear')) await panel.getByRole('button', { name: 'Rear ¾', exact: true }).click();
  const fingerprints = async () => page.evaluate(() => {
    const nodes = (globalThis as any).__offlineView.nodes(), arrays: Record<string, number> = {};
    const hash = (input: ArrayBufferView) => { let value = 2166136261; for (const byte of new Uint8Array(input.buffer, input.byteOffset, input.byteLength)) value = Math.imul(value ^ byte, 16777619); return value >>> 0; };
    for (const [id, meshes] of nodes.partMeshes) for (const [i, mesh] of meshes.entries()) {
      for (const [key, attribute] of Object.entries(mesh.geometry.attributes)) arrays[`${id}:${i}:${key}`] = hash((attribute as any).array);
      if (mesh.geometry.index) arrays[`${id}:${i}:index`] = hash(mesh.geometry.index.array);
    }
    return arrays;
  });
  const before = await fingerprints();
  if (!validateOnly && process.argv.includes('--beacons')) {
    const beacons = panel.getByRole('button', { name: 'Photo beacons', exact: true });
    await expect(beacons).toBeEnabled({ timeout: 300000 }); await beacons.click(); await expect(beacons).toHaveAttribute('aria-pressed', 'true');
  }
  if (validateOnly) {
    console.log('Copying immutable snapshot through binary transport…');
    await page.evaluate(async () => {
      const api = (globalThis as any).__offlineView, modulePath = '/src/three/offlinePhotoSnapshot.ts';
      const { createOfflinePhotoZip } = await import(modulePath);
      const stagePath = '/src/three/photoStage.ts', { createPhotoStage } = await import(stagePath), stage = createPhotoStage('garage');
      const bytes = await createOfflinePhotoZip(api.nodes(), stage.group, api.camera, { background: 'garage', light: 1 }); stage.dispose();
      const response = await fetch('/__verify-offline-snapshot', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: bytes });
      if (!response.ok) throw new Error('Snapshot transport failed');
    });
  } else {
    await panel.getByTestId('ultra-photo-render').click();
    await expect.poll(async () => {
      const message = await panel.getByRole('alert').allTextContents(); if (message.length) throw new Error(message.join('\n'));
      return jobId;
    }, { timeout: 300000 }).not.toBe('');
    console.log(`Offline job ${jobId} started; independent Blender conversion and final 4K render.`);
  }
  assert.deepEqual(await fingerprints(), before, 'Snapshot modified source mesh buffers');
  await page.screenshot({ path: path.join(directory, 'studio-ui.png') });
  assert.ok(snapshotBytes); const { snapshot } = decodePhotoArchive(snapshotBytes);
  if (!validateOnly && process.argv.includes('--beacons')) assert.ok(snapshot.materials.some(item => item.emergency && item.emissiveIntensity > 0), 'No actual active emergency material was transferred');
  await writeFile(path.join(directory, 'source-summary.json'), JSON.stringify({ vehicleMeshes: snapshot.meshes.filter(x => x.role === 'vehicle').length, vehicleTriangles: snapshot.meshes.filter(x => x.role === 'vehicle').reduce((total, x) => total + x.indices.count / 3, 0), images: snapshot.images.length, limitations: snapshot.limitations }, null, 2));
  assert.deepEqual(await sourceHashes(), originals); assert.deepEqual(errors, []);
} finally { await browser.close(); }

if (validateOnly) {
  const { files } = decodePhotoArchive(snapshotBytes!);
  for (const [name, bytes] of Object.entries(files)) { const file = path.join(directory, name); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, bytes); }
  const executable = await photoRenderExecutable(); assert.ok(executable);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(executable, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1', '--python', path.resolve('tools/photo-render/render.py'), '--', directory, '--validate-only'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; child.stdout.on('data', bytes => { output += bytes; if (bytes.toString().includes('SKYTOOL_')) process.stdout.write(bytes); }); child.stderr.on('data', bytes => { output += bytes; });
    child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error(output.slice(-5000))));
  });
  const report = JSON.parse(await readFile(path.join(directory, 'transfer-validation.json'), 'utf8')); assert.equal(report.validated, true); console.log(JSON.stringify({ transferValidated: true, vehicleMeshes: report.vehicleMeshes, vehicleTriangles: report.vehicleTriangles, images: report.textureAudit.length }));
} else {
  // Browser closure normally cancels via component unmount only; page shutdown has no unload fetch.
  let complete = false;
  for (let i = 0; i < 1800; i++) {
    const job = await fetch(`http://127.0.0.1:3000/api/photo-render/jobs/${jobId}`).then(response => response.json());
    if (i % 10 === 0) console.log(`${job.state}: ${job.progress}`);
    if (job.state === 'failed' || job.state === 'cancelled') throw new Error(job.error || job.progress);
    if (job.state === 'complete') { complete = true; break; }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  assert.ok(complete, 'Offline render timed out');
  const base = `http://127.0.0.1:3000/api/photo-render/jobs/${jobId}`;
  const png = Buffer.from(await (await fetch(`${base}/image`)).arrayBuffer()); await writeFile(path.join(directory, 'ultra-4k.png'), png);
  const report = await (await fetch(`${base}/report`)).json(); await writeFile(path.join(directory, 'validation.json'), JSON.stringify(report, null, 2));
  const image = await loadImage(png); assert.equal(image.width, 3840); assert.equal(image.height, 2160);
  const canvas = createCanvas(image.width, image.height), ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
  assert.ok(ctx.getImageData(0, 0, image.width, image.height).data.every((value, i) => i % 4 !== 3 || value === 255), 'Offline PNG must be opaque');
  assert.equal(report.geometrySubstituted, false); assert.equal(report.vehicleComponentsAdded, 0); assert.equal(report.engine, 'CYCLES');
  assert.equal(report.pngSha256, createHash('sha256').update(png).digest('hex'));
  console.log(JSON.stringify({ completed: true, jobId, vehicleMeshes: report.vehicleMeshes, vehicleTriangles: report.vehicleTriangles, device: report.device, seconds: report.elapsedSeconds, png: path.join(directory, 'ultra-4k.png') }));
}
assert.deepEqual(await sourceHashes(), originals);
