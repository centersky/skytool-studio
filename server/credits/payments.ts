import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import Stripe from 'stripe';
import { audit, ensureCredit, integer, requestKey, transaction, uuidPattern } from './database.ts';
import { ledger } from './service.ts';

export type PaymentSnapshot = { orderId: string; sessionId: string; paymentIntent: string; paid: boolean; amount: number; currency: string; refunded: number; credits: number; userId: string };
/** Monotonic reconciliation also handles a refund delivered before purchase fulfillment. */
export async function applyPaymentSnapshot(pool: pg.Pool, snapshot: PaymentSnapshot) {
  await transaction(pool, async db => {
    const order = (await db.query('SELECT * FROM studio_orders WHERE id=$1 FOR UPDATE', [snapshot.orderId])).rows[0];
    ensureCredit(order && (!order.checkout_id || order.checkout_id === snapshot.sessionId) && (!order.payment_intent || order.payment_intent === snapshot.paymentIntent)
      && order.amount === snapshot.amount && order.currency === snapshot.currency && order.credits === snapshot.credits && order.user_id === snapshot.userId, 409, 'Processor payment does not match the stored order.');
    ensureCredit(Number.isSafeInteger(snapshot.refunded) && snapshot.refunded >= 0 && snapshot.refunded <= order.amount, 409, 'Invalid processor refund total.');
    if (!snapshot.paid) return;
    await db.query('SELECT 1 FROM studio_wallets WHERE user_id=$1 FOR UPDATE', [order.user_id]);
    if (!order.paid) {
      await ledger(db, order.user_id, 'purchase', order.credits, 0, order.id, `${order.package_name}: ${order.credits} credits`);
      await audit(db, 'stripe', 'payment.fulfilled', order.id, { amount: order.amount, currency: order.currency, credits: order.credits });
    }
    const refunded = Math.max(order.refunded_amount, snapshot.refunded);
    // Values are bounded (1e9 credits * 1e8 money); use BigInt to avoid rounding errors.
    const revoked = Number((BigInt(order.credits) * BigInt(refunded) + BigInt(order.amount) - 1n) / BigInt(order.amount));
    if (revoked > order.revoked_credits) {
      await ledger(db, order.user_id, 'refund', -(revoked - order.revoked_credits), 0, `${order.id}:${refunded}`, `Payment refund: ${refunded} ${order.currency} minor units; ${revoked} credits revoked in total`);
      await audit(db, 'stripe', 'payment.refunded', order.id, { refundedAmount: refunded, revokedCredits: revoked });
    }
    await db.query(`UPDATE studio_orders SET paid=true,checkout_id=$2,payment_intent=$3,refunded_amount=$4,revoked_credits=$5 WHERE id=$1`,
      [order.id, snapshot.sessionId, snapshot.paymentIntent, refunded, revoked]);
  });
}

