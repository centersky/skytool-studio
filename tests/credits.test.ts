import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createCreditPool, migrateCredits } from '../server/credits/database.ts';
import { CreditService } from '../server/credits/service.ts';
import { applyPaymentSnapshot, CreditPayments, type PaymentSnapshot } from '../server/credits/payments.ts';
import Stripe from 'stripe';

// A real PostgreSQL connection is mandatory for this suite: no in-memory balance substitute.
const url = process.env.CREDITS_TEST_DATABASE_URL;
if (!url) throw new Error('Set CREDITS_TEST_DATABASE_URL to a dedicated PostgreSQL test database.');
const pool = createCreditPool(url), service = new CreditService(pool);
before(async () => { await migrateCredits(pool); });
after(async () => { await pool.end(); });
async function fixture(balance = 100) {
  const id = randomUUID();
  await pool.query('INSERT INTO studio_users(id,issuer,subject,name) VALUES($1,$2,$3,$4)', [id, 'https://test.invalid', id, 'Test user']);
  await pool.query('INSERT INTO studio_wallets(user_id,balance) VALUES($1,$2)', [id, balance]);
  await pool.query('UPDATE studio_prices SET cost=60 WHERE key=$1', ['ai.livery']);
  return id;
}
const inputHash = 'a'.repeat(64), response = { body: Buffer.from('{"ok":true}'), type: 'application/json', status: 200, disposition: '' };
test('concurrent reservations cannot overspend; successful replay cannot debit twice', async () => {
  const id = await fixture(), a = await service.quote(id, 'ai.livery', inputHash), b = await service.quote(id, 'ai.livery', inputHash);
  const attempts = await Promise.allSettled([service.reserve(id, randomUUID(), a.id, 'ai.livery', inputHash), service.reserve(id, randomUUID(), b.id, 'ai.livery', inputHash)]);
  assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 1);
  const operation = (attempts.find(x => x.status === 'fulfilled') as PromiseFulfilledResult<any>).value;
  await service.capture(operation.id, response); await service.capture(operation.id, response);
  assert.equal((await service.wallet(id)).balance, 40); assert.equal((await service.wallet(id)).reserved, 0);
});
test('failure releases exactly once and late success cannot capture', async () => {
  const id = await fixture(), quote = await service.quote(id, 'ai.livery', inputHash);
  const operation = await service.reserve(id, randomUUID(), quote.id, 'ai.livery', inputHash);
  await service.release(operation.id, 'failed'); await service.release(operation.id, 'failed');
  await assert.rejects(service.capture(operation.id, response));
  assert.deepEqual(await service.wallet(id), { balance: 100, reserved: 0, available: 100 });
});
test('idempotency keys bind exact input, feature and quote owner', async () => {
  const id = await fixture(), other = await fixture(), quote = await service.quote(id, 'ai.livery', inputHash), key = randomUUID();
  await assert.rejects(service.reserve(other, key, quote.id, 'ai.livery', inputHash));
  const operation = await service.reserve(id, key, quote.id, 'ai.livery', inputHash);
  await service.capture(operation.id, response);
  const replay = await service.reserve(id, key, quote.id, 'ai.livery', inputHash); assert.equal(replay.state, 'captured');
  await assert.rejects(service.reserve(id, key, quote.id, 'ai.livery', 'b'.repeat(64)));
});
test('expired leases release after restart and fence abandoned workers', async () => {
  const id = await fixture(), quote = await service.quote(id, 'ai.livery', inputHash);
  const operation = await service.reserve(id, randomUUID(), quote.id, 'ai.livery', inputHash);
  await pool.query('UPDATE studio_operations SET lease_until=now()-interval \'1 second\' WHERE id=$1', [operation.id]);
  await new CreditService(pool).reap();
  assert.equal((await service.wallet(id)).reserved, 0); await assert.rejects(service.capture(operation.id, response));
});
test('quotes retain exact accepted price and expired quotes reject before work', async () => {
  const id = await fixture(), quote = await service.quote(id, 'ai.livery', inputHash);
  await pool.query('UPDATE studio_prices SET cost=99 WHERE key=$1', ['ai.livery']);
  const operation = await service.reserve(id, randomUUID(), quote.id, 'ai.livery', inputHash); assert.equal(operation.cost, 60);
  await service.release(operation.id, 'cancelled');
  const expired = await service.quote(id, 'ai.livery', inputHash);
  await pool.query('UPDATE studio_quotes SET expires_at=now()-interval \'1 second\' WHERE id=$1', [expired.id]);
  await assert.rejects(service.reserve(id, randomUUID(), expired.id, 'ai.livery', inputHash));
});
test('history cannot be edited or removed', async () => {
  const id = await fixture(), quote = await service.quote(id, 'ai.livery', inputHash), operation = await service.reserve(id, randomUUID(), quote.id, 'ai.livery', inputHash);
  await assert.rejects(pool.query('DELETE FROM studio_ledger WHERE user_id=$1', [id]), /append-only/);
  await assert.rejects(pool.query('UPDATE studio_audit SET actor=$1 WHERE target=$2', ['forged', operation.id]), /append-only/);
  await service.release(operation.id, 'test completed');
});
async function orderFixture(balance = 0) {
  const userId = await fixture(balance), packageId = randomUUID(), orderId = randomUUID();
  await pool.query('INSERT INTO studio_packages(id,name,credits,amount,currency) VALUES($1,$2,100,1000,$3)', [packageId, 'Test pack', 'eur']);
  await pool.query('INSERT INTO studio_orders(id,user_id,request_key,package_id,package_name,credits,amount,currency) VALUES($1,$2,$3,$4,$5,100,1000,$6)', [orderId, userId, randomUUID(), packageId, 'Test pack', 'eur']);
  const snapshot: PaymentSnapshot = { orderId, userId, sessionId: `cs_${orderId}`, paymentIntent: `pi_${orderId}`, paid: true, amount: 1000, currency: 'eur', credits: 100, refunded: 0 };
  return { userId, orderId, snapshot };
}
test('duplicate payment snapshots grant once even with simultaneous webhook deliveries', async () => {
  const { userId, snapshot } = await orderFixture();
  await Promise.all(Array.from({ length: 12 }, () => applyPaymentSnapshot(pool, snapshot)));
  assert.equal((await service.wallet(userId)).balance, 100);
});
test('unpaid, altered amount, currency, owner or credit metadata cannot fund a wallet', async () => {
  const { userId, snapshot } = await orderFixture();
  await applyPaymentSnapshot(pool, { ...snapshot, paid: false });
  for (const patch of [{ amount: 999 }, { currency: 'usd' }, { credits: 101 }, { userId: randomUUID() }]) await assert.rejects(applyPaymentSnapshot(pool, { ...snapshot, ...patch }));
  assert.equal((await service.wallet(userId)).balance, 0);
});
test('refund before fulfillment and reordered cumulative refunds never duplicate or undo revocation', async () => {
  const { userId, snapshot } = await orderFixture();
  await applyPaymentSnapshot(pool, { ...snapshot, refunded: 1 }); assert.equal((await service.wallet(userId)).balance, 99);
  await applyPaymentSnapshot(pool, { ...snapshot, refunded: 333 }); assert.equal((await service.wallet(userId)).balance, 66);
  await Promise.all([applyPaymentSnapshot(pool, { ...snapshot, refunded: 333 }), applyPaymentSnapshot(pool, { ...snapshot, refunded: 1 }), applyPaymentSnapshot(pool, snapshot)]);
  assert.equal((await service.wallet(userId)).balance, 66);
  await applyPaymentSnapshot(pool, { ...snapshot, refunded: 1000 }); assert.equal((await service.wallet(userId)).balance, 0);
});
test('refund of spent credits records debt and blocks new reservations without corrupting existing holds', async () => {
  const { userId, snapshot } = await orderFixture(); await applyPaymentSnapshot(pool, snapshot);
  const quote = await service.quote(userId, 'ai.livery', inputHash), op = await service.reserve(userId, randomUUID(), quote.id, 'ai.livery', inputHash);
  await applyPaymentSnapshot(pool, { ...snapshot, refunded: 1000 });
  await service.capture(op.id, response); assert.deepEqual(await service.wallet(userId), { balance: -60, reserved: 0, available: -60 });
  const next = await service.quote(userId, 'ai.livery', inputHash); await assert.rejects(service.reserve(userId, randomUUID(), next.id, 'ai.livery', inputHash));
});
test('Stripe reconciliation excludes pending and failed refunds; repeated events remain idempotent', async () => {
  const { userId, orderId, snapshot } = await orderFixture();
  await pool.query('UPDATE studio_orders SET checkout_id=$2 WHERE id=$1', [orderId, snapshot.sessionId]);
  const stripe = new Stripe('sk_test_local_fixture');
  stripe.checkout.sessions.retrieve = (async () => ({ id: snapshot.sessionId, livemode: false, mode: 'payment', payment_status: 'paid', status: 'complete', amount_total: 1000, currency: 'eur',
    client_reference_id: userId, metadata: { studio_order_id: orderId, studio_credits: '100' },
    payment_intent: { id: snapshot.paymentIntent, status: 'succeeded', livemode: false, amount_received: 1000, currency: 'eur', metadata: { studio_order_id: orderId } } })) as any;
  stripe.refunds.list = (() => ({ async *[Symbol.asyncIterator]() { yield { amount: 300, status: 'pending' }; yield { amount: 400, status: 'failed' }; yield { amount: 100, status: 'succeeded' }; } })) as any;
  const payments = new CreditPayments(pool, stripe, 'https://studio.test', false);
  const event = { id: `evt_${randomUUID()}`, type: 'checkout.session.completed', livemode: false, data: { object: { id: snapshot.sessionId, metadata: { studio_order_id: orderId } } } } as unknown as Stripe.Event;
  await payments.handleEvent(event); await payments.handleEvent(event); await payments.handleEvent({ ...event, id: `evt_${randomUUID()}` });
  assert.equal((await service.wallet(userId)).balance, 90);
});
test('Checkout retries keep the original package snapshot and Stripe idempotency key', async () => {
  const userId = await fixture(0), packageId = randomUUID(), key = randomUUID(), stripe = new Stripe('sk_test_local_fixture');
  await pool.query('INSERT INTO studio_packages(id,name,credits,amount,currency,active) VALUES($1,$2,100,500,$3,true)', [packageId, 'Original pack', 'eur']);
  const calls: any[] = [];
  stripe.checkout.sessions.create = (async (body: Stripe.Checkout.SessionCreateParams, options: Stripe.RequestOptions) => {
    calls.push({ body, options }); return { id: `cs_${body.metadata!.studio_order_id}`, url: 'https://checkout.stripe.com/c/pay/test_fixture', livemode: false };
  }) as any;
  const payments = new CreditPayments(pool, stripe, 'https://studio.test', false);
  const first = await payments.checkout(userId, packageId, key);
  await pool.query('UPDATE studio_packages SET credits=999,amount=9999 WHERE id=$1', [packageId]);
  const second = await payments.checkout(userId, packageId, key);
  assert.equal(first.orderId, second.orderId); assert.equal(calls[0].options.idempotencyKey, calls[1].options.idempotencyKey);
  assert.equal(calls[1].body.line_items[0].price_data.unit_amount, 500); assert.equal(calls[1].body.metadata.studio_credits, '100');
  assert.equal((await service.wallet(userId)).balance, 0, 'Creating or returning from Checkout must not fund the wallet');
});
test('admin refund requests are durable/idempotent, block excess pending refunds and wait for success', async () => {
  const { userId, orderId, snapshot } = await orderFixture(); await applyPaymentSnapshot(pool, snapshot);
  const stripe = new Stripe('sk_test_local_fixture'); let succeeded = false, creates = 0;
  stripe.checkout.sessions.retrieve = (async () => ({ id: snapshot.sessionId, livemode: false, mode: 'payment', payment_status: 'paid', status: 'complete', amount_total: 1000, currency: 'eur', client_reference_id: userId,
    metadata: { studio_order_id: orderId, studio_credits: '100' }, payment_intent: { id: snapshot.paymentIntent, status: 'succeeded', livemode: false, amount_received: 1000, currency: 'eur', metadata: { studio_order_id: orderId } } })) as any;
  stripe.refunds.create = (async () => { creates++; return { id: `re_${orderId}`, status: 'pending', amount: 200 }; }) as any;
  stripe.refunds.retrieve = (async () => ({ id: `re_${orderId}`, status: succeeded ? 'succeeded' : 'pending', amount: 200 })) as any;
  stripe.refunds.list = (() => ({ async *[Symbol.asyncIterator]() { yield { id: `re_${orderId}`, amount: 200, status: succeeded ? 'succeeded' : 'pending' }; } })) as any;
  const payments = new CreditPayments(pool, stripe, 'https://studio.test', false), key = randomUUID();
  await payments.requestRefund(userId, orderId, 200, 'Requested by customer', key);
  await payments.requestRefund(userId, orderId, 200, 'Requested by customer', key);
  assert.equal(creates, 1); assert.equal((await service.wallet(userId)).balance, 100);
  await assert.rejects(payments.requestRefund(userId, orderId, 900, 'Exceeds pending remainder', randomUUID()));
  await assert.rejects(payments.requestRefund(userId, orderId, 201, 'Requested by customer', key));
  succeeded = true; await payments.requestRefund(userId, orderId, 200, 'Requested by customer', key);
  assert.equal((await service.wallet(userId)).balance, 80); assert.equal(creates, 1);
});
