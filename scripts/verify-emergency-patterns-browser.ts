import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';

const expect = baseExpect.configure({ timeout: 120000 });
const inputs = process.argv.slice(2); assert.ok(inputs.length >= 3, 'Supply real original vehicle and META assets.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-patterns-browser'); await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: .6 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = (target) => target;'); await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `${marker}
      globalThis.__patternVerification = { renderer, nodes: () => nodesRef.current, playback: () => emergencyPlaybackRef.current, picks: () => {
        const nodes = nodesRef.current, meshes = [...nodes.partMeshes.values()].flat(), found = [], bones = new Set();
        const ray = new THREE.Raycaster(), rect = renderer.domElement.getBoundingClientRect();
        nodes.rootGroup.updateMatrixWorld(true);
        for (const mesh of meshes) {
          const bone = mesh.userData.boneName; if (!/^siren\\d+$/.test(bone) || bones.has(bone)) continue;
          const attr = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
          for (let t = 0; t < (index ? index.count : attr.count); t += 3) {
            const point = new THREE.Vector3();
            for (let c = 0; c < 3; c++) point.add(new THREE.Vector3().fromBufferAttribute(attr, index ? index.getX(t+c) : t+c));
            point.divideScalar(3).applyMatrix4(mesh.matrixWorld).project(camera);
            if (Math.abs(point.x) >= 1 || Math.abs(point.y) >= 1) continue;
            ray.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
            let visible = false;
            for (const hit of ray.intersectObjects(meshes, false)) {
              if (hit.object === mesh) { visible = true; break; }
              const materials = Array.isArray(hit.object.material) ? hit.object.material : [hit.object.material];
              if (materials.some(material => !material.transparent && !(material.transmission > 0))) break;
            }
            const x = rect.x + (point.x+1)*rect.width/2, y = rect.y+(1-point.y)*rect.height/2;
            if (!visible || document.elementFromPoint(x,y) !== renderer.domElement) continue;
            found.push({ bone, x, y }); bones.add(bone); break;
          }
          if (found.length === 2) break;
        } return found;
      }};`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app'); await page.getByTestId('toggle-emergency-lights').click();
  const editor = page.getByRole('region', { name: 'Emergency Lights editor' });
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(await Promise.all(inputs.map(async file => ({ name: path.basename(file), mimeType: 'application/octet-stream', buffer: await readFile(file) }))));
  const pattern = editor.getByRole('combobox', { name: 'Flash pattern' });
  await expect(editor.getByTestId('toggle-emergency-playback')).toBeEnabled({ timeout: 300000 });
  const picks = await page.evaluate(() => (globalThis as any).__patternVerification.picks());
  for (const [index, pick] of picks.entries()) {
    if (index) await page.keyboard.down('Shift');
    await page.mouse.click(pick.x, pick.y);
    if (index) await page.keyboard.up('Shift');
    await expect(editor.getByRole('checkbox', { name: `Select Corona / Siren ${pick.bone.replace('siren', '')}`, exact: true })).toBeChecked();
  }
  if (!picks.length) console.log('Actual emitters occluded in this view; list selection used. No fake geometry/markers added.');
  await editor.getByRole('combobox', { name: 'Select light group' }).selectOption('configured'); await expect(pattern).toBeEnabled();
  const listResize = editor.getByRole('separator', { name: 'Resize detected lights', exact: true });
  const originalSize = Number(await listResize.getAttribute('aria-valuenow'));
  await listResize.focus(); await listResize.press('ArrowDown');
  await expect(listResize).toHaveAttribute('aria-valuenow', String(originalSize + 10));
  await listResize.press('Home');
  const shared = editor.getByRole('checkbox', { name: 'I understand this changes every listed shared user.' }); if (await shared.isVisible()) await shared.check();
  await pattern.selectOption({ label: 'Double flash' }); await editor.getByRole('button', { name: 'Alternating', exact: true }).click();
  const setRange = async (name: string, value: number) => editor.getByRole('slider', { name }).evaluate((input: HTMLInputElement, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await setRange('Light brightness', 2.5); await setRange('Siren setting tempo', 600);
  const save = async (name: string) => {
    const pending = page.waitForEvent('download'); await editor.getByRole('button', { name: 'Save configuration', exact: true }).click();
    const download = await pending, file = path.join(destination, name); await download.saveAs(file); return { file, value: JSON.parse(await readFile(file, 'utf8')) };
  };
  const saved = await save('configured.json');
  assert.equal(saved.value.controls.bpm, 600); assert.ok(saved.value.controls.edits.length >= 2);
  assert.ok(saved.value.controls.edits.every((entry: any) => entry.sequencer === 0x00050005 && entry.intensity === 2.5));
  assert.ok(saved.value.controls.edits.some((entry: any) => entry.phase === 8)); assert.ok(saved.value.controls.edits.some((entry: any) => entry.phase === 0));
  assert.equal(saved.value.acknowledgeShared, undefined);
  console.log('Verified original groups, patterns, alternating phase, per-light brightness and setting tempo.');
  const snapshot = () => page.evaluate(() => {
    const api = (globalThis as any).__patternVerification, playback = api.playback(), nodes = api.nodes();
    const meshes = [...nodes.partMeshes.values()].flat() as any[];
    return { frames: api.renderer.info.render.frame, count: playback?.emitterCount || 0,
      levels: meshes.flatMap(mesh => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter((material: any) => playback?.originalMaterials.has(material)).map((material: any) => material.emissiveIntensity)) };
  });
  await page.evaluate(() => { const api = (globalThis as any).__patternVerification; api.originals = [...api.nodes().partMeshes.values()].flat().map((mesh: any) => ({ mesh, geometry: mesh.geometry, uv: mesh.geometry.getAttribute('uv')?.array.slice() })); });
  await editor.getByTestId('toggle-emergency-playback').click(); await expect.poll(async () => (await snapshot()).count).toBeGreaterThan(0);
  const flashing = await snapshot(); await expect.poll(async () => (await snapshot()).levels).not.toEqual(flashing.levels);
  await editor.getByRole('button', { name: 'Disable selected', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady');
  await expect.poll(async () => (await snapshot()).levels.every((level: number) => level === 0)).toBe(true);
  await page.waitForTimeout(400); const stopped = await snapshot(); await page.waitForTimeout(700); assert.equal((await snapshot()).frames, stopped.frames);
  await editor.getByRole('button', { name: 'Enable selected', exact: true }).click();
  await expect.poll(async () => (await snapshot()).levels.some((level: number) => level > 0)).toBe(true);
  const individual = editor.getByRole('button', { name: 'Enable Corona / Siren 1', exact: true });
  await individual.click(); await expect(individual).toHaveAttribute('aria-pressed', 'false');
  const singleDisabled = await save('individual-disabled.json');
  assert.equal(singleDisabled.value.controls.edits.filter((edit: any) => edit.enabled === false).length, 1);
  assert.ok((await snapshot()).levels.some((level: number) => level > 0));
  await editor.getByRole('button', { name: 'Reset flash controls', exact: true }).click();
  await editor.getByRole('button', { name: 'Export light changes', exact: true }).isDisabled().then(value => assert.equal(value, true));
  await editor.getByLabel('Load lighting configuration', { exact: true }).setInputFiles(saved.file);
  await expect(editor.getByTestId('toggle-emergency-playback')).toHaveAttribute('aria-pressed', 'false');
  const restored = await save('restored.json'); assert.deepEqual(restored.value, saved.value);
  const bad = { ...saved.value, assetFingerprint: 'different-originals' };
  await editor.getByLabel('Load lighting configuration', { exact: true }).setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  await expect(editor.getByRole('alert')).toContainText('different original assets');
  const unchanged = await save('after-rejection.json'); assert.deepEqual(unchanged.value, saved.value);
  if (await shared.isVisible()) await shared.check();
  const pendingExport = page.waitForEvent('download', { timeout: 300000 }); await editor.getByRole('button', { name: 'Export light changes', exact: true }).click();
  const exported = await pendingExport, exportPath = path.join(destination, 'browser-settings.zip'); await exported.saveAs(exportPath);
  const archive = unzipSync(await readFile(exportPath)), report = JSON.parse(strFromU8(archive['emergency-lights-report.json']));
  assert.match(report.checks.metadataControls, /CodeWalker.Core/); assert.equal(report.checks.FiveM_runtime, 'not_run');
  assert.equal(await page.evaluate(() => (globalThis as any).__patternVerification.originals.every(({ mesh, geometry, uv }: any) => mesh.geometry === geometry && (!uv || Array.from(mesh.geometry.getAttribute('uv').array).every((value, index) => value === uv[index])))), true);
  await editor.getByTestId('toggle-emergency-playback').click(); await editor.getByRole('combobox', { name: 'Emergency playback mode' }).selectOption('steady');
  await editor.getByTestId('emergency-pattern-controls').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(destination, 'controls.png') });
  await page.getByRole('tab', { name: 'Model', exact: true }).click(); await expect.poll(async () => (await snapshot()).count).toBe(0);
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ actualVehicle: inputs.map(file => path.basename(file)), completed: true,
    pointerSelections: picks.length, patterns: true, phase: true, brightness: true, tempo: true, individualMute: true, groupMute: true, listResize: true, steadyDisabledIdle: true, saveLoad: true, mismatchedSaveRejected: true,
    settingsOnlyExport: true, independentReader: report.checks.metadataControls, geometryUvsUnchanged: true, browserErrors: errors, FiveM_runtime: 'not_run' }, null, 2));
  console.log(`Verified real original vehicle pattern controls, mute/idle, configuration persistence, validated export and cleanup: ${destination}`);
} catch (error) {
  for (const page of browser.contexts().flatMap(context => context.pages())) await page.screenshot({ path: path.join(destination, 'failure.png') });
  throw error;
} finally { await browser.close(); }
