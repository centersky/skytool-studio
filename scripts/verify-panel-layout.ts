import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect as baseExpect, type Locator } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 15000 });

const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/layout-verification');
await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  await page.addInitScript('globalThis.__name = (target) => target;');
  page.on('pageerror', (error) => errors.push(error.message));
  await page.routeWebSocket('**', () => {});
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000/app');
  await page.getByRole('tab', { name: 'Materials', exact: true }).click();
  await page.getByRole('tab', { name: 'Texture Properties', exact: true }).click();
  await page.screenshot();
  const separator = (name: string) => page.getByRole('separator', { name, exact: true });
  const box = async (locator: Locator) => { const rect = await locator.boundingBox(); assert.ok(rect); return rect; };
  const drag = async (locator: Locator, dx: number, dy: number) => {
    await locator.scrollIntoViewIfNeeded();
    const rect = await box(locator), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 }); await page.mouse.up();
  };
  const panel = page.locator('[data-workspace-panel="properties"]');
  const viewport = page.getByTestId('workspace-viewport');
  const widthHandle = separator('Resize Outliner and Properties panel');
  await expect.poll(async () => (await box(panel)).width).toBe(360);
  const beforeViewport = await box(viewport);
  await drag(widthHandle, -180, 0);
  await expect.poll(async () => Math.round((await box(panel)).width)).toBe(540);
  assert.ok(Math.abs((await box(viewport)).width - (beforeViewport.width - 180)) < 2);
  const split = separator('Resize Outliner / Properties');
  const beforeProperties = await box(page.getByTestId('properties-panel'));
  await drag(split, 0, -120);
  await expect.poll(async () => Math.round((await box(page.getByTestId('properties-panel'))).height - beforeProperties.height)).toBe(120);
  const list = page.getByTestId('texture-slot-list');
  const type = page.getByRole('combobox', { name: 'Texture Type', exact: true });
  const beforeType = await box(type);
  await drag(separator('Resize texture list'), 0, 80);
  await expect.poll(async () => Math.round((await box(list)).height)).toBe(184);
  assert.ok(Math.abs((await box(type)).y - beforeType.y - 80) < 2, 'Following controls did not move with the texture list');
  await separator('Resize texture preview').scrollIntoViewIfNeeded();
  const exportButton = page.getByRole('button', { name: 'Export Livery PNG', exact: true });
  const beforeButton = await box(exportButton);
  await drag(separator('Resize texture preview'), 0, 70);
  assert.ok(Math.abs((await box(exportButton)).y - beforeButton.y - 70) < 2, 'Following buttons did not move with the preview');
  // Keyboard operation and double-click reset use the same size constraints.
  await widthHandle.focus(); await widthHandle.press('ArrowLeft');
  await expect.poll(async () => Math.round((await box(panel)).width), { timeout: 15000 }).toBe(550);
  await page.reload();
  await page.getByRole('tab', { name: 'Materials', exact: true }).click();
  await page.getByRole('tab', { name: 'Texture Properties', exact: true }).click();
  await page.screenshot();
  await expect.poll(async () => Math.round((await box(panel)).width), { timeout: 15000 }).toBe(550);
  await expect.poll(async () => Math.round((await box(list)).height)).toBe(184);
  assert.equal(await separator('Resize texture preview').getAttribute('aria-valuenow'), '182');
  await widthHandle.dblclick();
  await expect.poll(async () => Math.round((await box(panel)).width)).toBe(360);
  await widthHandle.focus(); await widthHandle.press('ArrowLeft');
  await page.getByTitle('Maximize 3D Viewport', { exact: true }).click();
  await expect(panel).toBeHidden();
  await page.getByTitle('Show Outliner & Properties', { exact: true }).click();
  await expect.poll(async () => Math.round((await box(panel)).width)).toBe(370);
  console.log('Verified panel dragging, subsection reflow, keyboard, reload and hide/show persistence.');
  await page.getByTestId('topbar-uv-template-maker-btn').click();
  const uv = page.locator('[data-workspace-panel="uv"]');
  const uvBefore = await box(uv);
  await drag(separator('Resize UV editor'), -100, 0);
  await expect.poll(async () => Math.round((await box(uv)).width)).toBe(Math.round(uvBefore.width - 100));
  const verifyBounds = async () => {
    const main = await box(page.locator('main'));
    const editors = await Promise.all([uv, viewport, panel].map(box));
    for (const editor of editors) {
      assert.ok(editor.x >= main.x - 1 && editor.y >= main.y - 1);
      assert.ok(editor.x + editor.width <= main.x + main.width + 1);
      assert.ok(editor.y + editor.height <= main.y + main.height + 1);
      assert.ok(editor.width > 0 && editor.height > 0);
    }
    const horizontal = (await page.viewportSize())!.width >= 768;
    for (let i = 1; i < editors.length; i++) {
      assert.ok(horizontal ? editors[i].x >= editors[i - 1].x + editors[i - 1].width - 1
        : editors[i].y >= editors[i - 1].y + editors[i - 1].height - 1, 'Editors overlap');
    }
    const canvas = viewport.locator('canvas');
    const rect = await box(canvas), view = await box(viewport);
    assert.ok(Math.abs(rect.width - view.width) < 2 && Math.abs(rect.height - view.height) < 2, '3D renderer did not follow viewport resizing');
  };
  await expect(verifyBounds).toPass({ timeout: 15000 });
  await page.screenshot({ path: path.join(destination, 'desktop-panels.png') });
  for (const dimensions of [{ width: 900, height: 800 }, { width: 600, height: 1000 }, { width: 1600, height: 1100 }]) {
    await page.setViewportSize(dimensions);
    await expect.poll(async () => { try { await verifyBounds(); return true; } catch { return false; } }).toBe(true);
    if (dimensions.width === 600) {
      const mobileBefore = await box(panel);
      await widthHandle.focus(); await widthHandle.press('ArrowUp');
      await expect.poll(async () => Math.round((await box(panel)).height)).toBe(Math.round(mobileBefore.height - 10));
      await page.screenshot({ path: path.join(destination, 'stacked-panels.png') });
    }
  }
  await expect.poll(async () => Math.round((await box(panel)).width)).toBe(370);
  console.log('Verified UV resizing, desktop/stacked layout and renderer dimensions.');
  // Reset also removes preferences for temporarily hidden panels.
  await page.getByRole('tab', { name: 'Materials', exact: true }).click();
  await page.getByRole('button', { name: 'View', exact: true }).first().click();
  await page.getByRole('button', { name: 'Reset Panel Layout', exact: true }).click();
  await expect.poll(async () => Math.round((await box(panel)).width)).toBe(360);
  await page.getByRole('tab', { name: 'Texture Properties', exact: true }).click();
  await expect.poll(async () => Math.round((await box(list)).height)).toBe(104);
  await page.getByRole('tab', { name: 'UV Editor', exact: true }).click();
  await expect(uv).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Livery', exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, drag: true, keyboard: true,
    neighborsReflow: true, reloadPersistence: true, hideShowPersistence: true, resetHiddenPanels: true,
    responsiveLayouts: [1600, 900, 600], rendererTracksViewport: true, browserErrors: errors }, null, 2));
  console.log('Panel layout verified: drag, keyboard, reflow, persistence, reset, desktop/stacked layout and 3D resize.');
} catch (error) {
  for (const page of browser.contexts().flatMap((context) => context.pages())) {
    console.error(await page.locator('[data-workspace-panel]').evaluateAll((panels) => panels.map((panel) => ({ id: panel.getAttribute('data-workspace-panel'), width: panel.getBoundingClientRect().width, style: panel.getAttribute('style'), saved: { ...localStorage } }))));
    await page.screenshot({ path: path.join(destination, 'failure.png') });
  }
  throw error;
} finally { await browser.close(); }
