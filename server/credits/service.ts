import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { PoolClient } from 'pg';
import { STUDIO_FEATURES, type StudioFeature } from '../../src/utils/studioCreditFeatures.ts';
import { audit, ensureCredit, requestKey, transaction, uuidPattern } from './database.ts';

export type SavedResponse = { body: Buffer; type: string; status: number; disposition: string };
export type CreditOperation = {
  id: string; user_id: string; feature: StudioFeature; input_hash: string; quote_id: string; cost: number;
  state: 'reserved' | 'captured' | 'released'; worker: string; lease_until: Date; resource_id?: string;
  response?: Buffer; response_type?: string; response_status?: number; response_disposition?: string;
};
export async function ledger(db: PoolClient, userId: string, kind: string, delta: number, reservedDelta: number, reference: string, description: string) {
  const wallet = (await db.query(`UPDATE studio_wallets SET balance=balance+$2,reserved=reserved+$3,updated_at=now()
    WHERE user_id=$1 RETURNING balance,reserved`, [userId, delta, reservedDelta])).rows[0];
  ensureCredit(wallet && Number.isSafeInteger(Number(wallet.balance)) && Number.isSafeInteger(Number(wallet.reserved)), 503, 'Wallet amount exceeds supported limits.');
  await db.query(`INSERT INTO studio_ledger(user_id,kind,delta,reserved_delta,balance,reserved,reference,description)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [userId, kind, delta, reservedDelta, wallet.balance, wallet.reserved, reference, description]);
}
export class CreditService {
  readonly worker = randomUUID();
  readonly pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }
  async wallet(userId: string) {
    const wallet = (await this.pool.query('SELECT balance,reserved FROM studio_wallets WHERE user_id=$1', [userId])).rows[0];
    ensureCredit(wallet, 404, 'Wallet not found.');
    const balance = Number(wallet.balance), reserved = Number(wallet.reserved);
    ensureCredit(Number.isSafeInteger(balance) && Number.isSafeInteger(reserved) && Number.isSafeInteger(balance - reserved), 503, 'Wallet amount exceeds supported limits.');
    return { balance, reserved, available: balance - reserved };
  }
  async quote(userId: string, feature: string, inputHash: string) {
    ensureCredit(Object.hasOwn(STUDIO_FEATURES, feature) && /^[a-f0-9]{64}$/.test(inputHash), 400, 'Unsupported operation or input hash.');
    const price = (await this.pool.query('SELECT cost FROM studio_prices WHERE key=$1', [feature])).rows[0];
    ensureCredit(price, 503, 'Feature pricing is not configured.');
    const id = randomUUID();
    const quote = (await this.pool.query(`INSERT INTO studio_quotes(id,user_id,feature,input_hash,cost,expires_at)
      VALUES($1,$2,$3,$4,$5,now()+interval '5 minutes') RETURNING id,cost,expires_at`, [id, userId, feature, inputHash, price.cost])).rows[0];
    return { ...quote, feature, label: STUDIO_FEATURES[feature as StudioFeature], wallet: await this.wallet(userId) };
  }
  async reserve(userId: string, key: string, quoteId: string, feature: StudioFeature, inputHash: string): Promise<CreditOperation> {
    requestKey(key); ensureCredit(uuidPattern.test(quoteId || ''), 409, 'Review the operation cost before executing.');
    return transaction(this.pool, async db => {
      // A per-user lock serializes duplicate keys and keeps balance checks atomic.
      const wallet = (await db.query('SELECT balance,reserved FROM studio_wallets WHERE user_id=$1 FOR UPDATE', [userId])).rows[0];
      ensureCredit(wallet, 404, 'Wallet not found.');
      const previous = (await db.query('SELECT * FROM studio_operations WHERE user_id=$1 AND request_key=$2', [userId, key])).rows[0] as CreditOperation | undefined;
      if (previous) {
        ensureCredit(previous.feature === feature && previous.input_hash === inputHash && previous.quote_id === quoteId, 409, 'Idempotency key was already used for different work.');
        ensureCredit(previous.state !== 'released', 409, 'This operation ended without charge. Request a new quote to retry.');
        return previous;
      }
      const quote = (await db.query('SELECT * FROM studio_quotes WHERE id=$1 AND user_id=$2 AND expires_at>now() FOR UPDATE', [quoteId, userId])).rows[0];
      ensureCredit(quote && quote.feature === feature && quote.input_hash === inputHash, 409, 'The quote expired or does not match this operation. Review the cost again.');
      ensureCredit(!(await db.query('SELECT 1 FROM studio_operations WHERE quote_id=$1', [quoteId])).rowCount, 409, 'This quote has already been used.');
      ensureCredit(BigInt(wallet.balance) - BigInt(wallet.reserved) >= BigInt(quote.cost), 402, 'Insufficient available Studio Credits.');
      const operation = (await db.query(`INSERT INTO studio_operations(id,user_id,request_key,quote_id,feature,input_hash,cost,state,worker,lease_until)
        VALUES($1,$2,$3,$4,$5,$6,$7,'reserved',$8,now()+interval '90 seconds') RETURNING *`, [randomUUID(), userId, key, quoteId, feature, inputHash, quote.cost, this.worker])).rows[0];
      await ledger(db, userId, 'reserve', 0, quote.cost, operation.id, STUDIO_FEATURES[feature]);
      await audit(db, userId, 'credits.reserve', operation.id, { feature, cost: quote.cost });
      return operation;
    });
  }
  async heartbeat(id: string) {
    return (await this.pool.query(`UPDATE studio_operations SET lease_until=now()+interval '90 seconds'
      WHERE id=$1 AND worker=$2 AND state='reserved' AND lease_until>now()`, [id, this.worker])).rowCount === 1;
  }
  async capture(id: string, response?: SavedResponse) {
    return transaction(this.pool, async db => {
      const op = (await db.query('SELECT * FROM studio_operations WHERE id=$1 FOR UPDATE', [id])).rows[0] as CreditOperation;
      ensureCredit(op, 404, 'Operation not found.');
      if (op.state === 'captured') return;
      ensureCredit(op.state === 'reserved' && op.worker === this.worker, 409, 'The operation reservation is no longer active.');
      // Use database time, not worker clocks. An expired worker must never publish a result.
      ensureCredit((await db.query('SELECT 1 FROM studio_operations WHERE id=$1 AND lease_until>now()', [id])).rowCount, 409, 'The operation lease expired; no result was delivered.');
      await db.query('SELECT 1 FROM studio_wallets WHERE user_id=$1 FOR UPDATE', [op.user_id]);
      await ledger(db, op.user_id, 'capture', -op.cost, -op.cost, op.id, STUDIO_FEATURES[op.feature]);
      await db.query(`UPDATE studio_operations SET state='captured',finished_at=now(),response=COALESCE($2,response),response_type=COALESCE($3,response_type),
        response_status=COALESCE($4,response_status),response_disposition=COALESCE($5,response_disposition) WHERE id=$1`, [id, response?.body, response?.type, response?.status, response?.disposition]);
      await audit(db, op.user_id, 'credits.capture', id, { cost: op.cost });
    });
  }
  async release(id: string, reason: string, expiredOnly = false) {
    await transaction(this.pool, async db => {
      const op = (await db.query('SELECT * FROM studio_operations WHERE id=$1 FOR UPDATE', [id])).rows[0] as CreditOperation;
      if (!op || op.state !== 'reserved') return;
      if (expiredOnly && !(await db.query('SELECT 1 FROM studio_operations WHERE id=$1 AND lease_until<=now()', [id])).rowCount) return;
      if (!expiredOnly) ensureCredit(op.worker === this.worker, 409, 'Another worker owns this operation.');
      await db.query('SELECT 1 FROM studio_wallets WHERE user_id=$1 FOR UPDATE', [op.user_id]);
      await ledger(db, op.user_id, 'release', 0, -op.cost, op.id, `${STUDIO_FEATURES[op.feature]}: ${reason.slice(0, 160)}`);
      await db.query("UPDATE studio_operations SET state='released',finished_at=now(),response=NULL WHERE id=$1", [id]);
      await audit(db, op.user_id, 'credits.release', id, { reason: reason.slice(0, 160) });
    });
  }
  async defer(id: string, resource: string, response: SavedResponse) {
    ensureCredit(uuidPattern.test(resource), 503, 'Invalid render job identifier.');
    const result = await this.pool.query(`UPDATE studio_operations SET resource_id=$3,response=$4,response_type=$5,response_status=$6,response_disposition=$7
      WHERE id=$1 AND worker=$2 AND state='reserved' AND lease_until>now()`, [id, this.worker, resource, response.body, response.type, response.status, response.disposition]);
    ensureCredit(result.rowCount === 1, 409, 'Render reservation expired.');
  }
  async resource(userId: string, resourceId: string) {
    const op = (await this.pool.query('SELECT id,state,worker FROM studio_operations WHERE user_id=$1 AND resource_id=$2', [userId, resourceId])).rows[0];
    ensureCredit(op, 404, 'Render job not found.'); return op;
  }
  async reap() {
    const { rows } = await this.pool.query("SELECT id FROM studio_operations WHERE state='reserved' AND lease_until<=now() LIMIT 200");
    for (const { id } of rows) await this.release(id, 'Abandoned operation recovered automatically', true);
    await this.pool.query('DELETE FROM studio_sessions WHERE expires_at<now()');
    await this.pool.query('DELETE FROM studio_logins WHERE expires_at<now()');
    await this.pool.query("DELETE FROM studio_quotes q WHERE expires_at<now()-interval '1 day' AND NOT EXISTS(SELECT 1 FROM studio_operations o WHERE o.quote_id=q.id)");
    // Idempotency records and financial history survive artifact retention.
    await this.pool.query("UPDATE studio_operations SET response=NULL WHERE finished_at<now()-interval '24 hours' AND response IS NOT NULL");
  }
}
