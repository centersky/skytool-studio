import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 90000 }), inputs = process.argv.slice(2), output = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/workspaces');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling'] });
const errors: string[] = [], fileHashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: .7 });
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/src/App.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text(), marker = 'const fiveMExportReadiness ='; assert.ok(body.includes(marker), 'Run against Vite dev server');
    body = body.replace(marker, `globalThis.__workspaceApp={ready:()=>!isImporting&&!emergencyScanning,read:()=>({studioWorkspace,interactionMode,gizmoMode,activePropTab,selectedPartId,parts,materials,rigState,textureTransform,stamps,photoshopLayers,historyIndex,activeLiveryTextureTarget,emergencyEdits,emergencyControls,emergencySelected,emergencyPlaybackEnabled,photoSettings,showAdvancedUv,draft:uvEditPreview?[...uvEditPreview].map(([id,v])=>[id,v.channel,Array.from(v.uvs)]):null,assets:originalVehicleAssetsRef.current.map(a=>[a.name,a.buffer.byteLength])}),tryLegacyLivery:async()=>{await handleRunAiGenerate('Legacy generation must stay disabled');await applyLiveryVariationSpec(variations[0],'legacy-test');}};\n${marker}`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/components/VisualUvEditor.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text(), marker = 'const dirty = transforms.size > 0;'; assert.ok(body.includes(marker));
    body = body.replace(marker, `globalThis.__workspaceDraft={seed:()=>{const island=visible.find(item=>!islandEditBlocker(parts,item));if(!island)throw Error('No editable actual UV island');setSelectedId(island.id);setTransforms(new Map([[island.id,[1,0,0,1,.00001,0]]]));},read:()=>[...transforms]};\n${marker}`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text(), marker = 'const raycaster = new THREE.Raycaster();'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}\nglobalThis.__workspaceGeometry=()=>[...(nodesRef.current?.partMeshes||[])].map(([id,meshes])=>[id,meshes.map(mesh=>[mesh.geometry.uuid,mesh.geometry.getAttribute('position')?.count,mesh.geometry.getAttribute('uv')?.count])]);`);
    await route.fulfill({ response, body });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  const tabs = page.getByRole('tablist', { name: 'Skytool Workspaces', exact: true });
  await expect(tabs).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('generate-ai-livery-btn')).toHaveCount(0);
  const legacyBefore = await page.evaluate(() => JSON.stringify((globalThis as any).__workspaceApp.read()));
  await page.evaluate(() => (globalThis as any).__workspaceApp.tryLegacyLivery());
  assert.equal(await page.evaluate(() => JSON.stringify((globalThis as any).__workspaceApp.read())), legacyBefore, 'Legacy generation/application changed the existing scene');
  assert.deepEqual(await tabs.getByRole('tab').allTextContents(), ['Model', 'Livery', 'UV Editor', 'Materials', 'Lights', 'Extras', 'Photoshoot']);
  const choose = async (name: string) => { await tabs.getByRole('tab', { name, exact: true }).click(); await expect(tabs.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true'); };
  const initialFiles = await fileHashes();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), uvs = new Float32Array([.1, .2, .8, .2, .1, .9]), bytes = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(uvs.buffer)]);
  const fixture = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: uvs.byteLength }], buffers: [{ byteLength: bytes.byteLength, uri: `data:application/octet-stream;base64,${bytes.toString('base64')}` }] };
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: /Import \.YFT \/ \.YTD \/ \.OBJ \/ \.GLB/ }).click();
  await (await chooser).setFiles(inputs.length ? inputs.map(file => path.resolve(file)) : { name: 'workspace-regression.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(fixture)) });
  await expect.poll(() => page.evaluate(() => (globalThis as any).__workspaceApp?.ready())).toBe(true);
  await expect(page.getByTestId('cancel-import')).toBeHidden();
  const app = () => page.evaluate(() => (globalThis as any).__workspaceApp.read());
  await expect.poll(async () => (await app()).parts.some((part: any) => part.name !== 'Cube')).toBe(true);
  await choose('Materials'); await page.getByLabel('Base Color', { exact: true }).fill('#2468ac');
  let lightingPreference = false;
  if (inputs.length) {
    await choose('Lights'); const playback = page.getByTestId('toggle-emergency-playback');
    if (await playback.isEnabled()) { await playback.click(); lightingPreference = true; }
    await choose('Photoshoot'); await page.getByRole('slider', { name: 'Photo lighting', exact: true }).fill('1.15');
    await page.getByRole('combobox', { name: 'Photo resolution', exact: true }).selectOption('hd');
  }
  await choose('Model'); await page.getByRole('combobox', { name: 'Interaction Mode', exact: true }).selectOption('EDIT');
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await page.keyboard.press('g');
  await expect.poll(async () => (await app()).gizmoMode).toBe('translate');
  const canvas = page.getByTestId('three-viewport-canvas').locator('canvas');
  await canvas.evaluate(element => { element.dataset.workspaceIdentity = 'same-viewport'; });
  let draft: unknown = null;
  if (inputs.some(file => /\.yft$/i.test(file))) {
    await choose('UV Editor'); await page.getByTestId('open-advanced-uv').click(); await expect(page.getByTestId('visual-uv-editor')).toBeVisible();
    await page.evaluate(() => (globalThis as any).__workspaceDraft.seed());
    await expect.poll(async () => (await app()).draft?.length || 0).toBeGreaterThan(0); draft = await page.evaluate(() => (globalThis as any).__workspaceDraft.read());
    await choose('Model');
  }
  const state = await app();
  const geometry = await page.evaluate(() => (globalThis as any).__workspaceGeometry());
  const project = (value: any) => { const { studioWorkspace, interactionMode, gizmoMode, activePropTab, ...data } = value; return data; };
  const baseline = project(state);
  const visiblePanels = () => page.locator('[data-workspace-panel]').evaluateAll(elements => elements.filter(element => element.getBoundingClientRect().width && element.getBoundingClientRect().height).map(element => element.getAttribute('data-workspace-panel')));
  for (const name of ['Livery', 'UV Editor', 'Materials', 'Lights', 'Extras', 'Photoshoot', 'Model']) {
    await choose(name);
    await expect(canvas).toHaveAttribute('data-workspace-identity', 'same-viewport');
    const panels = await visiblePanels();
    assert.ok(panels.includes('properties')); assert.equal(panels.includes('ai'), name === 'Livery'); assert.equal(panels.includes('uv'), name === 'UV Editor');
    const extrude = page.getByRole('button', { name: 'Extrude Region (E)', exact: true });
    if (name === 'Model') await expect(extrude).toBeVisible(); else await expect(extrude).toBeHidden();
    if (name === 'Lights') await expect(page.getByRole('region', { name: 'Emergency Lights editor', exact: true })).toBeVisible();
    if (name === 'Extras') await expect(page.getByRole('region', { name: 'Vehicle extras', exact: true })).toBeVisible();
    if (name === 'Photoshoot') { await expect(page.getByRole('region', { name: 'Photoshooting studio', exact: true })).toBeVisible(); await expect(page.getByTestId('outliner-panel')).toBeVisible(); }
    await page.screenshot({ path: path.join(output, `${name.toLowerCase().replace(' ', '-')}.png`), timeout: 120000 });
    assert.deepEqual(project(await app()), baseline, `${name} changed project data`);
    assert.deepEqual(await page.evaluate(() => (globalThis as any).__workspaceGeometry()), geometry, `${name} rebuilt vehicle geometry`);
  }
  assert.equal((await app()).interactionMode, 'EDIT'); assert.equal((await app()).gizmoMode, 'translate');
  if (draft) { await choose('UV Editor'); assert.deepEqual(await page.evaluate(() => (globalThis as any).__workspaceDraft.read()), draft, 'Concealing UV panel discarded its draft'); await choose('Model'); }
  // Keyboard navigation belongs to the workspace tablist, without running mesh shortcuts.
  await tabs.getByRole('tab', { name: 'Model', exact: true }).focus(); await page.keyboard.press('ArrowRight'); await expect(tabs.getByRole('tab', { name: 'Livery', exact: true })).toBeFocused();
  await page.keyboard.press('End'); await expect(tabs.getByRole('tab', { name: 'Photoshoot', exact: true })).toBeFocused(); await page.keyboard.press('Home');
  await expect(tabs.getByRole('tab', { name: 'Model', exact: true })).toBeFocused();
  const modeBeforeTab = (await app()).interactionMode; await page.keyboard.press('Tab'); assert.equal((await app()).interactionMode, modeBeforeTab);
  await choose('UV Editor'); await expect(page.getByRole('region', { name: 'UV template' })).toBeVisible();
  await choose('Model');
  if (!inputs.length) {
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'More export formats', exact: true }).click(); await page.getByRole('menuitem', { name: 'Export Binary glTF (.glb)', exact: true }).click();
    const glb = await readFile((await (await download).path())!); assert.equal(glb.readUInt32LE(0), 0x46546c67);
    await writeFile(path.join(output, 'workspace-fixture.glb'), glb);
    const document = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    const primitive = document.meshes.flatMap((mesh: any) => mesh.primitives).find((item: any) => item.attributes.TEXCOORD_0 !== undefined); assert.ok(primitive, 'Actual source UV0 is missing from export');
    const accessor = document.accessors[primitive.attributes.TEXCOORD_0], view = document.bufferViews[accessor.bufferView];
    const start = 28 + glb.readUInt32LE(12) + (view.byteOffset || 0) + (accessor.byteOffset || 0), actualUvs: number[] = [];
    for (let index = 0; index < accessor.count; index++) for (let axis = 0; axis < 2; axis++) actualUvs.push(glb.readFloatLE(start + index * (view.byteStride || 8) + axis * 4));
    assert.deepEqual(actualUvs, Array.from(uvs)); assert.equal(document.accessors[primitive.indices ?? primitive.attributes.POSITION].count, 3);
  }
  const account = await page.getByRole('region', { name: 'Account and Studio Credits' }).boundingBox(), exporter = await page.getByTestId('studio-export-actions').boundingBox();
  assert.ok(account && account.x > 1200 && account.y < 50); assert.ok(exporter && exporter.x > 1200 && exporter.y > 900);
  await page.getByTestId('studio-credits-button').click(); await expect(page.getByRole('dialog', { name: 'Studio Credits', exact: true })).toBeVisible(); await page.getByRole('button', { name: 'Close Studio Credits', exact: true }).click();
  for (const width of [900, 600]) { await page.setViewportSize({ width, height: 900 }); await choose('UV Editor'); await expect(canvas).toBeVisible(); const main = await page.locator('main').boundingBox(), viewport = await page.getByTestId('workspace-viewport').boundingBox(); assert.ok(main && viewport && viewport.width > 80 && viewport.height > 80); await page.screenshot({ path: path.join(output, `narrow-${width}.png`) }); }
  assert.deepEqual(await fileHashes(), initialFiles); assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'report.json'), JSON.stringify({ completed: true, tabs: 7, liveryV1Available: true, legacyLiveryDisabled: true, sameViewport: true, vehicleGeometryNotRebuilt: true, workspacePreferences: true, projectStateUnchanged: true, nativeDraftPreserved: !!draft, enabledLightingPreferencePreserved: lightingPreference, nonDefaultPhotoSettingsPreserved: inputs.length > 0,
    originalFilesUnchanged: true, exactFixtureUvsExported: !inputs.length, contextualTools: true, keyboardNavigation: true, fileImport: true, accountTopRight: true, exportBottomRight: true, responsive: [1600, 900, 600], errors }, null, 2));
  console.log(`Workspace navigation, state, tools and layout verified: ${output}`);
} catch (error) { for (const page of browser.contexts().flatMap(context => context.pages())) await page.screenshot({ path: path.join(output, 'failure.png') }); throw error; }
finally { await browser.close(); }
