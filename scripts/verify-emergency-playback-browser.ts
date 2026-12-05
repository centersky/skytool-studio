import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { vehicleAssetKey } from '../src/utils/readyToPaint.ts';

const expect = baseExpect.configure({ timeout: 120000 });
const inputs = process.argv.slice(2); if (!inputs.length) throw new Error('Supply a real YFT and optionally its original YTD.');
const model = path.basename(inputs.find(file => /\.yft$/i.test(file))!), key = vehicleAssetKey(model);
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-playback-browser', key); await mkdir(destination, { recursive: true });
// Generated regression META exercises declared timing; it is never described as the vehicle's original controller.
const cols = `<CVehicleModelInfoVarGlobal><Sirens><Item><id value="231"/><sequencerBpm value="480"/><sirens>${Array.from({ length: 20 }, (_, index) => `<Item><color value="${index % 2 ? '0xFF0000FF' : '0xFFFF0000'}"/><intensity value="1"/><flash value="true"/><flashiness><sequencer value="${index % 2 ? 0xAAAAAAAA : 0x55555555}"/><multiples value="1"/></flashiness></Item>`).join('')}</sirens></Item></Sirens></CVehicleModelInfoVarGlobal>`;
const variations = `<CVehicleModelInfoVariation><variationData><Item><modelName>${key}</modelName><sirenSettings value="231"/></Item></variationData></CVehicleModelInfoVariation>`;
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: [process.env.BROWSER_HARDWARE_GPU === '1' ? '--use-angle=d3d11' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1380, height: 950 }, deviceScaleFactor: .4 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = (target) => target;'); await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__playbackVerification = { renderer, nodes: () => nodesRef.current, playback: () => emergencyPlaybackRef.current };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app'); await page.getByTestId('toggle-emergency-lights').click();
  const editor = page.getByRole('region', { name: 'Emergency Lights editor' });
  await page.getByTestId('topbar-yft-upload-input').setInputFiles([
    ...await Promise.all(inputs.map(async file => ({ name: path.basename(file), mimeType: 'application/octet-stream', buffer: await readFile(file) }))),
    { name: 'playback_fixture_carcols.meta', mimeType: 'text/xml', buffer: Buffer.from(cols) },
    { name: 'playback_fixture_carvariations.meta', mimeType: 'text/xml', buffer: Buffer.from(variations) },
  ]);
  const toggle = editor.getByTestId('toggle-emergency-playback'); await expect(toggle).toBeEnabled({ timeout: 300000 });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false'); console.log('Real vehicle imported; playback bindings detected.');
  const snapshot = () => page.evaluate(() => {
    const api = (globalThis as any).__playbackVerification, nodes = api.nodes(), playback = api.playback();
    const meshes = [...nodes.partMeshes.values()].flat() as any[];
    return { frames: api.renderer.info.render.frame as number, count: playback?.emitterCount || 0,
      signature: meshes.filter(mesh => playback?.originalMaterials.has(mesh.material)).map(mesh => `${mesh.userData.partId}:${mesh.material.emissiveIntensity}:${mesh.material.emissive.getHexString()}`).join('|'),
      diagnostics: (() => { let count = 0; nodes.rootGroup.traverse((object: any) => { if (object.userData.emergencyDiagnostic && !object.isBoxHelper) count++; }); return count; })() };
  });
  await page.evaluate(() => { const api = (globalThis as any).__playbackVerification; api.originals = [...api.nodes().partMeshes.values()].flat().map((mesh: any) => ({ mesh, material: mesh.material, geometry: mesh.geometry, uv: mesh.geometry.getAttribute('uv').array.slice() })); });
  await toggle.click(); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await snapshot()).count).toBeGreaterThan(0);
  const first = await snapshot(); await expect.poll(async () => (await snapshot()).signature, { message: 'Actual emitter materials must blink over time' }).not.toBe(first.signature);
  assert.ok((await snapshot()).diagnostics > 0); console.log('Observed real emitter flashes and glow objects.');
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady');
  await expect.poll(async () => (await snapshot()).signature).not.toContain(':0:');
  const steady = await snapshot();
  await page.waitForTimeout(700); assert.equal((await snapshot()).frames, steady.frames, 'Steady preview submitted identical idle GPU frames');
  await page.getByRole('button', { name: 'Solid', exact: true }).click(); await page.getByRole('button', { name: 'Rendered', exact: true }).click();
  await expect.poll(async () => (await snapshot()).count).toBeGreaterThan(0);
  const glowColors = () => page.evaluate(() => { const colors: string[] = []; (globalThis as any).__playbackVerification.nodes().rootGroup.traverse((object: any) => { if (object.isSprite && object.userData.emergencyDiagnostic) colors.push(object.material.color.getHexString()); }); return colors; });
  const originalColors = await glowColors();
  // The supplied originals may already be blue. Choose an actual editable appearance
  // family instead of assuming the vehicle contains red mapped emitters.
  const appearance = editor.getByRole('checkbox', { name: /^Select Appearance \/ (?:Red|Blue|White|Amber|Green|Purple) \// }).first();
  const colorDraftTested = await appearance.count() > 0;
  if (colorDraftTested) {
    await appearance.check();
    const source = await appearance.getAttribute('aria-label');
    const target = source?.includes('/ Blue /') ? 'Red' : 'Blue';
    const shared = editor.getByRole('checkbox', { name: 'I understand this changes every listed shared user.' });
    if (await shared.isVisible()) await shared.check();
    await editor.getByRole('button', { name: target, exact: true }).click(); await editor.getByRole('button', { name: 'Apply to selected', exact: true }).click();
    await expect.poll(glowColors).not.toEqual(originalColors);
  } else console.log('No supported original appearance entry; color mutation check unavailable for this supplied vehicle.');
  await page.screenshot({ path: path.join(destination, 'lights-on.png') });
  await toggle.click(); await expect.poll(async () => (await snapshot()).count).toBe(0);
  if (colorDraftTested) await editor.getByRole('button', { name: 'Reset colors', exact: true }).click();
  // Shading updates legitimately replace material objects; geometry and UVs must remain exact.
  assert.equal(await page.evaluate(() => {
    const api = (globalThis as any).__playbackVerification;
    return api.originals.every(({ mesh, geometry, uv }: any) => mesh.geometry === geometry && Array.from(mesh.geometry.getAttribute('uv').array).every((value, index) => value === uv[index]));
  }), true);
  const stopped = await snapshot(); await page.waitForTimeout(700); assert.equal((await snapshot()).frames, stopped.frames);
  await toggle.click(); await editor.getByRole('button', { name: 'Close Emergency Lights' }).click();
  await expect.poll(async () => (await snapshot()).count).toBe(0);
  await page.getByTestId('toggle-emergency-lights').click(); await expect(editor.getByTestId('toggle-emergency-playback')).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, model, metaSource: 'generated regression fixture, not original vehicle META',
    actualEmitters: first.count, realFlashes: true, steadyIdle: true, shadeSwitch: true, colorDraft: colorDraftTested, stopAndClose: true, geometryUvsPreserved: true,
    externalRuntime: 'not_run', browserErrors: errors }, null, 2));
  console.log(`Verified actual light playback, steady idle, color drafts and cleanup: ${destination}`);
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap(context => context.pages()).entries()) { console.log(`Failure page: ${page.url()}`); await page.screenshot({ path: path.join(destination, `failure-${index}.png`) }); }
  throw error;
} finally { await browser.close(); }
