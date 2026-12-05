import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import type { Server } from 'node:http';
import Stripe from 'stripe';
import { zipSync, strToU8 } from 'fflate';
import { configureStudioCredits, creditErrorHandler, classifyStudioOperation, type StudioBilling } from '../server/credits/index.ts';
import { createCreditPool, migrateCredits } from '../server/credits/database.ts';
import { tokenHash } from '../server/credits/auth.ts';
import { encodeStudioProject } from '../src/utils/studioProjectArchive.ts';

test('account projects enforce ownership, CSRF, exact archives, version conflicts and deletion', async () => {
  const id = randomUUID(), bytes = await encodeStudioProject({ example: new Float32Array([.123456, -0]) });
  const url = `${origin}/api/credits/projects/${id}?name=Real%20project`;
  const save = (cookie: string, version = 0, body = bytes, csrf = origin) => fetch(url, { method: 'PUT', headers: { Cookie: cookie, Origin: csrf, 'Content-Type': 'application/zip', 'If-Match': String(version) }, body: body.slice().buffer });
  assert.equal((await save(userCookie, 0, bytes, 'https://evil.test')).status, 403);
  assert.equal((await save('')).status, 401);
  const saved = await save(userCookie); assert.equal(saved.status, 200); assert.equal((await saved.json()).version, 1);
  assert.equal((await save(userCookie)).status, 200, 'Lost-response retry should be idempotent');
  assert.equal((await fetch(url, { headers: { Cookie: otherCookie } })).status, 404);
  assert.equal((await save(otherCookie)).status, 409);
  const read = await fetch(url, { headers: { Cookie: userCookie } }); assert.deepEqual(new Uint8Array(await read.arrayBuffer()), bytes);
  const changed = await encodeStudioProject({ example: 'updated' });
  assert.equal((await save(userCookie, 0, changed)).status, 409);
  assert.equal((await save(userCookie, 1, changed)).status, 200);
  const list = await fetch(`${origin}/api/credits/projects`, { headers: { Cookie: userCookie } }); assert.ok((await list.json()).some((x: any) => x.id === id && x.version === 2));
  assert.equal((await fetch(url, { method: 'DELETE', headers: { Cookie: otherCookie, Origin: origin, 'If-Match': '2' } })).status, 409);
  assert.equal((await fetch(url, { method: 'DELETE', headers: { Cookie: userCookie, Origin: origin, 'If-Match': '2' } })).status, 200);
  assert.equal((await fetch(url, { headers: { Cookie: userCookie } })).status, 404);
});