export class CreditPayments {
  readonly pool: pg.Pool;
  readonly stripe: Stripe;
  readonly origin: string;
  readonly live: boolean;
  constructor(pool: pg.Pool, stripe: Stripe, origin: string, live: boolean) {
    this.pool = pool;
    this.stripe = stripe;
    this.origin = origin;
    this.live = live;
  }
  async checkout(userId: string, packageId: string, key: string) {
    requestKey(key); ensureCredit(uuidPattern.test(packageId || ''), 400, 'Select a valid credit package.');
    const order = await transaction(this.pool, async db => {
      await db.query('SELECT 1 FROM studio_wallets WHERE user_id=$1 FOR UPDATE', [userId]);
      const prior = (await db.query('SELECT * FROM studio_orders WHERE user_id=$1 AND request_key=$2', [userId, key])).rows[0];
      if (prior) { ensureCredit(prior.package_id === packageId, 409, 'Checkout key was used for another package.'); return prior; }
      const pack = (await db.query('SELECT * FROM studio_packages WHERE id=$1 AND active FOR SHARE', [packageId])).rows[0];
      ensureCredit(pack, 404, 'This credit package is unavailable.');
      const created = (await db.query(`INSERT INTO studio_orders(id,user_id,request_key,package_id,package_name,credits,amount,currency)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [randomUUID(), userId, key, pack.id, pack.name, pack.credits, pack.amount, pack.currency])).rows[0];
      await audit(db, userId, 'checkout.requested', created.id, { packageId, credits: pack.credits, amount: pack.amount, currency: pack.currency });
      return created;
    });
    ensureCredit(!order.paid && !order.closed, 409, 'This checkout has already completed or expired.');
    // Stripe retains idempotency keys for at least 24h; never retry a create after that window.
    ensureCredit(Date.now() - new Date(order.created_at).getTime() < 23 * 3600000, 409, 'Checkout expired. Start a new purchase.');
    const metadata = { studio_order_id: order.id, studio_user_id: order.user_id, studio_credits: String(order.credits) };
    const session = await this.stripe.checkout.sessions.create({ mode: 'payment', client_reference_id: order.user_id, metadata,
      payment_intent_data: { metadata }, line_items: [{ quantity: 1, price_data: { currency: order.currency, unit_amount: order.amount,
        product_data: { name: `${order.package_name} — ${order.credits} Studio Credits` } } }],
      success_url: `${this.origin}/?studioCheckout=returned`, cancel_url: `${this.origin}/?studioCheckout=cancelled`,
    }, { idempotencyKey: `studio-checkout-${order.id}` });
    ensureCredit(session.url && session.livemode === this.live, 503, 'Checkout could not be created in the configured payment mode.');
    await this.pool.query('UPDATE studio_orders SET checkout_id=$2,checkout_url=$3 WHERE id=$1', [order.id, session.id, session.url]);
    return { orderId: order.id, url: session.url };
  }
  async reconcileSession(sessionId: string) {
    await this.pool.query('UPDATE studio_orders SET reconciled_at=now() WHERE checkout_id=$1', [sessionId]);
    const session = await this.stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
    ensureCredit(session.livemode === this.live && session.mode === 'payment' && session.metadata?.studio_order_id, 409, 'Unexpected checkout mode or metadata.');
    const orderId = session.metadata.studio_order_id;
    if (session.status === 'expired') { await this.pool.query('UPDATE studio_orders SET closed=true WHERE id=$1 AND NOT paid', [orderId]); return; }
    if (session.payment_status !== 'paid') return;
    const pi = typeof session.payment_intent === 'string' ? await this.stripe.paymentIntents.retrieve(session.payment_intent) : session.payment_intent;
    ensureCredit(pi && pi.status === 'succeeded' && pi.livemode === this.live && pi.metadata.studio_order_id === orderId
      && pi.amount_received === session.amount_total && pi.currency === session.currency, 409, 'Payment is not fully settled.');
    let refunded = 0;
    // Include only succeeded refunds; pending/failed attempts must not revoke credits.
    for await (const refund of this.stripe.refunds.list({ payment_intent: pi.id, limit: 100 })) if (refund.status === 'succeeded') refunded += refund.amount;
    await applyPaymentSnapshot(this.pool, { orderId, sessionId: session.id, paymentIntent: pi.id, paid: true,
      amount: session.amount_total!, currency: session.currency!, refunded, userId: session.client_reference_id!, credits: Number(session.metadata.studio_credits) });
  }
  async handleEvent(event: Stripe.Event) {
    ensureCredit(event.livemode === this.live && !event.account, 400, 'Unexpected Stripe account or payment mode.');
    const existing = await this.pool.query('INSERT INTO studio_events(id,type) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id', [event.id, event.type]);
    if (!existing.rowCount && (await this.pool.query('SELECT processed_at FROM studio_events WHERE id=$1', [event.id])).rows[0]?.processed_at) return;
    const data = event.data.object as any;
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'].includes(event.type)) {
      // Ignore other products in the same account, but never trust unverified checkout metadata to grant credits.
      if (data.metadata?.studio_order_id) await this.reconcileSession(data.id);
    } else if (['charge.refunded', 'refund.created', 'refund.updated', 'refund.failed', 'charge.refund.updated'].includes(event.type)) {
      let intent = typeof data.payment_intent === 'string' ? data.payment_intent : data.payment_intent?.id;
      if (!intent && data.charge) { const charge = await this.stripe.charges.retrieve(typeof data.charge === 'string' ? data.charge : data.charge.id); intent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id; }
      if (intent) {
        const pi = await this.stripe.paymentIntents.retrieve(intent), orderId = pi.metadata.studio_order_id;
        if (orderId) {
          const order = (await this.pool.query('SELECT checkout_id FROM studio_orders WHERE id=$1', [orderId])).rows[0];
          ensureCredit(order?.checkout_id, 503, 'Checkout association is awaiting reconciliation.');
          await this.reconcileSession(order.checkout_id);
        }
      }
    }
    await this.pool.query('UPDATE studio_events SET processed_at=now() WHERE id=$1', [event.id]);
  }
  async requestRefund(actor: string, orderId: string, amount: number, reason: string, key: string) {
    requestKey(key); integer(amount, 1, 100000000);
    ensureCredit(uuidPattern.test(orderId || '') && typeof reason === 'string' && reason.trim().length >= 5 && reason.length <= 500, 400, 'A valid order, amount and refund reason are required.');
    const request = await transaction(this.pool, async db => {
      const order = (await db.query('SELECT * FROM studio_orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
      ensureCredit(order?.paid && order.payment_intent, 409, 'Only confirmed payments can be refunded.');
      const prior = (await db.query('SELECT * FROM studio_refund_requests WHERE actor=$1 AND request_key=$2', [actor, key])).rows[0];
      if (prior) { ensureCredit(prior.order_id === orderId && prior.amount === amount && prior.reason === reason, 409, 'Refund key was already used for another request.'); return { ...prior, payment_intent: order.payment_intent }; }
      const pending = Number((await db.query("SELECT COALESCE(sum(amount),0) AS amount FROM studio_refund_requests WHERE order_id=$1 AND state IN ('requested','pending','requires_action')", [orderId])).rows[0].amount);
      ensureCredit(amount <= order.amount - order.refunded_amount - pending, 409, 'Refund exceeds the unrefunded amount, including pending requests.');
      const created = (await db.query(`INSERT INTO studio_refund_requests(id,actor,request_key,order_id,amount,reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [randomUUID(), actor, key, orderId, amount, reason])).rows[0];
      await audit(db, actor, 'refund.requested', orderId, { requestId: created.id, amount, reason });
      return { ...created, payment_intent: order.payment_intent };
    });
    ensureCredit(!['failed', 'canceled'].includes(request.state), 409, 'This refund request failed. Review its status and submit a new request if needed.');
    if (!request.stripe_id && Date.now() - new Date(request.created_at).getTime() >= 23 * 3600000) {
      // Resolve an uncertain response without recreating a monetary action after Stripe key retention.
      for await (const prior of this.stripe.refunds.list({ payment_intent: request.payment_intent, limit: 100 })) {
        if (prior.metadata?.studio_refund_id === request.id) { request.stripe_id = prior.id; break; }
      }
      ensureCredit(request.stripe_id, 409, 'An uncertain old refund requires processor review; no new refund was issued.');
    }
    let refund: Stripe.Refund;
    try {
      refund = request.stripe_id ? await this.stripe.refunds.retrieve(request.stripe_id) : await this.stripe.refunds.create({ payment_intent: request.payment_intent, amount: request.amount,
        metadata: { studio_refund_id: request.id, studio_reason: request.reason.slice(0, 500) } }, { idempotencyKey: `studio-refund-${request.id}` });
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && !request.stripe_id) await transaction(this.pool, async db => {
        await db.query("UPDATE studio_refund_requests SET state='failed' WHERE id=$1 AND stripe_id IS NULL", [request.id]);
        await audit(db, actor, 'refund.rejected', orderId, { requestId: request.id });
      });
      throw error;
    }
    await this.pool.query('UPDATE studio_refund_requests SET stripe_id=$2,state=$3 WHERE id=$1', [request.id, refund.id, refund.status || 'pending']);
    const order = (await this.pool.query('SELECT checkout_id FROM studio_orders WHERE id=$1', [orderId])).rows[0];
    await this.reconcileSession(order.checkout_id);
    return { id: request.id, status: refund.status };
  }
  async recover() {
    const refunds = (await this.pool.query("SELECT * FROM studio_refund_requests WHERE state IN ('requested','pending','requires_action') ORDER BY created_at LIMIT 30")).rows;
    for (const refund of refunds) await this.requestRefund(refund.actor, refund.order_id, refund.amount, refund.reason, refund.request_key).catch(() => {});
    const pending = (await this.pool.query("SELECT checkout_id FROM studio_orders WHERE checkout_id IS NOT NULL AND NOT paid AND NOT closed ORDER BY reconciled_at ASC NULLS FIRST,created_at LIMIT 30")).rows;
    for (const order of pending) await this.reconcileSession(order.checkout_id).catch(() => {});
  }
}
