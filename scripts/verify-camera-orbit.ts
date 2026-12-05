import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 15000 });
const limited = process.argv.includes('--expect-limited');
const model = process.argv.slice(2).find((argument) => !argument.startsWith('--'));
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/camera-orbit');
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(90000);
  await page.addInitScript('globalThis.__name = (target) => target;');
  page.on('pageerror', (error) => errors.push(error.message));
  // Observe the mounted viewer only in this test's development-module response.
  // The application and production bundle receive no test API or camera changes.
  await page.route('**/src/components/Viewport3D.tsx*', async (route) => {
    const response = await route.fetch(), body = await response.text();
    const marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    assert.ok(body.includes(marker), 'Run this verification against the Vite development server.');
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__orbitVerification = { camera, controls: orbitControls, renderer };`) });
  });
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.screenshot();
  await page.waitForFunction(() => Boolean((globalThis as any).__orbitVerification));
  const snapshot = () => page.evaluate(() => {
    const { camera, controls, renderer } = (globalThis as any).__orbitVerification;
    return { position: camera.position.toArray() as number[], target: controls.target.toArray() as number[],
      polar: controls.getPolarAngle() as number, azimuth: controls.getAzimuthalAngle() as number,
      distance: controls.getDistance() as number, frames: renderer.info.render.frame as number,
      damping: controls.enableDamping as boolean, dampingFactor: controls.dampingFactor as number };
  });
  const settle = async () => {
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const { camera } = (globalThis as any).__orbitVerification;
      let previous = camera.position.clone(), stable = 0;
      const timeout = setTimeout(() => reject(new Error('Camera failed to settle')), 30000);
      const frame = () => {
        stable = camera.position.distanceToSquared(previous) < 1e-12 ? stable + 1 : 0;
        previous.copy(camera.position);
        if (stable >= 8) { clearTimeout(timeout); resolve(); } else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }));
  };
  const canvas = page.getByTestId('workspace-viewport').locator('canvas');
  const drag = async (dx: number, dy: number, button: 'left' | 'right' = 'left', steps = 8) => {
    const rect = (await canvas.boundingBox())!, x = rect.x + rect.width * .45, y = rect.y + rect.height * .65;
    await page.mouse.move(x, y); await page.mouse.down({ button });
    await page.mouse.move(x + dx, y + dy, { steps }); await page.mouse.up({ button });
  };
  await settle();
  const initial = await snapshot(), rect = (await canvas.boundingBox())!;
  assert.equal(initial.damping, true); assert.equal(initial.dampingFactor, .07);
  await drag(0, -rect.height * .22);
  const released = await snapshot(); await settle(); const underside = await snapshot();
  if (limited) {
    assert.ok(underside.polar < Math.PI / 2 && underside.position[1] > underside.target[1]);
    await page.screenshot({ path: path.join(destination, 'original-cap.png') });
    await writeFile(path.join(destination, 'report.json'), JSON.stringify({ reproduced: true, initial, underside }, null, 2));
    console.log('Reproduced original cap: vertical drag cannot cross the horizon.');
  } else {
    assert.ok(underside.polar > Math.PI / 2 + .3 && underside.position[1] < 0, 'Camera could not reach underneath the scene');
    assert.ok(underside.polar > released.polar + .001, 'Damping did not continue rotation after release');
    await page.screenshot({ path: path.join(destination, 'underside.png') });
    await page.mouse.wheel(0, -200); await settle(); const zoomed = await snapshot();
    assert.ok(zoomed.distance < underside.distance && zoomed.distance >= 1.4);
    await drag(45, 0, 'right'); await settle(); const panned = await snapshot();
    assert.ok(panned.target.some((value, index) => Math.abs(value - zoomed.target[index]) > .01), 'Right-drag pan failed');
    await drag(0, -rect.height * .4); await settle();
    assert.ok((await snapshot()).polar > Math.PI - .02, 'Near-bottom view is unreachable');
    await drag(0, rect.height * .6); await settle();
    assert.ok((await snapshot()).polar < .02, 'Near-top view is unreachable');
    await page.getByTitle('Front Orthographic View (Y)', { exact: true }).click(); await settle();
    const front = await snapshot(); assert.ok(front.position[2] > 5 && Math.abs(front.position[0]) < .05);
    await page.getByTitle('Top Orthographic View (Z)', { exact: true }).click(); await settle();
    assert.ok((await snapshot()).polar < .02);
    await page.getByRole('button', { name: 'User Perspective View', exact: true }).click(); await settle();
    const reset = await snapshot(); assert.ok(reset.position[0] > 3.7 && reset.position[1] > 1.7 && reset.position[2] > 4);
    // Eight smaller drags avoid relying on pointer movement outside the canvas.
    let rotation = 0, previousAngle = reset.azimuth;
    for (let i = 0; i < 8; i++) {
      await drag(rect.height / 8, 0); await settle(); const current = await snapshot();
      const delta = Math.atan2(Math.sin(current.azimuth - previousAngle), Math.cos(current.azimuth - previousAngle));
      rotation += delta; previousAngle = current.azimuth;
      assert.ok(current.position.every(Number.isFinite));
    }
    assert.ok(Math.abs(rotation) > Math.PI * 2 - .05, 'Full horizontal revolution failed');
    await drag(0, -rect.height * .22); await settle();
    assert.ok((await snapshot()).polar > Math.PI / 2 + .3, 'Preset reintroduced the horizon cap');
    const idle = await snapshot(); await page.waitForTimeout(400);
    assert.equal((await snapshot()).frames, idle.frames, 'Idle scene still renders repeated frames');
    if (model) {
      await page.locator('input[type=file]').first().setInputFiles(path.resolve(model));
      await expect(page.getByTestId('studio-status')).toContainText('Model Loaded', { timeout: 90000 });
      await expect(page.getByTestId('cancel-import')).toBeHidden({ timeout: 90000 });
      await settle();
      if ((await snapshot()).polar < Math.PI / 2 + .3) { await drag(0, -rect.height * .22); await settle(); }
      assert.ok((await snapshot()).position[1] < 0, 'Imported vehicle underside is unreachable');
      await page.screenshot({ path: path.join(destination, 'vehicle-underside.png') });
    }
    assert.deepEqual(errors, []);
    await writeFile(path.join(destination, 'report.json'), JSON.stringify({ verified: true, initial, underside, released,
      zoomed, pan: true, fullHorizontalRotation: rotation, poles: true, presets: true, idleRenderingStopped: true,
      vehicle: model ? path.basename(model) : null, browserErrors: errors }, null, 2));
    console.log('Verified full viewing sphere, horizontal revolution, damping, zoom, pan, presets and idle rendering.');
  }
} finally { await browser.close(); }
