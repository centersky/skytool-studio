import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { inspectAdvancedUv } from '../server/nativeUv.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { islandEditBlocker, nativeIslandFaces, uvBounds, type VisualUvIsland } from '../src/utils/visualUv.ts';

const expect = baseExpect.configure({ timeout: 90000 });
const [modelPath, dictionaryPath] = process.argv.slice(2);
if (!modelPath || !dictionaryPath) throw new Error('Usage: verify-advanced-uv-browser.ts vehicle.yft vehicle.ytd');
const modelBytes = new Uint8Array(await readFile(modelPath));
const model = await parseUploadedVehicleBuffer(path.basename(modelPath), modelBytes.buffer.slice(modelBytes.byteOffset, modelBytes.byteOffset + modelBytes.byteLength));
const inspection = await inspectAdvancedUv([{ name: path.basename(modelPath), bytes: modelBytes }]);
const target = model.uvLayoutAnalysis!.paintableTextureTargets!.find(target => inspection.components.some(component => !component.unsupported.length && component.targets.includes(target.textureName) && component.texture !== target.textureName))!;
assert.ok(target);
const candidates = inspection.components.filter(component => !component.unsupported.length && component.targets.includes(target.textureName) && component.texture !== target.textureName);
const component = candidates.find(component => component.parts.length === 1 && component.parts[0] === 'bumper_f') || candidates.find(component => component.parts.length === 1) || candidates[0];
assert.ok(component);
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/advanced-uv-browser', path.basename(modelPath, '.yft'));
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: .5 });
  page.setDefaultTimeout(90000); await page.addInitScript('globalThis.__name = (target) => target;');
  // Exercise a stable editor session; build/docs activity must not reload QA through Vite HMR.
  await page.routeWebSocket('**', () => {});
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) console.log(`Browser navigation: ${frame.url()}`); });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const raycaster = new THREE.Raycaster();';
    assert.ok(body.includes(marker), 'Run against the Vite dev server.');
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__visualUvVerification = { THREE, camera, renderer, raycaster, getNodes: () => nodesRef.current, getState: () => stateRef.current };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app'); await page.screenshot();
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await page.locator('input[type=file]').first().setInputFiles([path.resolve(modelPath), path.resolve(dictionaryPath)]);
  await expect(page.getByTestId('studio-status')).toContainText(`from "${path.basename(dictionaryPath)}"`);
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  console.log('Imported real vehicle and complete YTD.');
  await page.getByTestId('livery-texture-target').selectOption(target.textureName);
  const slots = await page.getByTestId('texture-slot-list').getByRole('button').count();
  const exportTemplate = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('btn-export-template-png').click()]);
    return readFile((await download.path())!);
  };
  const originalTemplate = await exportTemplate();
  await page.getByRole('button', { name: 'Existing livery', exact: true }).click();
  const originalLivery = await page.getByRole('img', { name: `${target.textureName} existing livery`, exact: true }).getAttribute('src');
  await page.getByRole('button', { name: 'Template', exact: true }).click();
  await page.getByTestId('open-advanced-uv').click();
  const editor = page.getByTestId('visual-uv-editor'); await expect(editor).toBeVisible();
  await expect(editor.getByRole('spinbutton')).toHaveCount(0);
  const selectable = model.uvLayoutAnalysis!.boneIslands!.filter(item => item.textureTarget === target.textureName && item.partId && item.triangleIndices && !islandEditBlocker(model.parts, item as VisualUvIsland)
    && [...nativeIslandFaces(model.parts.find(part => part.id === item.partId)!, item as VisualUvIsland).keys()].every(id => inspection.components.some(component => component.id === id && !component.unsupported.length)));
  const hit = await page.evaluate(candidates => {
    const api = (globalThis as any).__visualUvVerification, { camera, renderer, raycaster, THREE } = api, nodes = api.getNodes();
    const rect = renderer.domElement.getBoundingClientRect(), meshes: any[] = [];
    nodes.partMeshes.forEach((items: any[], id: string) => { if (nodes.partGroups.get(id)?.visible) meshes.push(...items); });
    for (const candidate of candidates) for (const mesh of nodes.partMeshes.get(candidate.partId) || []) {
      for (let sample = 0; sample < Math.min(candidate.triangles.length, 35); sample++) {
        const face = candidate.triangles[Math.floor(sample * candidate.triangles.length / Math.min(candidate.triangles.length, 35))];
        const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index, center = new THREE.Vector3();
        for (let corner = 0; corner < 3; corner++) { const vertex = index ? index.getX(face * 3 + corner) : face * 3 + corner; center.add(new THREE.Vector3().fromBufferAttribute(position, vertex)); }
        mesh.localToWorld(center.multiplyScalar(1 / 3)); center.project(camera);
        const x = rect.x + (center.x + 1) * .5 * rect.width, y = rect.y + (1 - center.y) * .5 * rect.height;
        if (center.z > 1 || x < rect.x + 65 || x > rect.right - 60 || y < rect.y + 70 || y > rect.bottom - 35) continue;
        raycaster.setFromCamera(new THREE.Vector2(center.x, center.y), camera);
        const hit = raycaster.intersectObjects(meshes, false)[0];
        if (hit?.object.userData.partId === candidate.partId && candidate.triangles.includes(hit.faceIndex)) return { x, y, islandId: candidate.id, partId: candidate.partId };
      }
    }
    return null;
  }, selectable.map(island => ({ id: island.id, partId: island.partId!, triangles: Array.from(island.triangleIndices!) })));
  assert.ok(hit, 'No visible supported UV island was selectable in the real vehicle viewport');
  console.log(`Found visible native island ${hit.islandId}.`);
  await page.mouse.click(hit.x, hit.y);
  await expect(editor.getByTestId('uv-selection')).toContainText(model.parts.find(part => part.id === hit.partId)!.boneName);
  const island = selectable.find(item => item.id === hit.islandId)!;
  const bounds = uvBounds(island.uvTriangles), canvas = editor.getByTestId('visual-uv-canvas');
  const point = [0, 1].map(axis => (island.uvTriangles[axis] + island.uvTriangles[axis + 2] + island.uvTriangles[axis + 4]) / 3);
  const rect = (await canvas.boundingBox())!, x = rect.x + point[0] * rect.width, y = rect.y + (1 - point[1]) * rect.height;
  const getUvs = () => page.evaluate(partId => {
    const nodes = (globalThis as any).__visualUvVerification.getNodes(); return Array.from(nodes.partMeshes.get(partId)[0].geometry.getAttribute('uv').array) as number[];
  }, hit.partId);
  const originalUvs = await getUvs();
  const equalUvs = async (expected: number[]) => page.evaluate(({ id, expected }) => {
    const array = (globalThis as any).__visualUvVerification.getNodes().partMeshes.get(id)[0].geometry.getAttribute('uv').array;
    return array.length === expected.length && expected.every((value, index) => value === array[index]);
  }, { id: hit.partId, expected });
  const dragIsland = async (dx: number, dy: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up(); };
  await dragIsland(Math.min(12, Math.max(2, (1 - bounds.u - bounds.width) * rect.width * .25)), 0);
  await expect(editor.getByRole('button', { name: 'Cancel changes', exact: true })).toBeEnabled();
  await expect.poll(() => equalUvs(originalUvs), { message: 'Dragging must update the real GPU UV buffer' }).toBe(false);
  await editor.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  await expect.poll(() => equalUvs(originalUvs), { message: 'Cancel must restore the exact original live mesh UVs' }).toBe(true);
  console.log('Verified real 3D selection, live UV drag and exact cancel.');
  const toolDrag = async (from: number[], to: number[]) => {
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + from[0] * box.width, box.y + (1 - from[1]) * box.height); await page.mouse.down();
    await page.mouse.move(box.x + to[0] * box.width, box.y + (1 - to[1]) * box.height, { steps: 8 }); await page.mouse.up();
  };
  const center = [bounds.u + bounds.width / 2, bounds.v + bounds.height / 2];
  const scaledPoint = point.map((value, axis) => center[axis] + (value - center[axis]) * .85);
  await editor.getByRole('button', { name: 'Scale', exact: true }).click(); await toolDrag(point, scaledPoint);
  await expect.poll(() => equalUvs(originalUvs), { message: 'Scale must update the live mesh' }).toBe(false); const scaledUvs = await getUvs();
  const angle = .1, dx = scaledPoint[0] - center[0], dy = scaledPoint[1] - center[1];
  const rotatedPoint = [center[0] + Math.cos(angle) * dx - Math.sin(angle) * dy, center[1] + Math.sin(angle) * dx + Math.cos(angle) * dy];
  await editor.getByRole('button', { name: 'Rotate', exact: true }).click(); await toolDrag(scaledPoint, rotatedPoint);
  await expect.poll(() => equalUvs(scaledUvs), { message: 'Rotate must update the live mesh' }).toBe(false);
  await editor.getByRole('button', { name: 'Move', exact: true }).click(); await toolDrag(rotatedPoint, [rotatedPoint[0] + .002, rotatedPoint[1] + .002]);
  const draftBeforeShading = await getUvs();
  await page.getByRole('button', { name: 'Solid', exact: true }).click(); await page.getByRole('button', { name: 'Rendered', exact: true }).click();
  await expect.poll(() => equalUvs(draftBeforeShading), { message: 'Shading controls must preserve the live UV draft' }).toBe(true);
  await page.getByTestId('open-advanced-uv').click(); await expect(editor).toBeVisible();
  await expect(page.getByTestId('studio-status')).toContainText('Save UV changes or cancel the draft');
  await expect(editor.getByTestId('save-visual-uv')).toBeEnabled();
  await page.screenshot({ path: path.join(destination, 'visual-draft-and-vehicle.png') });
  await editor.getByTestId('save-visual-uv').click();
  await expect(page.getByTestId('studio-status')).toContainText('native UV edit(s). Model reopened and validated');
  await expect(editor).toHaveAttribute('aria-busy', 'false');
  await page.getByTestId('open-advanced-uv').click();
  await expect(page.getByTestId('texture-slot-list').getByRole('button')).toHaveCount(slots);
  assert.notDeepEqual(await exportTemplate(), originalTemplate, 'The template did not change after an actual native remap');
  await page.getByRole('button', { name: 'Existing livery', exact: true }).click();
  assert.equal(await page.getByRole('img', { name: `${target.textureName} existing livery`, exact: true }).getAttribute('src'), originalLivery, 'Original livery artwork was lost');
  await page.getByRole('button', { name: 'Template', exact: true }).click();
  await page.screenshot({ path: path.join(destination, 'edited-template-and-vehicle.png') });
  console.log('Verified native apply, changed template, retained artwork and complete texture inventory.');
  await page.getByTestId('open-ready-paint-export').click();
  await expect(page.getByRole('dialog')).toContainText('Advanced UV — Validated native edits');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.getByTestId('export-ready-paint-zip').click()]);
  const file = path.join(destination, download.suggestedFilename()); await download.saveAs(file);
  const output = unzipSync(await readFile(file)), report = JSON.parse(strFromU8(output['validation-report.json']));
  assert.notDeepEqual(output[path.basename(modelPath)], modelBytes, 'The export silently substituted the original YFT');
  assert.equal(report.mode, 'B_bounded_native_uv_edit'); assert.equal(report.nativeUv.independentReopen, 'passed');
  assert.equal(report.dictionaries[0].sourceTextures, report.dictionaries[0].exportedTextures);
  for (const texture of report.dictionaries[0].textureInventory.filter((texture: { status: string }) => texture.status === 'preserved')) assert.equal(texture.sha256, texture.originalSha256);
  await expect(page.getByRole('dialog')).toHaveCount(0); // Successful export closes itself.
  await page.getByTestId('revert-advanced-uv').click();
  await expect(page.getByTestId('studio-status')).toContainText('Restored original vehicle UVs');
  assert.deepEqual(await exportTemplate(), originalTemplate, 'Restoring originals did not restore the exact template');
  await expect(page.getByTestId('texture-slot-list').getByRole('button')).toHaveCount(slots);
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, selectedIsland: hit, visual3dSelection: true, mouseTools: ['move', 'rotate', 'scale'], liveGpuUvUpdate: true, shadingPreservesDraft: true, unsavedExitBlocked: true, cancelRestoresExactUvs: true, originalTemplateRestoredExactly: true,
    artworkRetained: true, texturesRetained: slots, modifiedNativeExport: true, file, report, browserErrors: errors }, null, 2));
  console.log(`Verified native vehicle ZIP and exact original-template restoration: ${file}`);
} catch (error) {
  for (const [index, page] of browser.contexts().flatMap(context => context.pages()).entries()) { console.log(`Failure page ${index}: ${page.url()}`); await page.screenshot({ path: path.join(destination, `failure-${index}.png`) }); }
  throw error;
} finally { await browser.close(); }
