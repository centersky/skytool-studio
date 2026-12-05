import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { zipSync, strToU8 } from 'fflate';
import { createCreditPool, migrateCredits } from '../server/credits/database.ts';
import { tokenHash } from '../server/credits/auth.ts';

if (!process.env.CREDITS_TEST_DATABASE_URL) throw new Error('A dedicated PostgreSQL test database is required.');
const pool = createCreditPool(process.env.CREDITS_TEST_DATABASE_URL), origin = 'https://studio-server.test';
let base: string, cookie: string, processHandle: ChildProcess;
before(async () => {
  await migrateCredits(pool);
  const id = randomUUID(), raw = randomBytes(32).toString('base64url'); cookie = `__Host-studio_session=${raw}`;
  await pool.query('INSERT INTO studio_users(id,issuer,subject,name) VALUES($1,$2,$3,$4)', [id, 'https://identity.test', id, 'Server integration user']);
  await pool.query('INSERT INTO studio_wallets(user_id,balance) VALUES($1,1000)', [id]);
  await pool.query('INSERT INTO studio_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'1 hour\')', [tokenHash(raw), id]);
  await pool.query('UPDATE studio_prices SET cost=10');
  const probe = createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve())); base = `http://127.0.0.1:${port}`;
  processHandle = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'production', STUDIO_CREDITS_ENABLED: 'true', DATABASE_URL: process.env.CREDITS_TEST_DATABASE_URL,
      STUDIO_PUBLIC_URL: origin, OIDC_ISSUER: 'https://identity.test', OIDC_CLIENT_ID: 'studio', OIDC_CLIENT_SECRET: 'test-only', STUDIO_ADMIN_SUBJECTS: '[]',
      STRIPE_SECRET_KEY: 'sk_test_local_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_local_fixture', HOST: '127.0.0.1', PORT: String(port), GEMINI_API_KEY: 'MY_GEMINI_API_KEY' } });
  let log = ''; processHandle.stdout!.on('data', x => { log += x; }); processHandle.stderr!.on('data', x => { log += x; });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (processHandle.exitCode !== null) throw new Error(`Enabled server exited: ${log}`);
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch {} await delay(100);
  }
  throw new Error(`Enabled server did not start: ${log}`);
});
after(async () => { processHandle?.kill(); await pool.end(); });
async function wallet() { return (await fetch(`${base}/api/credits/wallet`, { headers: { Cookie: cookie } })).json(); }
async function execute(path: string, feature: string, body: Buffer, type: string) {
  const quoted = await fetch(`${base}/api/credits/quotes`, { method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature, inputHash: createHash('sha256').update(body).digest('hex') }) });
  assert.equal(quoted.status, 200); const quote = await quoted.json();
  return fetch(`${base}${path}`, { method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': type, 'X-Studio-Quote': quote.id, 'Idempotency-Key': randomUUID() }, body: new Uint8Array(body) });
}
test('real enabled Express routes reject anonymous work and debit successful deterministic generation', async () => {
  assert.equal((await fetch(`${base}/api/ai/livery`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  const before = await wallet(), response = await execute('/api/ai/livery', 'ai.livery', Buffer.from('{"prompt":"Slovak police"}'), 'application/json');
  assert.equal(response.status, 200); const data = await response.json(); assert.equal(data.variations.length, 3);
  const after = await wallet(); assert.equal(after.balance, before.balance - 10); assert.equal(after.reserved, 0);
});
test('actual native and offline failures release reservations across all guarded paths', async () => {
  const initial = await wallet();
  const cases = [
    ['/api/vehicle-export', 'vehicle.export', {}], ['/api/advanced-uv', 'uv.inspect', { action: 'inspect' }], ['/api/advanced-uv', 'uv.apply', { action: 'apply' }],
    ['/api/emergency-lights', 'emergency.inspect', { action: 'inspect' }], ['/api/emergency-lights', 'emergency.export', { action: 'export' }], ['/api/photo-render/jobs', 'photo.render', {}],
  ] as const;
  for (const [path, feature, manifest] of cases) {
    const body = Buffer.from(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)) })), response = await execute(path, feature, body, 'application/zip');
    assert.equal(response.status, 422, path); await response.arrayBuffer();
    assert.deepEqual(await wallet(), initial, `${path} must release all reserved credits on validation failure`);
  }
});
