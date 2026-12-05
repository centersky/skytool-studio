import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({ timeout: 120000 });

await mkdir('.local/profile', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: .7 });
  page.setDefaultTimeout(180000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {});
  await page.route('**/src/App.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const saveAccountProject =';
    assert.ok(body.includes(marker));
    await route.fulfill({ response, body: body.replace(marker, `globalThis.__savedProjectState=projectSnapshot;\n${marker}`) });
  });
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
  let billingEnabled = true, signedIn = true, available = 271, fail = false, failLogout = false, saved: Buffer | null = null;
  let project: any = null;
  await page.route('**/api/credits/**', async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (pathname.endsWith('/status')) return route.fulfill({ status: fail ? 503 : 200, json: fail ? { error: 'Account test outage' } : { enabled: billingEnabled, user: signedIn ? { id: 'fixture', name: 'Actual API name', admin: false } : null } });
    if (pathname.endsWith('/wallet')) return route.fulfill({ json: { available, balance: available + 9, reserved: 9 } });
    if (pathname.endsWith('/history')) return route.fulfill({ json: { entries: [], next: null } });
    if (pathname.endsWith('/quotes')) return route.fulfill({ json: { id: 'fixture-quote', cost: 0, label: 'Optional native inspection', expires_at: new Date(Date.now() + 300000).toISOString(), wallet: { available, balance: available, reserved: 0 } } });
    if (pathname.includes('/projects')) {
      const method = route.request().method();
      if (method === 'PUT') { saved = route.request().postDataBuffer(); project = { id: pathname.split('/').at(-1), version: 1, name: url.searchParams.get('name'), bytes: saved!.length, updated_at: new Date().toISOString() }; return route.fulfill({ json: project }); }
      if (method === 'DELETE') { project = null; saved = null; return route.fulfill({ json: { deleted: true } }); }
      if (pathname.endsWith('/projects')) return route.fulfill({ json: project ? [project] : [] });
      return route.fulfill({ body: saved!, contentType: 'application/zip', headers: { 'X-Project-Version': '1' } });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/api/auth/logout', route => { if (!failLogout) signedIn = false; return route.fulfill({ status: failLogout ? 503 : 200, json: failLogout ? { error: 'Logout unavailable' } : { success: true } }); });
  await page.goto('http://127.0.0.1:3000/app');
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Confirm Studio Credits cost', exact: true }), async dialog => { await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); });
  const profile = page.getByRole('button', { name: 'Profile', exact: true }), dialog = page.getByRole('dialog', { name: 'Skytool profile' });
  await profile.click(); await expect(dialog).toContainText('Actual API name'); await expect(dialog).toContainText('271');
  await page.screenshot({ path: '.local/profile/account.png' });
  available = 350; await page.evaluate(() => window.dispatchEvent(new Event('studio-credits-changed'))); await expect(dialog).toContainText('350');
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(profile).toBeFocused();
  await profile.click(); await page.getByRole('tab', { name: 'Model', exact: true }).click(); await expect(dialog).toHaveCount(0);
  await profile.click(); await dialog.getByRole('button', { name: 'Transaction History' }).click();
  await expect(page.getByRole('dialog', { name: 'Studio Credits', exact: true })).toContainText('Wallet transactions');
  await page.getByRole('button', { name: 'Close Studio Credits', exact: true }).click();
  await profile.click(); await dialog.getByRole('button', { name: 'Settings', exact: true }).click();
  await dialog.getByRole('checkbox').uncheck(); await expect(page.getByRole('button', { name: 'Toggle Scene Outliner and Properties' })).toHaveAttribute('aria-pressed', 'false');
  await dialog.getByRole('checkbox').check(); await dialog.getByRole('button', { name: 'Reset panel sizes' }).click(); await expect(dialog).toContainText('Panel sizes restored.');
  await page.keyboard.press('Escape');
  if (process.argv.length > 2) {
    billingEnabled = false; await page.evaluate(() => window.dispatchEvent(new Event('studio-credits-changed'))); await page.waitForTimeout(500);
    await page.getByTestId('topbar-yft-upload-input').setInputFiles(process.argv.slice(2));
    await expect(page.getByTestId('studio-status')).toContainText('Extracted', { timeout: 300000 });
    await expect(page.getByTestId('cancel-import')).toBeHidden();
    console.log('Actual vehicle imported.');
    await page.waitForTimeout(1500); billingEnabled = true; await page.evaluate(() => window.dispatchEvent(new Event('studio-credits-changed')));
  }
  await page.getByRole('tab', { name: 'Materials', exact: true }).click(); await page.getByLabel('Base Color', { exact: true }).fill('#123456');
  const fingerprint = () => page.evaluate(async () => {
    const state = (globalThis as any).__savedProjectState();
    const hash = async (bytes: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
    const geometry = await Promise.all([...state.customPartGeometries].map(async ([id, part]: any) => [id, await Promise.all(['positions', 'normals', 'uvs', 'uvsSecondary', 'indices'].map(async key => part[key] ? hash(part[key].buffer.slice(part[key].byteOffset, part[key].byteOffset + part[key].byteLength)) : null))]));
    const assets = await Promise.all(state.originalVehicleAssets.map(async (asset: any) => [asset.name, await hash(asset.buffer)]));
    return JSON.stringify({ geometry, assets, parts: state.parts, materials: state.materials, entries: state.ytdEntries, transform: state.textureTransform, surfaceColors: state.surfaceColorEdits });
  });
  const originalState = await fingerprint();
  console.log('Source state fingerprinted.');
  await profile.click(); await dialog.getByRole('button', { name: 'My Projects', exact: true }).click();
  await dialog.getByLabel('Project name').fill('Saved Cube'); await dialog.getByRole('button', { name: 'Save to account' }).click(); await expect(dialog).toContainText('Project saved to your account.');
  await page.keyboard.press('Escape'); await page.getByLabel('Base Color', { exact: true }).fill('#abcdef');
  await profile.click(); await dialog.getByRole('button', { name: 'My Projects', exact: true }).click(); await dialog.getByRole('button', { name: 'Open', exact: true }).click(); await dialog.getByRole('button', { name: 'Open and replace scene' }).click(); await expect(dialog).toContainText('Project opened.');
  await page.keyboard.press('Escape'); await page.getByRole('tab', { name: 'Materials', exact: true }).click(); await expect(page.getByLabel('Base Color', { exact: true })).toHaveValue('#123456');
  assert.equal(await fingerprint(), originalState, 'Project restore changed geometry, original bytes, UVs, textures or material state');
  await page.screenshot({ path: '.local/profile/restored-scene.png' });
  await profile.click(); failLogout = true; await dialog.getByRole('button', { name: 'Sign Out', exact: true }).click(); await expect(dialog).toContainText('Logout unavailable');
  failLogout = false; await dialog.getByRole('button', { name: 'Sign Out', exact: true }).click(); await expect(dialog).toHaveCount(0);
  await profile.click(); await expect(dialog.getByRole('link', { name: 'Sign in securely' })).toBeVisible();
  await page.keyboard.press('Escape'); fail = true; await profile.click(); await expect(dialog).toContainText('Account test outage'); await expect(dialog).not.toContainText('350');
  fail = false; await dialog.getByRole('button', { name: 'Retry account' }).click(); await expect(dialog).toContainText('Not signed in');
  await page.setViewportSize({ width: 375, height: 800 }); const bounds = await dialog.boundingBox(); assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 375);
  await page.screenshot({ path: '.local/profile/mobile.png' });
  assert.deepEqual(errors, []); await writeFile('.local/profile/report.json', JSON.stringify({ profile: true, liveRefresh: true, history: true, settings: true, projectRoundtrip: true, logoutFailureAndSuccess: true, errors, fixturesOnly: true }, null, 2));
} finally { await browser.close(); }
