import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const expect = baseExpect.configure({ timeout: 120000 }), inputs = process.argv.slice(2);
if (!inputs.some(file => /\.yft$/i.test(file))) throw new Error('Supply actual YFT and original YTD.');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/photoshooting-verification', path.basename(inputs[0], '.yft'));
await mkdir(destination, { recursive: true });
const hashes = async () => Promise.all(inputs.map(async file => createHash('sha256').update(await readFile(file)).digest('hex')));
const originals = await hashes(), errors: string[] = [], warnings: string[] = [];
let phase = 'import';
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1.5 });
  page.setDefaultTimeout(120000); await page.addInitScript(`globalThis.__name = target => target;
    globalThis.__photoHash = input => { const data = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input.buffer || input, input.byteOffset || 0, input.byteLength); let hash = 2166136261; for (const byte of data) hash = Math.imul(hash ^ byte, 16777619); return hash >>> 0; };`);
  await page.routeWebSocket('**', () => {});
  page.on('pageerror', error => errors.push(`${phase}: ${error.message}`));
  page.on('console', message => { const value = message.text(); if (/Shader Error|GL_INVALID|CONTEXT_LOST|Feedback loop/.test(value)) errors.push(`${phase}: ${value}`); else if (/WebGLProgram|WebGLRenderer/.test(value)) warnings.push(value); });
  // Read-only test observation. No verification API or graphics switches enter production.
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const headless = /const isHeadless =\s*navigator.webdriver \|\| \/HeadlessChrome\/i.test\(navigator.userAgent\);/;
    assert.match(body, headless); body = body.replace(headless, 'const isHeadless = false;');
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}\nglobalThis.__photoView={renderer,scene,camera,controls:orbitControls,THREE,nodes:()=>nodesRef.current,dirty:()=>{dirtyFramesRef.current=2;},isPhoto:()=>!!stateRef.current.photoSettings,emitterCount:()=>emergencyPlaybackRef.current?.emitterCount||0,renderedHelpers:[],probeRenders:0,probeVehicleMeshes:0,photoSurfaceCount:0,photoEnvironment:null};
      const photoOriginalRender=renderer.render.bind(renderer);renderer.render=(subject,eye)=>{if(stateRef.current.photoSettings){subject.traverseVisible(object=>{if(object.userData.editorOverlay||object.isLine||object.isPoints||object===overlaysGroupRef.current||object===selectionBoxHelperRef.current)globalThis.__photoView.renderedHelpers.push(object.name||object.type);});
      if(subject!==scene&&subject.getObjectByName('honeycomb_ceiling_leds')){globalThis.__photoView.probeRenders++;subject.traverse(object=>{if(object.userData.isImportedVehicleMesh)globalThis.__photoView.probeVehicleMeshes++;});}
      if(subject===scene&&renderer.getRenderTarget()===null){globalThis.__photoView.photoEnvironment=scene.environment?.uuid;let count=0;for(const meshes of nodesRef.current?.partMeshes.values()||[])for(const mesh of meshes)if(mesh.material.clearcoat>=.95&&mesh.material!==mesh.userData.boundYtdMaterial)count++;globalThis.__photoView.photoSurfaceCount=Math.max(count,globalThis.__photoView.photoSurfaceCount);}}
      return photoOriginalRender(subject,eye);};`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/App.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text(); const marker = 'const fiveMExportReadiness ='; assert.ok(body.includes(marker));
    body = body.replace(marker, `globalThis.__photoApp={ready:()=>!isImporting&&!emergencyScanning,read:()=>({parts,materials,rigState,selectedPartId,interactionMode,activeWorkspace,showEmergencyLights,emergencyPlaybackEnabled,emergencyPlaybackMode,emergencyPlaybackStrength,activeLiveryTextureTarget,textureTransform,stamps,photoshopLayers,historyIndex,showAdvancedUv,
      entries:ytdEntries.map(entry=>[entry.name,entry.width,entry.height,globalThis.__photoHash(JSON.stringify(entry))]),
      assets:originalVehicleAssetsRef.current.map(asset=>[asset.name,globalThis.__photoHash(asset.buffer)]),
      draft:uvEditPreview?[...uvEditPreview].map(([id,value])=>[id,value.channel,globalThis.__photoHash(value.uvs)]):null})};\n${marker}`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/components/VisualUvEditor.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text(); const marker = 'const dirty = transforms.size > 0;'; assert.ok(body.includes(marker));
    // Seed a real React UV edit transaction to detect an accidental panel unmount.
    body = body.replace(marker, `globalThis.__photoDraft={seed:()=>{const island=visible.find(item=>!islandEditBlocker(parts,item)); if(!island)throw Error('No editable source island');setSelectedId(island.id);setTransforms(new Map([[island.id,[1,0,0,1,.00001,0]]]));},read:()=>[...transforms]};\n${marker}`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/three/photoFloorReflection.ts*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const marker = 'if (!uniforms.photoFloorEnabled.value) return;'; assert.ok(body.includes(marker));
    body = body.replace(marker, `if(globalThis.__disablePhotoFloor)uniforms.photoFloorEnabled.value=0;${marker}`);
    const draw = 'reflector.onBeforeRender('; assert.ok(body.includes(draw));
    body = body.replace(draw, `globalThis.__floorReflectionDraws=(globalThis.__floorReflectionDraws||0)+1;globalThis.__floorHiddenInCapture=!floor.visible;${draw}`);
    await route.fulfill({ response, body });
  });
  await page.route('**/src/three/photoOcclusion.ts*', async route => {
    const response = await route.fetch(); let body = await response.text();
    const marker = 'const render = (draw) => {'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}if(globalThis.__disablePhotoAO)return draw();globalThis.__photoAODraws=(globalThis.__photoAODraws||0)+1;`);
    await route.fulfill({ response, body });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 });
  await expect.poll(() => page.evaluate(() => (globalThis as any).__photoApp?.ready()), { timeout: 300000 }).toBe(true);
  await expect(page.getByRole('navigation', { name: 'Skytool Workspaces' }).getByRole('tab')).toHaveCount(5);
  for (const name of ['Modeling', 'Sculpting', 'UV Editing', 'Texture Paint', 'Shading', 'Rendering']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  const appState = () => page.evaluate(() => (globalThis as any).__photoApp.read());
  const viewState = () => page.evaluate(() => {
    const api = (globalThis as any).__photoView;
    return { camera: api.camera.toJSON().object, target: api.controls.target.toArray(), size: api.renderer.getSize(new api.THREE.Vector2()).toArray(), ratio: api.renderer.getPixelRatio(), error: api.renderer.getContext().getError(), geometries: api.renderer.info.memory.geometries, textures: api.renderer.info.memory.textures,
      environment: api.scene.environment?.uuid, environmentIntensity: api.scene.environmentIntensity, shadows: api.renderer.shadowMap.enabled, exposure: api.renderer.toneMappingExposure };
  });
  const fingerprint = () => page.evaluate(() => {
    const api = (globalThis as any).__photoView, hash = (globalThis as any).__photoHash, out: Record<string, number> = {}, seen = new Set();
    for (const [id, meshes] of api.nodes().partMeshes) for (const [index, mesh] of meshes.entries()) {
      for (const name of ['position', 'normal', 'uv', 'uv2']) { const value = mesh.geometry.getAttribute(name); if (value) out[`${id}:${index}:${name}`] = hash(value.array); }
      if (mesh.geometry.index) out[`${id}:${index}:indices`] = hash(mesh.geometry.index.array);
      const map = mesh.material.map; if (!map?.image || seen.has(map.uuid)) continue; seen.add(map.uuid);
      const canvas = document.createElement('canvas'); canvas.width = map.image.width; canvas.height = map.image.height;
      const context = canvas.getContext('2d')!; context.drawImage(map.image, 0, 0); out[`texture:${map.userData.name || map.uuid}`] = hash(context.getImageData(0, 0, canvas.width, canvas.height).data);
    }
    return out;
  });
  await settle(); const initialAssets = await appState(), initialGeometry = await fingerprint();
  // Existing UV draft and original emergency controls must survive repeated photo sessions.
  await page.getByTestId('toggle-emergency-lights').click();
  const emergencyPanel = page.getByRole('region', { name: 'Emergency Lights editor' });
  if (await emergencyPanel.getByTestId('toggle-emergency-playback').isEnabled()) await emergencyPanel.getByTestId('toggle-emergency-playback').click();
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  await page.getByTestId('open-advanced-uv').click();
  await expect(page.getByTestId('visual-uv-editor')).toBeVisible();
  await page.evaluate(() => (globalThis as any).__photoDraft.seed());
  await expect.poll(async () => (await appState()).draft?.length || 0).toBeGreaterThan(0); await settle();
  const draft = await page.evaluate(() => (globalThis as any).__photoDraft.read());
  const stateBefore = await appState(), dataBefore = await fingerprint(), editorBefore = await viewState();
  const panelsBefore = await page.locator('[data-workspace-panel]').evaluateAll(elements => elements.map(element => ({ id: element.getAttribute('data-workspace-panel'), rect: [element.clientWidth, element.clientHeight] })));
  const layoutBefore = await page.evaluate(() => ({ ...localStorage }));
  const canvasBefore = await page.getByTestId('three-viewport-canvas').evaluate(element => element.querySelector('canvas')!.dataset.photoIdentity = 'original');
  phase = 'garage'; await page.getByTestId('toggle-photoshooting').click();
  const panel = page.getByRole('region', { name: 'Photoshooting studio' }); await expect(panel).toBeVisible(); await settle();
  const photoDefaults = await viewState(); assert.ok(photoDefaults.ratio > 1, 'Exercise capture restoration at a non-default pixel ratio');
  await expect(panel.getByRole('combobox', { name: 'Photo resolution' })).toHaveValue('4k');
  await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('hd');
  const capture = async (filename: string, width: number, height: number) => {
    console.log(`Photo verification: ${filename}`);
    const before = await viewState(); const downloadEvent = page.waitForEvent('download', { timeout: 120000 });
    await panel.getByRole('button', { name: 'Capture PNG', exact: true }).click();
    const download = await downloadEvent, file = path.join(destination, filename); assert.match(download.suggestedFilename(), /_photo\.png$/);
    await download.saveAs(file); await expect(panel.getByRole('button', { name: 'Capture PNG', exact: true })).toBeEnabled();
    const image = await loadImage(file); assert.equal(image.width, width); assert.equal(image.height, height);
    const canvas = createCanvas(width, height), context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    assert.ok(pixels.every((value, index) => index % 4 !== 3 || value === 255), 'Opaque studio photo contains transparent holes');
    await settle(); const after = await viewState();
    assert.deepEqual(after.size, before.size); assert.equal(after.ratio, before.ratio); assert.equal(after.error, 0);
    assert.equal(after.exposure, before.exposure);
    assert.deepEqual(after.target, before.target); assert.deepEqual(after.camera.matrix, before.camera.matrix);
    return pixels;
  };
  const garage = await capture('garage-hd.png', 1920, 1080);
  const photoQuality = await page.evaluate(() => {
    const api = (globalThis as any).__photoView; return { probeRenders: api.probeRenders, probeVehicleMeshes: api.probeVehicleMeshes, photoSurfaceCount: api.photoSurfaceCount, environment: api.photoEnvironment };
  });
  assert.ok(photoQuality.probeRenders > 0 && photoQuality.photoSurfaceCount > 0);
  assert.equal(photoQuality.probeVehicleMeshes, 0, 'Reflection probe contains the vehicle itself');
  assert.notEqual(photoQuality.environment, editorBefore.environment, 'Garage still reflects the generic editor environment');
  await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('4k'); await capture('garage-4k.png', 3840, 2160);
  await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('hd');
  phase = 'effect-contribution';
  const difference = (left: Uint8ClampedArray, right: Uint8ClampedArray) => {
    let sum = 0; for (let index = 0; index < left.length; index += 4) sum += Math.abs(left[index] - right[index]) + Math.abs(left[index + 1] - right[index + 1]) + Math.abs(left[index + 2] - right[index + 2]);
    return sum / (left.length / 4 * 3);
  };
  await page.evaluate(() => { (globalThis as any).__disablePhotoFloor = true; (globalThis as any).__photoView.dirty(); }); await settle();
  const withoutReflection = await capture('garage-without-reflection-hd.png', 1920, 1080), reflectionDifference = difference(garage, withoutReflection);
  assert.ok(reflectionDifference > .1, 'Actual floor reflection has no measurable image contribution');
  await page.evaluate(() => { (globalThis as any).__disablePhotoFloor = false; (globalThis as any).__disablePhotoAO = true; (globalThis as any).__photoView.dirty(); }); await settle();
  const withoutAO = await capture('garage-without-ao-hd.png', 1920, 1080), occlusionDifference = difference(garage, withoutAO);
  assert.ok(occlusionDifference > .005, 'Geometry AO has no measurable image contribution');
  await page.evaluate(() => { (globalThis as any).__disablePhotoAO = false; (globalThis as any).__photoView.dirty(); }); await settle();
  const effects = await page.evaluate(() => ({ reflectionDraws: (globalThis as any).__floorReflectionDraws || 0, aoDraws: (globalThis as any).__photoAODraws || 0, floorHidden: (globalThis as any).__floorHiddenInCapture }));
  assert.ok(effects.reflectionDraws && effects.aoDraws && effects.floorHidden);
  await page.screenshot({ path: path.join(destination, 'garage-ui.png') });
  const frame = await page.getByTestId('viewport-frame').boundingBox(); assert.ok(frame && Math.abs(frame.width / frame.height - 16 / 9) < .01);
  for (const name of ['Rear ¾', 'Rear left ¾', 'Front', 'Rear', 'Right side', 'Left side', 'Front left ¾', 'Detail', 'Front ¾']) { await panel.getByRole('button', { name, exact: true }).click(); await settle(); if (name === 'Rear ¾') await capture('garage-rear-hd.png', 1920, 1080); }
  // A pointer click selects an actual part for detail without changing editor selection.
  const picked = await page.evaluate(() => {
    const api = (globalThis as any).__photoView, { THREE, camera, renderer } = api, nodes = api.nodes(), rect = renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const meshes = [...nodes.partMeshes.values()].flat().filter((mesh: any) => { let object = mesh; while (object) { if (!object.visible) return false; object = object.parent; } return true; });
    const hit = ray.intersectObjects(meshes, false)[0]; return hit ? { id: hit.object.userData.partId, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
  });
  assert.ok(picked); await page.mouse.click(picked.x, picked.y); await panel.getByRole('button', { name: 'Detail', exact: true }).click(); await settle();
  await capture('detail-hd.png', 1920, 1080);
  await panel.getByRole('button', { name: 'Front ¾', exact: true }).click(); await settle();
  phase = 'studio'; await panel.getByRole('combobox', { name: 'Photo background' }).selectOption('studio'); await settle();
  const studio = await capture('studio-hd.png', 1920, 1080); assert.notDeepEqual(studio, garage);
  const beacons = panel.getByRole('button', { name: 'Photo beacons', exact: true }); let lightsVerified = false;
  if (await beacons.isEnabled()) {
    phase = 'beacons'; await beacons.click(); await settle();
    assert.ok(await page.evaluate(() => (globalThis as any).__photoView.emitterCount()) > 0);
    const lit = await capture('studio-beacons-hd.png', 1920, 1080); let addedEnergy = 0;
    for (let index = 0; index < lit.length; index += 4) addedEnergy += Math.max(0, lit[index] - studio[index]) + Math.max(0, lit[index + 1] - studio[index + 1]) + Math.max(0, lit[index + 2] - studio[index + 2]);
    assert.ok(addedEnergy > 1000, 'Actual emitters do not illuminate the saved photo'); lightsVerified = true;
  }
  phase = '4k'; await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('4k'); await settle();
  await panel.getByRole('combobox', { name: 'Photo background' }).selectOption('garage'); await settle();
  await capture('garage-beacons-4k.png', 3840, 2160);
  await panel.getByRole('combobox', { name: 'Photo background' }).selectOption('studio'); await settle();
  await capture('studio-4k.png', 3840, 2160);
  await panel.getByRole('combobox', { name: 'Photo resolution' }).selectOption('hd');
  await panel.getByRole('combobox', { name: 'Photo aspect' }).selectOption('portrait'); await settle(); await capture('portrait-hd.png', 1440, 1920);
  await panel.getByRole('combobox', { name: 'Photo aspect' }).selectOption('square'); await settle(); await capture('square-hd.png', 1920, 1920);
  phase = 'exit'; await page.keyboard.press('Tab'); await page.keyboard.press('Delete'); await page.keyboard.press('Control+z');
  await expect.poll(appState).toEqual(stateBefore);
  await panel.getByRole('button', { name: 'Close Photoshooting', exact: true }).click(); await settle();
  await expect.poll(appState).toEqual(stateBefore); assert.deepEqual(await fingerprint(), dataBefore);
  assert.deepEqual(await page.evaluate(() => (globalThis as any).__photoDraft.read()), draft);
  assert.equal(await page.getByTestId('three-viewport-canvas').evaluate(element => element.querySelector('canvas')!.dataset.photoIdentity), canvasBefore);
  const afterExit = await viewState(); assert.deepEqual(afterExit.camera.matrix, editorBefore.camera.matrix); assert.deepEqual(afterExit.target, editorBefore.target);
  assert.equal(afterExit.environment, editorBefore.environment); assert.equal(afterExit.environmentIntensity, editorBefore.environmentIntensity); assert.equal(afterExit.shadows, editorBefore.shadows);
  assert.equal(afterExit.exposure, editorBefore.exposure);
  assert.deepEqual(await page.locator('[data-workspace-panel]').evaluateAll(elements => elements.map(element => ({ id: element.getAttribute('data-workspace-panel'), rect: [element.clientWidth, element.clientHeight] }))), panelsBefore);
  assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), layoutBefore);
  assert.deepEqual(await page.evaluate(() => (globalThis as any).__photoView.renderedHelpers), [], 'Editor helpers entered the photo render');
  for (let index = 0; index < 3; index++) { await page.getByTestId('toggle-photoshooting').click(); await settle(); await page.keyboard.press('Escape'); await settle(); }
  await expect.poll(appState).toEqual(stateBefore); assert.deepEqual(await fingerprint(), dataBefore);
  const afterCycles = await viewState(); assert.ok(afterCycles.geometries <= afterExit.geometries + 1, 'Photo stage geometry leaked across open/close cycles');
  assert.ok(afterCycles.textures <= afterExit.textures + 1, 'Photo stage or bloom textures leaked across open/close cycles');
  phase = 'limits-and-idle'; await page.getByTestId('toggle-photoshooting').click(); await settle();
  const beforeFailure = await viewState();
  await page.evaluate(() => {
    const gl = (globalThis as any).__photoView.renderer.getContext(), original = gl.getParameter.bind(gl);
    (globalThis as any).__restorePhotoGpu = () => { gl.getParameter = original; };
    gl.getParameter = (key: number) => key === gl.MAX_RENDERBUFFER_SIZE ? 1024 : original(key);
  });
  await panel.getByRole('button', { name: 'Capture PNG', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('GPU limit');
  await page.evaluate(() => (globalThis as any).__restorePhotoGpu()); await settle();
  const afterFailure = await viewState(); assert.deepEqual(afterFailure.size, beforeFailure.size); assert.equal(afterFailure.ratio, beforeFailure.ratio);
  assert.deepEqual(afterFailure.camera.matrix, beforeFailure.camera.matrix); assert.equal(afterFailure.error, 0);
  const frameCounter = () => page.evaluate(() => (globalThis as any).__photoView.renderer.info.render.frame);
  await page.waitForTimeout(300); const idleFrame = await frameCounter(); await page.waitForTimeout(400);
  assert.equal(await frameCounter(), idleFrame, 'Steady photo scene keeps submitting identical GPU frames');
  // The photoshooting splitter also works in the existing narrow stacked layout.
  await page.setViewportSize({ width: 600, height: 1000 });
  const photoEntry = await page.getByTestId('toggle-photoshooting').boundingBox();
  assert.ok(photoEntry && photoEntry.x >= 0 && photoEntry.x + photoEntry.width <= 600, 'Photoshooting entry is clipped at narrow widths');
  await expect.poll(async () => { const rect = await page.getByTestId('viewport-frame').boundingBox(); return !!rect && rect.width > 0 && rect.height > 0 && Math.abs(rect.width / rect.height - 1) < .01; }).toBe(true);
  const handle = page.getByRole('separator', { name: 'Resize Photoshooting panel', exact: true }); await handle.focus(); await handle.press('ArrowUp');
  await page.screenshot({ path: path.join(destination, 'photo-stacked.png') });
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.keyboard.press('Escape'); await settle();
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click(); await settle();
  await expect.poll(fingerprint).toEqual(initialGeometry);
  assert.deepEqual((await appState()).assets, initialAssets.assets); assert.deepEqual((await appState()).entries, initialAssets.entries);
  assert.deepEqual(await hashes(), originals); assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, inputs, fullQualityGraphics: true,
    garage: true, studio: true, presetsAndRealPartDetail: true, hd4k: true, garage4k: true, photoQuality, effects: { ...effects, reflectionDifference, occlusionDifference }, portraitSquare: true, lightsVerified,
    assetsGeometryUvsPixelsPreserved: true, draftPanelsCameraPreserved: true, rendererRestored: true, cyclesWithoutGeometryLeak: true,
    explicitGpuLimitAndRecovery: true, idleSettles: true, narrowPhotoLayout: true, noRenderedEditorHelpers: true,
    sourceHashes: originals, errors, warnings, externalRuntime: 'not_applicable_photo_only' }, null, 2));
  console.log(`Verified actual vehicle Photoshooting, PNG dimensions, beacons, reversible editor and source data: ${destination}`);
} catch (error) {
  for (const page of browser.contexts().flatMap(context => context.pages())) await page.screenshot({ path: path.join(destination, 'failure.png') });
  await writeFile(path.join(destination, 'failure.json'), JSON.stringify({ phase, error: String(error), errors, warnings }, null, 2)); throw error;
} finally { await browser.close(); }
