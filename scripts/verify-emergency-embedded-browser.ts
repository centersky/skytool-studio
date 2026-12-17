import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { strFromU8 } from 'fflate';
import { applyAndDownloadLightChanges } from './verify-applied-light-export';
import { assertNativeExportMark } from './assert-native-export-mark';
import { decodeEmergencyTexture, mergeEmergencyTextureEdits, type EmergencyLight } from '../src/utils/emergencyLights.ts';

const root = path.resolve(process.argv[2]), destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-embedded-browser');
await mkdir(destination, { recursive: true });
const expect = baseExpect.configure({ timeout: 120000 });
const names = (await readdir(root)).filter(n => /\.(yft|ytd|meta)$/i.test(n));
const uploads = await Promise.all(names.map(async name => ({ name, mimeType: 'application/octet-stream', buffer: await readFile(path.join(root, name)) })));
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const errors: string[] = [];
const hash = (bytes: Uint8Array | Uint8ClampedArray) => createHash('sha256').update(bytes).digest('hex');
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: .5 }); page.setDefaultTimeout(120000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript('globalThis.__name = target => target;');
  // Isolated verification must not connect to another running Vite server's HMR port.
  await page.routeWebSocket('**', () => {});
  await page.route('**/src/three/emergencyLights.ts*', async route => {
    const response = await route.fetch(), body = await response.text();
    assert.ok(body.includes('const originals = new Map'));
    await route.fulfill({ response, body: body.replace('const originals = new Map', 'globalThis.__embeddedInputs = lights; globalThis.__embeddedEdits = edits; const originals = new Map') });
  });
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__embeddedApi = { nodes: () => nodesRef.current, playback: () => emergencyPlaybackRef.current };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3301');
  await page.getByTestId('toggle-emergency-lights').click();
  const editor = page.getByRole('region', { name: 'Emergency Lights editor' });
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(uploads);
  await expect(editor.getByRole('checkbox', { name: /^Select Appearance \/ Red.*\.yft$/ }).first()).toBeVisible({ timeout: 300000 });
  console.log('Actual vehicle and authored META imported; embedded targets detected.');
  const snapshot = () => page.evaluate(async () => {
    const api = (globalThis as any).__embeddedApi, lights = (globalThis as any).__embeddedInputs as EmergencyLight[];
    const result = [];
    for (const light of lights.filter(l => l.storage === 'yft' && l.preview && l.sourceColor === '#FF0000' && l.partIds?.length)) {
      for (const part of light.partIds || []) for (const mesh of api.nodes().partMeshes.get(part) || []) {
        const pixels = mesh.material.map?.image?.data;
        if (!pixels) { result.push({ id: light.id, part, hash: null }); continue; }
        const digest = await crypto.subtle.digest('SHA-256', pixels);
        result.push({ id: light.id, part, hash: [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join(''),
          emissive: mesh.material.emissive.getHexString(), mappedEmission: mesh.material.emissiveMap === mesh.material.map });
      }
    }
    return { surfaces: result, emitters: api.playback()?.emitterCount || 0 };
  });
  const lights: EmergencyLight[] = await page.evaluate(() => (globalThis as any).__embeddedInputs);
  const before = await snapshot(); assert.ok(before.surfaces.length >= 3);
  await writeFile(path.join(destination, 'before.json'), JSON.stringify({ before, lights }, null, 2));
  for (const surface of before.surfaces) {
    const light = lights.find(l => l.id === surface.id)!, preview = light.preview!;
    assert.equal(surface.hash, hash(decodeEmergencyTexture(Buffer.from(preview.data, 'base64'), preview.format, preview.width, preview.height)), 'Baseline ignored actual embedded source pixels');
  }
  console.log('Baseline uses exact embedded RGBA rather than external namesakes.');
  await editor.getByTestId('toggle-emergency-playback').click();
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady');
  await expect.poll(async () => (await snapshot()).emitters).toBeGreaterThan(0);
  const playing = await snapshot();
  for (const surface of playing.surfaces.filter(s => s.mappedEmission)) assert.equal(surface.emissive, 'ffffff', 'META concealed texture RGB');
  await editor.getByRole('button', { name: 'Select red lights + appearance', exact: true }).click();
  await editor.getByRole('checkbox', { name: 'I understand this changes every listed shared user.' }).check();
  await editor.getByRole('button', { name: 'Blue', exact: true }).click();
  await editor.getByRole('button', { name: 'Preview color on selected lights', exact: true }).click();
  await expect.poll(async () => (await snapshot()).surfaces[0]?.hash).not.toBe(before.surfaces[0].hash);
  const changed = await snapshot();
  for (const surface of changed.surfaces) {
    const light = lights.find(l => l.id === surface.id)!, p = light.preview!;
    const merged = mergeEmergencyTextureEdits(Buffer.from(p.data, 'base64'), p.format, [{ sourceColor: light.sourceColor, color: '#0000FF' }], undefined, { matchShade: true, references: light.shadeReferences });
    assert.equal(surface.hash, hash(decodeEmergencyTexture(merged.bytes, p.format, p.width, p.height)));
  }
  console.log('Live surfaces use exactly the native writer color operation.');
  const zipPath = path.join(destination, 'browser-export.zip');
  const { assets: output, validatedPatch } = await applyAndDownloadLightChanges(page, editor, zipPath);
  const report = JSON.parse(strFromU8(validatedPatch['emergency-lights-report.json']));
  for (const upload of uploads) if (/\.yft$/i.test(upload.name)) {
    assert.notEqual(hash(validatedPatch[upload.name]), hash(upload.buffer));
    await assertNativeExportMark(validatedPatch[upload.name], output[upload.name]);
  }
  assert.equal(report.delivery.mode, 'light_update_patch');
  for (const upload of uploads) if (!/\.yft$/i.test(upload.name)) {
    assert.equal(validatedPatch[upload.name], undefined, 'Unchanged resource dependency leaked into the light patch');
    assert.equal(hash(output[upload.name]), hash(upload.buffer), 'A preserved asset changed in the full vehicle download');
    assert.ok(report.delivery.preservedAssets.includes(upload.name));
  }
  assert.equal(report.changes.filter((c: any) => /\.yft$/i.test(c.file || '') && c.type === 'texture_rgb').length, 6);
  await page.screenshot({ path: path.join(destination, 'matched-blue.png') });
  await page.getByRole('button', { name: 'Undo vehicle change' }).click();
  await expect(page.getByTestId('studio-status')).toContainText('Undid light changes.');
  await expect.poll(async () => (await snapshot()).surfaces[0]?.hash).toBe(before.surfaces[0].hash);
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, actualAuthoredMeta: true, before, changed, exportedBothModels: true, browserErrors: errors, FiveM_runtime: 'not_run' }, null, 2));
  console.log(`Embedded source preview, textured playback, six native edits, both YFT downloads and reset passed: ${destination}`);
} finally { await browser.close(); }
