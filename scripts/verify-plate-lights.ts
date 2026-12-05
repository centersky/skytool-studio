import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const inputs = process.argv.slice(2).filter(x => !x.startsWith('--')), expect = baseExpect.configure({ timeout: 120000 });
if (!inputs.some(x => /\.yft$/i.test(x))) throw new Error('Supply actual YFT and YTD files.');
const directory = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/plate-light-verification', path.basename(inputs[0], '.yft'));
await mkdir(directory, { recursive: true });
const hashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex'))), beforeFiles = await hashes();
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.setDefaultTimeout(120000);
  await page.addInitScript(`globalThis.__name=target=>target;globalThis.__hash=input=>{let h=2166136261;const bytes=typeof input==='string'?new TextEncoder().encode(input):new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength);for(const b of bytes)h=Math.imul(h^b,16777619);return h>>>0;};`);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}globalThis.__plateView={THREE,scene,camera,controls:orbitControls,nodes:()=>nodesRef.current,ready:()=>photoTextureDecodeReadyRef.current,dirty:()=>{dirtyFramesRef.current=2;}};`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/App.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    // Preserve exact server/native state independently of viewport-only materials.
    const actualMarker = 'const fiveMExportReadiness';
    assert.ok(body.includes(actualMarker));
    body = body.replace(actualMarker, `globalThis.__plateApp={ready:()=>!isImporting&&!emergencyScanning,read:()=>({entries:ytdEntries.map(x=>[x.name,globalThis.__hash(JSON.stringify(x))]),assets:originalVehicleAssetsRef.current.map(x=>[x.name,globalThis.__hash(x.buffer)])})};${actualMarker}`);
    await route.fulfill({ response, body });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  console.log('Importing original vehicle for plate/lamp verification…');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 });
  const ready = () => page.evaluate(() => !!(globalThis as any).__plateView?.nodes() && (globalThis as any).__plateView.ready() && (globalThis as any).__plateApp?.ready());
  await expect.poll(ready, { timeout: 300000 }).toBe(true);
  const state = () => page.evaluate(() => {
    const api = (globalThis as any).__plateView, hash = (globalThis as any).__hash, plates: any[] = [], lamps: any[] = [], geometry: Record<string, number> = {};
    for (const [id, meshes] of api.nodes().partMeshes) for (const [i, mesh] of meshes.entries()) {
      for (const [name, value] of Object.entries(mesh.geometry.attributes)) geometry[`${id}:${i}:${name}`] = hash((value as any).array);
      if (mesh.geometry.index) geometry[`${id}:${i}:index`] = hash(mesh.geometry.index.array);
      const m = mesh.material;
      if (mesh.userData.authoredShader === 'vehicle_licenseplate.sps') plates.push({ id, number: m.userData.runtimePlateNumber || null, texture: m.map?.uuid, geometry: mesh.geometry.uuid });
      if (['vehicle_lightsemissive.sps', 'vehicle_lights.sps'].includes(mesh.userData.authoredShader)) lamps.push({ id, color: m.emissive.getHexString(), intensity: m.emissiveIntensity, authoredMap: !!m.map && m.emissiveMap === m.map });
    }
    return { plates, lamps, geometry, native: (globalThis as any).__plateApp.read() };
  });
  const first = await state();
  assert.ok(first.plates.every(x => !x.number), 'Registration generation must remain removed');
  assert.ok(first.lamps.filter(x => x.authoredMap).every(x => x.color === 'ffffff'), 'A red demo tint remains on an authored lamp atlas');
  const frame = async (rear: boolean) => {
    await page.evaluate(rear => {
      const api = (globalThis as any).__plateView, meshes = [...api.nodes().partMeshes.values()].flat() as any[];
      const candidates = meshes.filter(m => m.userData.authoredShader === 'vehicle_licenseplate.sps');
      candidates.sort((a, b) => new api.THREE.Box3().setFromObject(a).getCenter(new api.THREE.Vector3()).z - new api.THREE.Box3().setFromObject(b).getCenter(new api.THREE.Vector3()).z);
      if (!candidates.length) return;
      const mesh = rear ? candidates[0] : candidates.at(-1), center = new api.THREE.Box3().setFromObject(mesh).getCenter(new api.THREE.Vector3());
      const normal = new api.THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('normal'), 0).transformDirection(mesh.matrixWorld);
      api.controls.target.copy(center).add(new api.THREE.Vector3(0, .26, 0)); api.camera.position.copy(center).addScaledVector(normal, 1.65).add(new api.THREE.Vector3(0, .32, 0)); api.camera.lookAt(api.controls.target); api.controls.update(); api.dirty();
    }, rear);
    await page.waitForTimeout(300); await page.getByTestId('three-viewport-canvas').screenshot({ path: path.join(directory, rear ? 'rear-editor.png' : 'front-editor.png') });
  };
  if (first.plates.length) { await frame(false); await frame(true); }
  if (!process.argv.includes('--quick')) {
    await page.getByTestId('toggle-photoshooting').click();
    const panel = page.getByRole('region', { name: 'Photoshooting studio' }); await expect(panel).toBeVisible();
    await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('hd');
    const downloadEvent = page.waitForEvent('download', { timeout: 180000 }); await panel.getByRole('button', { name: 'Capture PNG', exact: true }).click();
    await (await downloadEvent).saveAs(path.join(directory, 'photo-hd.png'));
    const photo = await state(); assert.deepEqual(photo.plates, first.plates); assert.deepEqual(photo.geometry, first.geometry); assert.deepEqual(photo.native, first.native);
    await panel.getByRole('button', { name: 'Close Photoshooting' }).click();
    const after = await state(); assert.deepEqual(after.plates, first.plates); assert.deepEqual(after.geometry, first.geometry); assert.deepEqual(after.native, first.native);
  }
  const finalState = await state(); assert.deepEqual(finalState.native, first.native); assert.deepEqual(finalState.geometry, first.geometry);
  assert.ok(finalState.plates.every(x => !x.number));
  assert.deepEqual(errors, []); assert.deepEqual(await hashes(), beforeFiles);
  const quick = process.argv.includes('--quick');
  const report = { verified: true, originalFilesUnchanged: true, nativeBuffersAndYtdEntriesUnchanged: true, generatedRegistrationRemoved: true, plateNumbers: first.plates.map(x => x.number), finalPlateNumbers: finalState.plates.map(x => x.number), photoTested: !quick, lampAtlases: first.lamps.filter(x => x.authoredMap).length, errors };
  await writeFile(path.join(directory, quick ? 'quick-report.json' : 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} catch (error) {
  for (const page of browser.contexts().flatMap(c => c.pages())) await page.screenshot({ path: path.join(directory, 'failure.png') }).catch(() => {});
  throw error;
} finally { await browser.close(); }
