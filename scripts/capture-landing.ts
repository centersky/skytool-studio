import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';

const inputs = process.argv.slice(2);
assert.ok(inputs.length >= 2, 'Supply original local YFT and YTD paths.');
const output = 'public/assets/landing';
await mkdir(output, { recursive: true });
const hashes = () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const before = await hashes();
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(180000);
  await page.addInitScript('globalThis.__name = target => target;');
  await page.routeWebSocket('**', () => {});
  await page.route('**/src/App.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const fiveMExportReadiness =';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `globalThis.__landingParts=[...customPartGeometries].map(([id,part])=>({...part,id}));\n${marker}`) });
  });
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__landingView={nodes:()=>nodesRef.current,dirty:()=>{dirtyFramesRef.current=3;}};`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(/Extracted|Imported/, { timeout: 300000 });
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  await expect.poll(() => page.evaluate(() => (globalThis as any).__landingParts?.length), { timeout: 180000 }).toBeGreaterThan(2);
  const tabs = page.getByRole('tablist', { name: 'Skytool Workspaces', exact: true });
  await tabs.getByRole('tab', { name: 'Photoshoot', exact: true }).click();
  await page.getByRole('button', { name: 'Front ¾', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (globalThis as any).__landingView?.nodes()?.partMeshes?.size || 0), { timeout: 180000 }).toBeGreaterThan(2);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${output}/editor.jpg`, type: 'jpeg', quality: 90 });
  const viewport = page.getByTestId('three-viewport-canvas');
  await viewport.screenshot({ path: `${output}/livery-after.jpg`, type: 'jpeg', quality: 92 });
  const hidden = await page.evaluate(() => {
    const w = globalThis as any, ids = new Set(w.__landingParts.filter((part: any) => part.isLiveryPaint).map((part: any) => part.id));
    let count = 0;
    for (const [id, meshes] of w.__landingView.nodes().partMeshes) if (ids.has(id)) for (const mesh of meshes) {
      if (mesh.visible && mesh.material.map) { mesh.userData.landingOriginalMaterial = mesh.material; mesh.material = mesh.material.clone(); mesh.material.map = null; mesh.material.needsUpdate = true; count++; }
    }
    w.__landingView.dirty(); return count;
  });
  assert.ok(hidden > 0, 'Comparison requires actual authored livery paint materials.');
  await page.waitForTimeout(500);
  await viewport.screenshot({ path: `${output}/livery-before.jpg`, type: 'jpeg', quality: 92 });
  await page.evaluate(() => { const w = globalThis as any; for (const meshes of w.__landingView.nodes().partMeshes.values()) for (const mesh of meshes) if (mesh.userData.landingOriginalMaterial) { mesh.material.dispose(); mesh.material = mesh.userData.landingOriginalMaterial; } w.__landingView.dirty(); });
  await tabs.getByRole('tab', { name: 'UV Editor', exact: true }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${output}/uv.jpg`, type: 'jpeg', quality: 88 });
  for (const [tab, file] of [['Materials', 'materials.jpg'], ['Lights', 'lights.jpg']]) {
    await tabs.getByRole('tab', { name: tab, exact: true }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${output}/${file}`, type: 'jpeg', quality: 88 });
  }
  assert.deepEqual(await hashes(), before);
  await writeFile(`${output}/provenance.json`, JSON.stringify({ captured: '2026-10-30', application: 'Actual Skytool development editor', sourceHashes: before, comparison: 'Identical Photoshoot camera; diffuse artwork maps disabled on actual isLiveryPaint materials in before frame. Original geometry retained. Imported authored artwork, not generated livery.', neutralPaintMeshes: hidden, originalFilesUnchanged: true }, null, 2));
} finally { await browser.close(); }
