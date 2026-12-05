import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { vehicleAssetKey } from '../src/utils/readyToPaint.ts';

const inputs = process.argv.slice(2);
const expect = baseExpect.configure({ timeout: 90000 });
if (!inputs.some(p => /\.yft$/i.test(p))) throw new Error('Supply actual YFT and optional YTD paths. This UI check adds explicitly generated META regression fixtures.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/emergency-browser'); await mkdir(destination, { recursive: true });
const key = vehicleAssetKey(path.basename(inputs.find(p => /\.yft$/i.test(p))!));
const variations = `<CVehicleModelInfoVariation><variationData><Item><modelName>${key}</modelName><sirenSettings value="902"/></Item></variationData></CVehicleModelInfoVariation>`;
const cols = `<CVehicleModelInfoVarGlobal><Sirens><Item><id value="902"/><name>Generated UI regression fixture</name><sequencerBpm value="120"/><sirens>${Array.from({ length: 20 }, () => '<Item><color value="0xFFFF0000"/><flashiness><sequencer value="2863311530"/></flashiness></Item>').join('')}</sirens></Item></Sirens></CVehicleModelInfoVarGlobal>`;
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: [...(process.env.BROWSER_HARDWARE_GPU === '1' ? ['--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const errors: string[] = [];
let activePage: import('@playwright/test').Page | undefined;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(90000);
  activePage = page;
  await page.addInitScript('globalThis.__name = target => target;');
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/three/emergencyLights.ts*', async route => {
    const response = await route.fetch(), body = await response.text();
    await route.fulfill({ response, body: body.replace('const originals = new Map', `globalThis.__lightPreviewInputs = { lights: lights.filter(l => l.kind === 'texture').map(l => ({ id:l.id, texture:l.texture, parts:l.partIds, sourceColor:l.sourceColor, preview:!!l.preview })), edits, selected };
      globalThis.__lightPreviewSourceAlphas = () => { const p = lights.find(l => l.texture === 'elektra_lsn' && l.preview).preview;
        const data = decodeEmergencyTexture(Uint8Array.from(atob(p.data), c => c.charCodeAt(0)), p.format, p.width, p.height);
        return [data[3],data[509*4+3]]; };
      globalThis.__lightPreviewMeshes = () => [...nodes.partMeshes.values()].flat().filter(m => m.userData.diffuseTextureName === 'elektra_lsn').map(m => ({ part:m.userData.partId,bone:m.userData.boneName,type:m.material.type,image:m.material.map?.image?.constructor.name }));
      const originals = new Map`) });
  });
  // Test-only module instrumentation observes genuine native triangles for real pointer input.
  // No debug API is added to the application or production bundle.
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text();
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker), 'Run the UI check against the Vite development server.');
    const instrument = `${marker}
      globalThis.__emergencyVerification = { renderer, materials: () => [...nodesRef.current.partMeshes.values()].flat().map(m => ({ part: m.userData.partId, material: m.material.uuid })), appearance: () => [...nodesRef.current.partMeshes.values()].flat().filter(m => m.userData.boneName === 'sklo' && m.userData.diffuseTextureName === 'elektra_lsn').map(m => {
        const image = m.material.map?.image; if (!image) return null;
        let pixels = image.data;
        if (!pixels) { const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
          const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0); pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data; }
        let red = 0, blue = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i+3] > 16) {
          const r = pixels[i], g = pixels[i+1], b = pixels[i+2], max = Math.max(r,g,b), min = Math.min(r,g,b), delta = max-min;
          // Red is the specified HSV family, not orange pixels with a red-dominant RGB triplet.
          if (max >= 16 && delta/max >= .25 && max === r) {
            const hue = (60*(g-b)/delta+360)%360;
            if (hue < 20 || hue >= 340) red++;
          }
          if (pixels[i+2] > 40 && pixels[i+2] > pixels[i+1] * 1.5 && pixels[i+2] > pixels[i] * 1.5) blue++;
        } return { red, blue, material: m.material.uuid, referenceSample: Array.from(pixels.slice(0, 4)), convertedSample: Array.from(pixels.slice(509*4, 509*4+4)) };
      }).filter(Boolean), visiblePicks: () => {
        const nodes = nodesRef.current; if (!nodes) return [];
        const markerPicks = [];
        const markerRect = renderer.domElement.getBoundingClientRect();
        const markerMeshes = []; nodes.rootGroup.traverse(object => { if (object.userData.emergencyMarker) markerMeshes.push(object); });
        const markerRay = new THREE.Raycaster(), markerIds = new Set();
        nodes.rootGroup.traverse(object => {
          if (!object.userData.emergencyMarker) return;
          const point = object.getWorldPosition(new THREE.Vector3()).project(camera);
          const x = markerRect.x+(point.x+1)*markerRect.width/2, y = markerRect.y+(1-point.y)*markerRect.height/2;
          if (Math.abs(point.x) < .98 && Math.abs(point.y) < .98 && document.elementFromPoint(x, y) === renderer.domElement) {
            markerRay.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
            const hit = markerRay.intersectObjects(markerMeshes, false)[0]?.object;
            if (hit && !markerIds.has(hit.userData.partId)) { markerIds.add(hit.userData.partId);
              markerPicks.push({bone:hit.userData.boneName,part:hit.userData.partId,x,y}); }
          }
        });
        if (markerPicks.length) return markerPicks;
        const meshes = [...nodes.partMeshes.values()].flat();
        const ray = new THREE.Raycaster(), rect = renderer.domElement.getBoundingClientRect(), found = [];
        const bones = new Set(), debug = [];
        for (const mesh of meshes) {
          const bone = mesh.userData.boneName; if (!/^siren\\d+$/.test(bone) || bones.has(bone)) continue;
          const attr = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
          for (let t = 0; t < (index ? index.count : attr.count); t += 3) {
            const point = new THREE.Vector3();
            for (let c = 0; c < 3; c++) point.add(new THREE.Vector3().fromBufferAttribute(attr, index ? index.getX(t + c) : t + c));
            point.divideScalar(3).applyMatrix4(mesh.matrixWorld).project(camera);
            if (Math.abs(point.x) >= 1 || Math.abs(point.y) >= 1) continue;
            ray.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
            const hits = ray.intersectObjects(meshes, false);
            if (debug.length < 8) debug.push({ bone, part: mesh.userData.partId, hits: hits.slice(0,4).map(h => ({ bone:h.object.userData.boneName, transparent:h.object.material.transparent, transmission:h.object.material.transmission })) });
            let visible = false;
            for (const hit of hits) {
              if (hit.object === mesh) { visible = true; break; }
              const material = hit.object.material;
              if (!material.transparent && !(material.transmission > 0)) break;
            }
            if (!visible) continue;
            found.push({ bone, x: rect.x + (point.x + 1) * rect.width / 2, y: rect.y + (1 - point.y) * rect.height / 2 });
            bones.add(bone); break;
          }
        } globalThis.__emergencyPickDebug = { debug, count:meshes.length, bones:meshes.map(m=>m.userData.boneName).filter(b=>/^siren/.test(b)) }; return found;
      }};`;
    await route.fulfill({ response, body: body.replace(marker, instrument) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('toggle-emergency-lights').click();
  const editor = page.getByRole('region', { name: 'Emergency Lights editor' }); await expect(editor).toBeVisible();
  await expect(editor.getByText('No native vehicle imported', { exact: true })).toBeVisible();
  const uploads = await Promise.all(inputs.map(async file => ({ name: path.basename(file), mimeType: 'application/octet-stream', buffer: await readFile(file) })));
  await page.getByTestId('topbar-yft-upload-input').setInputFiles([...uploads,
    { name: 'fixture_carcols.meta', mimeType: 'text/xml', buffer: Buffer.from(cols) },
    { name: 'fixture_carvariations.meta', mimeType: 'text/xml', buffer: Buffer.from(variations) }]);
  await expect(editor.getByRole('checkbox', { name: 'Select Corona / Siren 1', exact: true })).toBeVisible({ timeout: 300000 });
  await expect(editor.getByRole('checkbox', { name: 'Match shade and brightness', exact: true })).toBeChecked();
  const picks = await page.evaluate(() => (globalThis as any).__emergencyVerification.visiblePicks());
  await writeFile(path.join(destination, 'pick-debug.json'), JSON.stringify({ picks }, null, 2));
  const numbers = picks.length >= 2 ? picks.slice(0, 2).map((p: { bone: string }) => Number(p.bone.replace('siren', ''))) : [1, 2];
  const one = editor.getByRole('checkbox', { name: `Select Corona / Siren ${numbers[0]}`, exact: true }), two = editor.getByRole('checkbox', { name: `Select Corona / Siren ${numbers[1]}`, exact: true });
  await one.check(); await two.check();
  await expect(editor.getByText('2 selected', { exact: true })).toBeVisible();
  const viewport = page.getByTestId('workspace-viewport');
  // Source-material identity below verifies META honesty without a GPU screenshot readback.
  console.log('Imported actual model; testing META preview and native export.');
  const materialsBeforeMeta = await page.evaluate(() => (globalThis as any).__emergencyVerification.materials());
  await editor.getByRole('button', { name: 'Blue', exact: true }).click();
  await editor.getByRole('button', { name: 'Apply to selected', exact: true }).click();
  await expect(editor.locator('[aria-label="Color #0000FF"]')).not.toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => (globalThis as any).__emergencyVerification.materials()), materialsBeforeMeta, 'META-only preview falsely replaced surface materials.');
  console.log('META color drafts preserved surface materials; no marker circles are drawn.');
  await editor.getByRole('button', { name: 'Reset colors', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Export light changes', exact: true })).toBeDisabled();
  await one.uncheck(); await two.uncheck();
  const freshPicks = await page.evaluate(() => (globalThis as any).__emergencyVerification.visiblePicks());
  const pointerSelectionTested = freshPicks.length >= 2;
  if (pointerSelectionTested) {
    await page.mouse.click(freshPicks[0].x, freshPicks[0].y);
    await expect(editor.getByRole('checkbox', { name: `Select Corona / Siren ${freshPicks[0].bone.replace('siren', '')}`, exact: true })).toBeChecked();
    await page.keyboard.down('Shift'); await page.mouse.click(freshPicks[1].x, freshPicks[1].y); await page.keyboard.up('Shift');
    await expect(editor.getByRole('checkbox', { name: `Select Corona / Siren ${freshPicks[1].bone.replace('siren', '')}`, exact: true })).toBeChecked();
    assert.ok(await editor.getByRole('checkbox', { checked: true }).count() >= 2);
  } else console.log('Emitters are occluded by original housings; use the list rather than adding fake visible markers.');
  await one.check(); await two.check();
  // Retain the deterministic two META targets for the exported-byte comparison.
  const checkedLabels = await editor.getByRole('checkbox', { checked: true }).evaluateAll(inputs => inputs.map(input => input.getAttribute('aria-label')).filter(Boolean));
  for (const label of checkedLabels) {
    if (label !== `Select Corona / Siren ${numbers[0]}` && label !== `Select Corona / Siren ${numbers[1]}`) await editor.getByRole('checkbox', { name: label!, exact: true }).uncheck();
  }
  await editor.getByRole('button', { name: 'Apply to selected', exact: true }).click();
  const downloadEvent = page.waitForEvent('download');
  await editor.getByRole('button', { name: 'Export light changes', exact: true }).click();
  const download = await downloadEvent; const zipPath = path.join(destination, download.suggestedFilename()); await download.saveAs(zipPath);
  const exported = unzipSync(new Uint8Array(await readFile(zipPath)));
  let index = 0;
  assert.equal(strFromU8(exported['fixture_carcols.meta']), cols.replace(/0xFFFF0000/g, value => numbers.includes(++index) ? '0xFF0000FF' : value));
  for (const upload of uploads) assert.deepEqual(exported[upload.name], new Uint8Array(upload.buffer), 'META color edit changed an original native companion.');
  if (inputs.some(p => /rav4pz\.yft$/i.test(p))) {
    await editor.getByRole('button', { name: 'Reset colors', exact: true }).click();
    const originalAppearance = await page.evaluate(() => (globalThis as any).__emergencyVerification.appearance());
    assert.ok(originalAppearance.some((m: any) => m.red > 100), 'Actual lens source has no observed red pixels.');
    await editor.getByRole('button', { name: 'Select red lights + appearance', exact: true }).click();
    await editor.getByRole('checkbox', { name: 'I understand this changes every listed shared user.' }).check();
    await editor.getByRole('button', { name: 'Apply to selected', exact: true }).click();
    await writeFile(path.join(destination, 'preview-debug.json'), JSON.stringify(await page.evaluate(() => ({ inputs:(globalThis as any).__lightPreviewInputs,
      meshes:(globalThis as any).__lightPreviewMeshes(), appearance:(globalThis as any).__emergencyVerification.appearance() })), null, 2));
    await expect.poll(async () => {
      const state = await page.evaluate(() => (globalThis as any).__emergencyVerification.appearance());
      return state.length > 0 && state.every((m: any) => m.red === 0);
    }, { message: 'Wait for the exact lens DataTexture to replace the original image.' }).toBe(true);
    const changedAppearance = await page.evaluate(() => (globalThis as any).__emergencyVerification.appearance());
    const sourceAlphas = await page.evaluate(() => (globalThis as any).__lightPreviewSourceAlphas());
    assert.ok(changedAppearance.length && changedAppearance.every((m: any) => m.red === 0), 'Actual lens preview still has red pixels.');
    for (const [index, appearance] of changedAppearance.entries()) {
      assert.deepEqual(appearance.referenceSample, appearance.convertedSample, 'Converted lens does not match the original opposite side.');
      assert.deepEqual(appearance.referenceSample.slice(0, 3), [33, 81, 222]);
      assert.equal(appearance.referenceSample[3], sourceAlphas[0]);
      assert.equal(appearance.convertedSample[3], sourceAlphas[1]);
    }
    const shadeToggle = editor.getByRole('checkbox', { name: 'Match shade and brightness', exact: true });
    await shadeToggle.uncheck();
    await expect.poll(async () => {
      const state = await page.evaluate(() => (globalThis as any).__emergencyVerification.appearance());
      return state.some((m: any) => JSON.stringify(m.referenceSample) !== JSON.stringify(m.convertedSample));
    }).toBe(true);
    await shadeToggle.check();
    await expect.poll(async () => {
      const state = await page.evaluate(() => (globalThis as any).__emergencyVerification.appearance());
      return state.length > 0 && state.every((m: any) => JSON.stringify(m.referenceSample) === JSON.stringify(m.convertedSample));
    }).toBe(true);
    console.log('Actual lens DataTexture has zero red pixels; testing YTD download.');
    const appearanceDownload = page.waitForEvent('download');
    await editor.getByRole('button', { name: 'Export light changes', exact: true }).click();
    const nativeDownload = await appearanceDownload; const nativePath = path.join(destination, 'actual-appearance.zip'); await nativeDownload.saveAs(nativePath);
    const actualFiles = unzipSync(new Uint8Array(await readFile(nativePath)));
    const ytd = uploads.find(f => /\.ytd$/i.test(f.name))!;
    assert.notDeepEqual(actualFiles[ytd.name], new Uint8Array(ytd.buffer), 'Appearance export retained original YTD.');
    for (const file of uploads.filter(f => /\.yft$/i.test(f.name))) assert.deepEqual(actualFiles[file.name], new Uint8Array(file.buffer));
    const actualReport = JSON.parse(strFromU8(actualFiles['emergency-lights-report.json']));
    assert.equal(actualReport.colorMode, 'match_shade_and_brightness');
    assert.ok(actualReport.changes.some((c: any) => c.texture === 'elektra_lsn' && c.shadeMatch?.color === '#2151DE'));
    assert.ok(actualReport.changes.some((c: any) => c.texture === 'elektra_lsn' && c.sourcePixelsAfter === 0));
    await writeFile(path.join(destination, 'appearance-evidence.json'), JSON.stringify({ originalAppearance, changedAppearance, report: actualReport }, null, 2));
  }
  // Preserve useful viewport room when all editor panels compete, at wide and narrow widths.
  for (const width of [1600, 900, 600]) {
    const beforeFrames = await page.evaluate(() => (globalThis as any).__emergencyVerification.renderer.info.render.frame);
    await page.setViewportSize({ width, height: 1000 });
    const handle = page.getByRole('separator', { name: 'Resize Emergency Lights editor', exact: true });
    await handle.focus(); await page.keyboard.press(width < 768 ? 'ArrowDown' : 'ArrowRight');
    const bounds = await viewport.boundingBox(); assert.ok(bounds && bounds.width > 100 && bounds.height > 100);
    await page.waitForFunction(frame => (globalThis as any).__emergencyVerification.renderer.info.render.frame > frame, beforeFrames);
    console.log('Verified panel reflow at width', width);
  }
  // New-scene import clears metadata, selection, color drafts and the old light inventory.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: /New Scene \(Default Cube\)/ }).click();
  await expect(editor.getByText('No native vehicle imported', { exact: true })).toBeVisible();
  await expect(editor.getByRole('checkbox', { name: 'Select Corona / Siren 1', exact: true })).toHaveCount(0);
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, actualInputs: inputs, generatedMetaFixtures: true,
    gpuMode: process.env.BROWSER_HARDWARE_GPU === '1' ? 'D3D11' : 'SwiftShader',
    pointerSelectionTested,
    checks: ['automatic scan', 'list multi-select', ...(pointerSelectionTested ? ['real 3D pointer and Shift-add selection'] : ['occluded emitter list fallback']), 'META preview preserves authored materials', 'RAV4 actual YTD lens preview/export when supplied', 'matching shade/brightness on both sides and reversible mode toggle', 'reset', 'native-preserving META ZIP download', 'panel keyboard resizing at 1600/900/600', 'new-scene reset'], errors }, null, 2));
  console.log(JSON.stringify({ completed: true, destination, errors }));
} catch (error) {
  if (activePage) {
    await writeFile(path.join(destination, 'failure.json'), JSON.stringify({ errors, status: await activePage.getByTestId('studio-status').textContent().catch(() => ''),
      panel: await activePage.getByRole('region', { name: 'Emergency Lights editor' }).innerText().catch(() => '') }, null, 2));
    // Do not obscure a failure by waiting on software-GPU screenshot readback.
  }
  throw error;
} finally { await browser.close(); }
