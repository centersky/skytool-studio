import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 120000 }), inputs = process.argv.slice(2);
const destination = path.resolve('.local/orbit-render-artifacts'); await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 1 }); page.setDefaultTimeout(120000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {}); page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/WebGL|GL_INVALID|Feedback loop|Shader Error/i.test(message.text())) errors.push(message.text()); });
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(); let body = await response.text();
    assert.match(body, /navigator.webdriver/);
    body = body.replace(/const isHeadless =\s*navigator.webdriver \|\| \/HeadlessChrome\/i.test\(navigator.userAgent\);/, 'const isHeadless = false;');
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);'; assert.ok(body.includes(marker));
    body = body.replace(marker, `${marker}\nglobalThis.__artifactCheck={renderer,scene,camera,controls:orbitControls,nodes:()=>nodesRef.current,dirty:()=>{dirtyFramesRef.current=3;}};`);
    await route.fulfill({ response, body });
  });
  await page.goto('http://127.0.0.1:3000'); await page.getByTestId('topbar-yft-upload-input').setInputFiles(inputs);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(inputs.at(-1)!), { timeout: 300000 }); await expect(page.getByTestId('cancel-import')).toBeHidden();
  const settings = await page.evaluate(() => {
    const api = (globalThis as any).__artifactCheck;
    return { shadow: api.renderer.shadowMap.enabled, aa: api.renderer.getContext().getContextAttributes().antialias,
      camera: [api.camera.near, api.camera.far], meshes: [...api.nodes().partMeshes.values()].flat().length };
  }); assert.equal(settings.shadow, true, 'Must exercise actual interactive graphics path');
  const capture = async (phase: string, angle: number) => {
    await page.evaluate(({ phase, angle }) => {
      const api = (globalThis as any).__artifactCheck;
      for (const list of api.nodes().partMeshes.values()) for (const mesh of list) {
        const material = mesh.material;
        material.userData.diagnosticTransmission ??= material.transmission;
        material.transmission = phase === 'alpha-glass' || phase === 'alpha-no-surface-shadows' || phase === 'native-front-alpha' ? 0 : material.userData.diagnosticTransmission;
        material.forceSinglePass = phase === 'single-pass' || phase === 'alpha-no-surface-shadows'; material.needsUpdate = true;
        material.side = phase.startsWith('native-front') && !material.transparent ? 0 : 2;
        if (phase.startsWith('native-front')) material.forceSinglePass = true;
        mesh.castShadow = phase !== 'no-shadows' && !(phase === 'no-decal-shadows' && mesh.userData.authoredShader === 'vehicle_decal.sps');
        mesh.receiveShadow = phase !== 'no-shadows';
        if (phase === 'alpha-no-surface-shadows' && material.transparent) { mesh.castShadow = false; mesh.receiveShadow = false; }
        if (phase.startsWith('native-front') && material.transparent) { mesh.castShadow = false; mesh.receiveShadow = false; }
      }
      api.renderer.shadowMap.enabled = phase !== 'no-shadows';
      api.scene.traverse((object: any) => { if (object.isLine || object.isPoints) object.visible = false; });
      api.controls.enableDamping = false; api.camera.position.set(Math.cos(angle) * 4.5, 1.7, Math.sin(angle) * 4.5);
      api.controls.target.set(0, .5, 0); api.controls.update(); api.dirty();
    }, { phase, angle });
    await page.waitForTimeout(250);
    await page.getByTestId('three-viewport-canvas').screenshot({ path: path.join(destination, `${phase}-${Math.round(angle * 100)}.png`) });
  };
  const angles = process.env.GLASS_DIAGNOSTIC ? [1.2, 2.4] : [.5, 1.2, 2.4];
  const phases = process.env.GLASS_DIAGNOSTIC === 'front' ? ['original', 'native-front', 'native-front-alpha'] : process.env.GLASS_DIAGNOSTIC ? ['original', 'alpha-glass', 'single-pass', 'alpha-no-surface-shadows'] : ['original', 'no-decal-shadows', 'no-shadows'];
  for (const angle of angles) for (const phase of phases) await capture(phase, angle);
  await writeFile(path.join(destination, 'diagnosis.json'), JSON.stringify({ settings, errors }, null, 2));
  console.log(`Captured identical-camera shadow comparisons: ${destination}`);
} finally { await browser.close(); }