if (!process.env.CREDITS_TEST_DATABASE_URL) throw new Error('Set CREDITS_TEST_DATABASE_URL to a dedicated PostgreSQL test database.');
const pool = createCreditPool(process.env.CREDITS_TEST_DATABASE_URL), secret = 'whsec_studio_local_test_only';
let origin: string, server: Server, billing: NonNullable<StudioBilling>, userCookie: string, adminCookie: string, userId: string, otherCookie: string;
let executions = 0, forceFailure = false;
async function identity(admin = false) {
  const id = randomUUID(), raw = randomBytes(32).toString('base64url'), subject = admin ? 'configured-admin' : id;
  await pool.query('INSERT INTO studio_users(id,issuer,subject,name) VALUES($1,$2,$3,$4)', [id, 'https://identity.test', subject, 'Test identity']);
  await pool.query('INSERT INTO studio_wallets(user_id,balance) VALUES($1,200)', [id]);
  await pool.query('INSERT INTO studio_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'1 hour\')', [tokenHash(raw), id]);
  return { id, cookie: `studio_session=${raw}` };
}
before(async () => {
  await migrateCredits(pool);
  // Make this suite repeatable without editing append-only audit/history.
  await pool.query("UPDATE studio_users SET subject=id::text WHERE issuer='https://identity.test' AND subject='configured-admin'");
  const normal = await identity(), admin = await identity(true), other = await identity(); userId = normal.id; userCookie = normal.cookie; adminCookie = admin.cookie; otherCookie = other.cookie;
  const app = express(); server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); origin = `http://127.0.0.1:${(server.address() as any).port}`;
  Object.assign(process.env, { NODE_ENV: 'test', STUDIO_CREDITS_ENABLED: 'true', STUDIO_PUBLIC_URL: origin, DATABASE_URL: process.env.CREDITS_TEST_DATABASE_URL,
    OIDC_ISSUER: 'https://identity.test', OIDC_CLIENT_ID: 'studio', OIDC_CLIENT_SECRET: 'test-only', STUDIO_ADMIN_SUBJECTS: '["configured-admin"]', STRIPE_SECRET_KEY: 'sk_test_local_fixture', STRIPE_WEBHOOK_SECRET: secret });
  billing = (await configureStudioCredits(app))!;
  app.use(express.json({ verify: (req: express.Request, _res, bytes) => { req.studioRawBody = Buffer.from(bytes); } }));
  app.post('/api/ai/livery', billing.guard, (_req, res) => { executions++; if (forceFailure) res.status(422).json({ error: 'Renderer failed' }); else res.json({ success: true, execution: executions }); });
  app.post('/api/photo-render/jobs', express.raw({ type: 'application/zip' }), billing.guard, (_req, res) => res.status(202).json({ id: randomUUID(), state: 'running' }));
  app.get('/api/photo-render/jobs/:id/image', (req, res, next) => { billing.requireOwner(req, req.params.id, true).then(() => res.send('validated artifact'), next); });
  app.use(creditErrorHandler); app.use(((error, _req, res, _next) => res.status(503).json({ error: 'Infrastructure unavailable' })) as express.ErrorRequestHandler);
  await pool.query("UPDATE studio_prices SET cost=25 WHERE key IN ('ai.livery','photo.render')");
});
after(async () => { await billing?.close(); await pool.end(); server?.closeAllConnections(); await new Promise<void>(resolve => server?.close(() => resolve())); });
async function request(path: string, method = 'GET', body?: unknown, cookie = userCookie, extra: Record<string, string> = {}) {
  return fetch(`${origin}${path}`, { method, headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json', ...extra }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
}
async function operationQuote(feature = 'ai.livery', body = '{"prompt":"test"}') {
  const response = await request('/api/credits/quotes', 'POST', { feature, inputHash: createHash('sha256').update(body).digest('hex') });
  assert.equal(response.status, 200); return { quote: await response.json(), body, key: randomUUID() };
}
test('sessions are server-validated and client balances/admin claims are ignored', async () => {
  assert.equal((await request('/api/credits/wallet', 'GET', undefined, '')).status, 401);
  assert.equal((await request('/api/credits/wallet', 'GET', undefined, `studio_session=${randomBytes(32).toString('base64url')}`)).status, 401);
  assert.equal((await request('/api/credits/admin', 'GET', undefined, userCookie, { 'X-User-Role': 'admin' })).status, 403);
  assert.equal((await request('/api/credits/admin', 'GET', undefined, adminCookie)).status, 200);
  assert.equal((await request('/api/credits/quotes', 'POST', { feature: 'ai.livery', inputHash: 'a'.repeat(64) }, userCookie, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await request('/api/auth/callback?state=forged', 'GET', undefined, '')).status, 400);
});
test('bypassing quotes or changing inputs executes no paid work', async () => {
  const start = executions;
  assert.equal((await request('/api/ai/livery', 'POST', { prompt: 'test', balance: 999999 })).status, 400);
  const op = await operationQuote();
  assert.equal((await request('/api/ai/livery', 'POST', { prompt: 'changed' }, userCookie, { 'Idempotency-Key': op.key, 'X-Studio-Quote': op.quote.id })).status, 409);
  assert.equal(executions, start);
});
test('actual server completion captures once and replays saved output', async () => {
  const initial = await billing.service.wallet(userId), op = await operationQuote(), headers = { 'Idempotency-Key': op.key, 'X-Studio-Quote': op.quote.id };
  const first = await request('/api/ai/livery', 'POST', op.body, userCookie, headers); assert.equal(first.status, 200); const body = await first.json();
  const second = await request('/api/ai/livery', 'POST', op.body, userCookie, headers); assert.equal(second.status, 200); assert.deepEqual(await second.json(), body);
  assert.equal((await billing.service.wallet(userId)).balance, initial.balance - 25);
  const operations = await (await request('/api/credits/operations')).json();
  const saved = operations.find((item: any) => item.id === first.headers.get('X-Studio-Operation'));
  assert.equal((await request(`/api/credits/operations/${saved.id}/result`, 'GET', undefined, otherCookie)).status, 404);
  assert.deepEqual(await (await request(`/api/credits/operations/${saved.id}/result`)).json(), body);
});
test('failed HTTP operation returns all reserved credits', async () => {
  const initial = await billing.service.wallet(userId), op = await operationQuote(); forceFailure = true;
  try { assert.equal((await request('/api/ai/livery', 'POST', op.body, userCookie, { 'Idempotency-Key': op.key, 'X-Studio-Quote': op.quote.id })).status, 422); }
  finally { forceFailure = false; }
  assert.deepEqual(await billing.service.wallet(userId), initial);
});
test('a deferred render is reserved, owner restricted and charged only after validated callback', async () => {
  const input = zipSync({ 'manifest.json': strToU8('{}') }), hash = createHash('sha256').update(input).digest('hex');
  const quote = await (await request('/api/credits/quotes', 'POST', { feature: 'photo.render', inputHash: hash })).json();
  const initial = await billing.service.wallet(userId);
  const response = await fetch(`${origin}/api/photo-render/jobs`, { method: 'POST', headers: { Origin: origin, Cookie: userCookie, 'Content-Type': 'application/zip', 'Idempotency-Key': randomUUID(), 'X-Studio-Quote': quote.id }, body: input });
  assert.equal(response.status, 202); const job = await response.json(), operationId = response.headers.get('X-Studio-Operation')!;
  assert.equal((await billing.service.wallet(userId)).balance, initial.balance); assert.equal((await billing.service.wallet(userId)).reserved, initial.reserved + 25);
  assert.equal((await request(`/api/photo-render/jobs/${job.id}/image`, 'GET', undefined, otherCookie)).status, 404);
  assert.equal((await request(`/api/photo-render/jobs/${job.id}/image`)).status, 409);
  await billing.complete(operationId); assert.equal((await request(`/api/photo-render/jobs/${job.id}/image`)).status, 200);
  assert.equal((await billing.service.wallet(userId)).balance, initial.balance - 25);
});
test('pricing is versioned and browser-only features cannot be monetized', async () => {
  const admin = await (await request('/api/credits/admin', 'GET', undefined, adminCookie)).json(), price = admin.prices.find((x: any) => x.key === 'ai.livery');
  assert.equal((await request('/api/credits/admin/prices/ai.livery', 'PUT', { cost: 25, version: price.version }, userCookie)).status, 403);
  assert.equal((await request('/api/credits/admin/prices/ai.livery', 'PUT', { cost: 25, version: price.version }, adminCookie)).status, 200);
  assert.equal((await request('/api/credits/admin/prices/ai.livery', 'PUT', { cost: 25, version: price.version }, adminCookie)).status, 409);
  assert.equal((await request('/api/credits/admin/prices/local.png', 'PUT', { cost: 25, version: 1 }, adminCookie)).status, 400);
  assert.equal((await request('/api/credits/admin/refunds', 'POST', { orderId: randomUUID(), amount: 500, reason: 'Unauthorized refund' })).status, 403);
});
test('expired sessions and disabled identities lose access immediately', async () => {
  const identityA = await identity(); await pool.query('UPDATE studio_sessions SET expires_at=now()-interval \'1 second\' WHERE user_id=$1', [identityA.id]);
  assert.equal((await request('/api/credits/wallet', 'GET', undefined, identityA.cookie)).status, 401);
  const identityB = await identity(); await pool.query('UPDATE studio_users SET disabled=true WHERE id=$1', [identityB.id]);
  assert.equal((await request('/api/credits/wallet', 'GET', undefined, identityB.cookie)).status, 401);
});
test('real Stripe signature verification rejects forged payment confirmations', async () => {
  const data = JSON.stringify({ id: `evt_${randomUUID()}`, object: 'event', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_forged' } } });
  const before = await billing.service.wallet(userId);
  assert.equal((await fetch(`${origin}/api/credits/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 'forged' }, body: data })).status, 400);
  const stripe = new Stripe('sk_test_local_fixture'), signature = stripe.webhooks.generateTestHeaderString({ payload: data, secret });
  assert.equal((await fetch(`${origin}/api/credits/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature }, body: data })).status, 200);
  assert.deepEqual(await billing.service.wallet(userId), before);
});
test('actual ZIP action determines pricing, never a client header', () => {
  const body = Buffer.from(zipSync({ 'manifest.json': strToU8(JSON.stringify({ action: 'export' })) }));
  assert.equal(classifyStudioOperation({ method: 'POST', originalUrl: '/api/emergency-lights', body } as any), 'emergency.export');
});
test('OIDC login validates signed identity, PKCE, nonce, browser binding and single-use state', async () => {
  const originalFetch = globalThis.fetch, keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), subject = randomUUID();
  const jwk = { ...keys.publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: 'studio-test', use: 'sig' };
  let expectedNonce = '', challenge = '', invalidSignature = false, invalidNonce = false;
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (!url.startsWith('https://identity.test')) return originalFetch(input, init);
    if (url.includes('/.well-known/openid-configuration')) return Response.json({ issuer: 'https://identity.test', authorization_endpoint: 'https://identity.test/authorize', token_endpoint: 'https://identity.test/token', jwks_uri: 'https://identity.test/jwks', response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['client_secret_post'] });
    if (url.endsWith('/jwks')) return Response.json({ keys: [jwk] });
    if (url.endsWith('/token')) {
      const form = new URLSearchParams(String(init?.body));
      assert.equal(createHash('sha256').update(form.get('code_verifier')!).digest('base64url'), challenge);
      const now = Math.floor(Date.now() / 1000), claims = { iss: 'https://identity.test', aud: 'studio', sub: subject, name: 'OIDC user', exp: now + 300, iat: now, nonce: invalidNonce ? 'wrong-nonce' : expectedNonce, roles: ['admin'] };
      const head = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'studio-test' })).toString('base64url'), payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
      const signature = sign('RSA-SHA256', Buffer.from(`${head}.${payload}`), keys.privateKey).toString('base64url');
      return Response.json({ access_token: 'test-only', token_type: 'Bearer', expires_in: 300, id_token: `${head}.${payload}.${invalidSignature ? Buffer.alloc(256).toString('base64url') : signature}` });
    }
    throw new Error(`Unexpected OIDC request: ${url}`);
  }) as typeof fetch;
  const login = async () => {
    const start = await fetch(`${origin}/api/auth/login`, { redirect: 'manual' }); assert.equal(start.status, 302);
    const redirect = new URL(start.headers.get('location')!); expectedNonce = redirect.searchParams.get('nonce')!; challenge = redirect.searchParams.get('code_challenge')!;
    assert.ok(expectedNonce && challenge); assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256');
    return { state: redirect.searchParams.get('state')!, cookie: start.headers.get('set-cookie')!.split(';')[0] };
  };
  try {
    const first = await login(), callback = `${origin}/api/auth/callback?code=fixture&state=${first.state}`;
    assert.equal((await fetch(callback, { redirect: 'manual', headers: { Cookie: 'studio_login=forged' } })).status, 400);
    const result = await fetch(callback, { redirect: 'manual', headers: { Cookie: first.cookie } }); assert.equal(result.status, 302);
    assert.match(result.headers.get('set-cookie')!, /HttpOnly/); assert.match(result.headers.get('set-cookie')!, /SameSite=Lax/);
    const sessionCookie = result.headers.getSetCookie().find(x => x.startsWith('studio_session='))!.split(';')[0];
    const identity = await (await request('/api/credits/status', 'GET', undefined, sessionCookie)).json();
    assert.equal(identity.user.name, 'OIDC user'); assert.equal(identity.user.admin, false, 'Untrusted token role claims confer no admin permission');
    assert.equal((await fetch(callback, { redirect: 'manual', headers: { Cookie: first.cookie } })).status, 400);
    for (const mode of ['signature', 'nonce']) {
      invalidSignature = mode === 'signature'; invalidNonce = mode === 'nonce'; const next = await login();
      const denied = await fetch(`${origin}/api/auth/callback?code=fixture&state=${next.state}`, { redirect: 'manual', headers: { Cookie: next.cookie } });
      assert.equal(denied.status, 401); assert.equal(denied.headers.get('set-cookie'), null);
    }
  } finally { globalThis.fetch = originalFetch; }
});
