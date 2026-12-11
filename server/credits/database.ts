import { readFile } from 'node:fs/promises';
import pg from 'pg';
import type { PoolClient } from 'pg';
import { STUDIO_FEATURES, CREDIT_LIMIT } from '../../src/utils/studioCreditFeatures.ts';

export class CreditError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function ensureCredit(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new CreditError(status, message);
}
export function integer(value: unknown, min = 0, max = CREDIT_LIMIT): number {
  ensureCredit(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 400, 'Invalid integer amount.');
  return value;
}
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function requestKey(value: unknown) {
  ensureCredit(typeof value === 'string' && /^[a-zA-Z0-9_-]{16,100}$/.test(value), 400, 'A valid Idempotency-Key is required.');
  return value;
}
export function createCreditPool(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 12, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
    statement_timeout: 15000, application_name: 'skytool-credits' });
  pool.on('error', () => console.error('Studio Credits database connection interrupted.'));
  return pool;
}
export async function transaction<T>(pool: pg.Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try { await db.query('BEGIN'); const value = await work(db); await db.query('COMMIT'); return value; }
  catch (error) { await db.query('ROLLBACK').catch(() => {}); throw error; }
  finally { db.release(); }
}
export async function audit(db: PoolClient, actor: string, action: string, target: string, details: object = {}) {
  await db.query('INSERT INTO studio_audit(actor,action,target,details) VALUES($1,$2,$3,$4)', [actor, action, target, details]);
}
export async function migrateCredits(pool: pg.Pool) {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(725310012)');
    await db.query(sql);
    for (const key of Object.keys(STUDIO_FEATURES)) await db.query('INSERT INTO studio_prices(key) VALUES($1) ON CONFLICT DO NOTHING', [key]);
  });
}
