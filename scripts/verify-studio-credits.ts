import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { STUDIO_FEATURES } from '../src/utils/studioCreditFeatures.ts';

// UI contract verification uses isolated fixtures. PostgreSQL/payment authorization is
// independently exercised by test:credits; this script never contacts Stripe or OIDC.
const output = path.resolve('.local/credits-ui'); await mkdir(output, { recursive: true });
const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { windowsHide: true, stdio: 'ignore',
  env: { ...process.env, NODE_ENV: 'production', STUDIO_CREDITS_ENABLED: 'false', HOST: '127.0.0.1', PORT: String(port) } });
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) { try { if ((await fetch(`${url}/api/health`)).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready, 'Isolated studio server did not start');
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } }), errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const user = { id: randomUUID(), name: 'Studio test admin', admin: true }, packageId = randomUUID(), orderId = randomUUID();
  let balance = 500, workRequests = 0, quoteHash = '', priced = 25, confirmedKey = '', packageSaves = 0, refundRequests = 0;
  const packages = [{ id: packageId, name: 'Studio Pack', credits: 100, amount: 500, currency: 'eur', active: true, version: 1 }];
  const prices = Object.entries(STUDIO_FEATURES).map(([key, label]) => ({ key, label, cost: 25, version: 1 }));
  const entry = { id: '99', kind: 'purchase', delta: '500', reserved_delta: '0', balance: '500', description: 'Confirmed test purchase', created_at: new Date().toISOString() };
  let quoteId = '';
  await page.route('**/api/credits/**', async route => {
    const request = route.request(), pathname = new URL(request.url()).pathname, body = request.postDataJSON();
    let response: unknown;
    if (pathname.endsWith('/status')) response = { enabled: true, user };
    else if (pathname.endsWith('/wallet')) response = { balance, available: balance, reserved: 0 };
    else if (pathname.endsWith('/packages') && !pathname.includes('/admin')) response = packages;
    else if (pathname.endsWith('/history')) response = new URL(request.url()).searchParams.has('before') ? { entries: [{ ...entry, id: '1', description: 'Earlier test purchase' }], next: null } : { entries: [entry], next: '99' };
    else if (pathname.endsWith('/orders')) response = [];
    else if (pathname.endsWith('/operations')) response = [];
    else if (pathname.endsWith('/quotes')) { quoteHash = body.inputHash; quoteId = randomUUID(); response = { id: quoteId, cost: priced, label: 'AI livery generation', expires_at: new Date(Date.now() + 300000).toISOString(), wallet: { balance, available: balance, reserved: 0 } }; }
    else if (pathname.endsWith('/admin')) response = { prices, packages, audit: [{ id: '1', actor: user.id, action: 'pricing.updated', target: 'ai.livery', details: { cost: priced }, created_at: new Date().toISOString() }], orders: [{ id: orderId, package_name: 'Studio Pack', amount: 500, currency: 'eur', paid: true, refunded_amount: 0 }], refunds: [] };
    else if (pathname.includes('/admin/prices/')) { const price = prices.find(x => x.key === pathname.split('/').at(-1))!; assert.equal(body.version, price.version); price.cost = body.cost; price.version++; priced = body.cost; response = { ok: true }; }
    else if (pathname.includes('/admin/packages/')) { packageSaves++; assert.equal(typeof body.active, 'boolean'); response = { ok: true }; }
    else if (pathname.endsWith('/admin/refunds')) { refundRequests++; assert.equal(body.amount, 100); assert.equal(body.reason, 'Customer test refund'); assert.ok(request.headers()['idempotency-key']); response = { status: 'pending' }; }
    else if (pathname.endsWith('/checkout')) { assert.equal(body.packageId, packageId); assert.ok(request.headers()['idempotency-key']); response = { url: `${url}/?studioCheckout=returned` }; }
    else throw new Error(`Unhandled credits UI request: ${pathname}`);
    await route.fulfill({ json: response });
  });
  await page.route('**/api/ai/livery', async route => {
    const request = route.request(); workRequests++; assert.equal(request.headers()['x-studio-quote'], quoteId);
    assert.equal(createHash('sha256').update(request.postData()!).digest('hex'), quoteHash); confirmedKey = request.headers()['idempotency-key']; assert.ok(confirmedKey);
    balance -= priced; await route.fulfill({ json: { variations: [], retrievedReferences: [] } });
  });
  await page.goto(`${url}/app`); await page.getByTestId('studio-credits-button').click();
  await expect(page.getByRole('dialog', { name: 'Studio Credits', exact: true })).toBeVisible();
  await expect(page.getByText('500', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: path.join(output, 'wallet.png') });
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await page.getByRole('button', { name: 'Load earlier transactions' }).click(); await expect(page.getByText('Earlier test purchase')).toBeVisible();
  await page.getByRole('button', { name: 'Admin pricing', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'AI livery generation credit cost' }).fill('7');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect.poll(() => priced).toBe(7);
  await page.getByRole('button', { name: 'Save package', exact: true }).click(); await expect.poll(() => packageSaves).toBe(1);
  await page.getByRole('combobox', { name: 'Payment to refund' }).selectOption(orderId);
  await page.getByRole('spinbutton', { name: 'Refund amount in minor units' }).fill('100');
  await page.getByRole('textbox', { name: 'Refund reason' }).fill('Customer test refund');
  await page.getByRole('button', { name: 'Request refund', exact: true }).click(); await expect.poll(() => refundRequests).toBe(1);
  await page.screenshot({ path: path.join(output, 'admin.png') });
  await page.getByRole('button', { name: 'Close Studio Credits', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Livery', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('generate-ai-livery-btn')).toHaveCount(0);
  assert.equal(workRequests, 0);
  await page.getByTestId('studio-credits-button').click(); await page.getByRole('button', { name: 'Buy credits', exact: true }).click();
  await page.getByRole('button', { name: /Checkout/ }).click(); await expect(page).toHaveURL(/studioCheckout=returned/);
  await expect(page.getByRole('dialog', { name: 'Studio Credits', exact: true })).toBeVisible(); assert.equal(balance, 500, 'Returning from checkout cannot grant credits');
  await page.setViewportSize({ width: 850, height: 700 });
  const bounds = await page.getByRole('dialog', { name: 'Studio Credits', exact: true }).boundingBox(); assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 850);
  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'report.json'), JSON.stringify({ completed: true, uiFixturesOnly: true, noLivePayments: true, liveryPaused: true, liveryRequests: workRequests, quoteFlow: 'not_run_livery_paused',
     adminPriceAndPackageSave: true, refundRequest: true, checkoutReturnDoesNotFundWallet: true,
    historyPagination: true, narrowerViewport: true, errors }, null, 2));
  console.log(`Studio Credits browser contract verified: ${output}`);
} catch (error) {
  for (const page of browser?.contexts().flatMap(x => x.pages()) || []) await page.screenshot({ path: path.join(output, 'failure.png') });
  throw error;
} finally { await browser?.close(); server.kill(); }
