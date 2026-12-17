import { createHash, randomUUID } from 'node:crypto';
import express from 'express';
import type { Express, Request, RequestHandler, ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { unzipSync, strFromU8 } from 'fflate';
import Stripe from 'stripe';
import { projectRouter } from './projects.ts';
import { STUDIO_FEATURES, type StudioFeature } from '../../src/utils/studioCreditFeatures.ts';
import { audit, CreditError, createCreditPool, ensureCredit, integer, requestKey, transaction, uuidPattern } from './database.ts';
import { asyncRoute, originGuard, readAuthConfig, requireStudioAdmin, requireStudioUser, studioAuth } from './auth.ts';
import { CreditService, type SavedResponse } from './service.ts';
import { CreditPayments } from './payments.ts';

export function classifyStudioOperation(req: Request): StudioFeature | null {
  if (req.method !== 'POST') return null;
  const pathname = new URL(req.originalUrl || req.path, 'http://studio.invalid').pathname;
  const fixed: Record<string, StudioFeature> = { '/api/ai/livery': 'ai.livery', '/api/livery-studio/concepts': 'ai.livery', '/api/livery-studio/photo-wrap': 'ai.livery', '/api/ai/reference-analyze': 'ai.reference', '/api/ai/edit-command': 'ai.edit', '/api/vehicle-export': 'vehicle.export', '/api/photo-render/jobs': 'photo.render', '/api/emergency-lights/convert-els': 'emergency.export' };
  if (fixed[pathname]) return fixed[pathname];
  if (['/api/advanced-uv', '/api/emergency-lights', '/api/license-plates'].includes(pathname)) {
    ensureCredit(Buffer.isBuffer(req.body), 422, 'Expected a ZIP operation.');
    let count = 0;
    const files = unzipSync(req.body, { filter: file => {
      ensureCredit(++count <= 40000, 422, 'Too many archive entries.');
      if (file.name !== 'manifest.json') return false;
      ensureCredit(file.originalSize <= 4 * 1024 * 1024, 422, 'Operation manifest is too large.'); return true;
    } });
    ensureCredit(files['manifest.json'], 422, 'Missing operation manifest.');
    let action: unknown;
    try { action = JSON.parse(strFromU8(files['manifest.json'])).action; } catch { throw new CreditError(422, 'Invalid operation manifest.'); }
    if (pathname === '/api/advanced-uv') { ensureCredit(typeof action === 'string' && ['inspect', 'apply'].includes(action), 422, 'Invalid UV action.'); return action === 'inspect' ? 'uv.inspect' : 'uv.apply'; }
    if (pathname === '/api/license-plates') {
      ensureCredit(action === 'inspect' || action === 'export', 422, 'Invalid license plate action.');
      return action === 'export' ? 'vehicle.export' : null;
    }
    ensureCredit(typeof action === 'string' && ['inspect', 'export', 'convert-els'].includes(action), 422, 'Invalid Emergency Lights action.'); return action === 'inspect' ? 'emergency.inspect' : 'emergency.export';
  }
  return null;
}
export type StudioBilling = Awaited<ReturnType<typeof configureStudioCredits>>;
export async function configureStudioCredits(app: Express) {
  const enabled = process.env.STUDIO_CREDITS_ENABLED === 'true';
  if (!enabled) {
    // An accidental misspelling must not silently disable charging in deployment.
    ensureCredit(!process.env.STUDIO_CREDITS_ENABLED || process.env.STUDIO_CREDITS_ENABLED === 'false', 503, 'STUDIO_CREDITS_ENABLED must be true or false.');
    app.get('/api/credits/status', (_req, res) => res.set('Cache-Control', 'no-store').json({ enabled: false }));
    app.use('/api/credits', (_req, res) => res.status(503).json({ error: 'Studio Credits is not configured on this server.' }));
    return null;
  }
  const config = readAuthConfig();
  ensureCredit(process.env.DATABASE_URL && process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET, 503, 'Studio Credits requires DATABASE_URL, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.');
  ensureCredit(/^sk_(test|live)_/.test(process.env.STRIPE_SECRET_KEY) && process.env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_'), 503, 'Invalid Stripe configuration.');
  const pool = createCreditPool(process.env.DATABASE_URL), service = new CreditService(pool);
  const schema = await pool.query('SELECT version FROM studio_schema WHERE version=1');
  ensureCredit(schema.rowCount === 1, 503, 'Run npm run credits:migrate before enabling Studio Credits.');
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 20000 });
  const payments = new CreditPayments(pool, stripe, config.origin, process.env.STRIPE_SECRET_KEY.startsWith('sk_live_'));
  const auth = studioAuth(pool, config);
  app.disable('x-powered-by');
  const proxy = Number(process.env.STUDIO_TRUST_PROXY_HOPS || 0);
  ensureCredit(Number.isInteger(proxy) && proxy >= 0 && proxy <= 5, 503, 'Invalid trusted proxy hop count.');
  if (proxy) app.set('trust proxy', proxy);
  app.post('/api/credits/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    let event: Stripe.Event;
    try { event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature') || '', process.env.STRIPE_WEBHOOK_SECRET!); }
    catch { res.status(400).json({ error: 'Invalid Stripe signature.' }); return; }
    try { await payments.handleEvent(event); res.json({ received: true }); }
    catch { console.error('Studio Credits webhook reconciliation failed; Stripe should retry.', event.id); res.status(500).json({ error: 'Payment reconciliation will be retried.' }); }
  });
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, auth.authenticate, originGuard(config.origin));
  app.use('/api/auth', auth.router);
  app.get('/api/credits/status', (req, res) => res.json({ enabled: true, user: req.studioUser || null }));
  app.use('/api', (req, _res, next) => {
    const path = new URL(req.originalUrl, config.origin).pathname;
    if (['/api/ai/livery', '/api/livery-studio/identify', '/api/livery-studio/concepts', '/api/livery-studio/photo-wrap', '/api/ai/reference-analyze', '/api/ai/edit-command', '/api/vehicle-export', '/api/advanced-uv', '/api/emergency-lights', '/api/emergency-lights/convert-els'].includes(path) && req.method === 'POST'
      || path.startsWith('/api/photo-render/jobs')
      || path.startsWith('/api/upload-chunks')) {
      try { requireStudioUser(req); } catch (error) { next(error); return; }
    }
    next();
  });
  const router = express.Router();
  router.use((req, _res, next) => { try { requireStudioUser(req); next(); } catch (error) { next(error); } });
  router.use(rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
  router.use(express.json({ limit: '32kb' }));
  router.use('/projects', projectRouter(pool));
  router.get('/wallet', asyncRoute(async (req, res) => res.json(await service.wallet(requireStudioUser(req).id))));
  router.get('/packages', asyncRoute(async (_req, res) => res.json((await pool.query('SELECT id,name,credits,amount,currency FROM studio_packages WHERE active ORDER BY amount,id')).rows)));
  router.get('/history', asyncRoute(async (req, res) => {
    const before = req.query.before || '9223372036854775807'; ensureCredit(typeof before === 'string' && /^\d{1,19}$/.test(before) && BigInt(before) <= 9223372036854775807n, 400, 'Invalid history cursor.');
    const rows = (await pool.query('SELECT * FROM studio_ledger WHERE user_id=$1 AND id<$2 ORDER BY id DESC LIMIT 50', [requireStudioUser(req).id, before])).rows;
    res.json({ entries: rows, next: rows.length === 50 ? rows.at(-1).id : null });
  }));
  router.get('/orders', asyncRoute(async (req, res) => res.json((await pool.query(`SELECT id,package_name,credits,amount,currency,paid,refunded_amount,closed,created_at FROM studio_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [requireStudioUser(req).id])).rows)));
  router.get('/operations', asyncRoute(async (req, res) => res.json((await pool.query(`SELECT id,feature,cost,state,resource_id,created_at,
    response IS NOT NULL AND state='captured' AS downloadable FROM studio_operations WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [requireStudioUser(req).id])).rows)));
  router.get('/operations/:id/result', asyncRoute(async (req, res) => {
    ensureCredit(uuidPattern.test(String(req.params.id)), 404, 'Operation result not found.');
    const operation = (await pool.query("SELECT response,response_type,response_disposition,feature FROM studio_operations WHERE id=$1 AND user_id=$2 AND state='captured'", [req.params.id, requireStudioUser(req).id])).rows[0];
    ensureCredit(operation, 404, 'Operation result not found.');
    ensureCredit(operation.response && operation.feature !== 'photo.render', 410, 'This result is expired or available through Photoshooting.');
    res.type(operation.response_type); res.set('Content-Disposition', operation.response_disposition || `attachment; filename="studio-operation-${req.params.id}.json"`); res.send(operation.response);
  }));
  router.post('/quotes', asyncRoute(async (req, res) => res.json(await service.quote(requireStudioUser(req).id, req.body?.feature, req.body?.inputHash))));
  router.post('/checkout', asyncRoute(async (req, res) => res.json(await payments.checkout(requireStudioUser(req).id, req.body?.packageId, requestKey(req.get('idempotency-key'))))));
  router.use('/admin', (req, _res, next) => { try { requireStudioAdmin(req); next(); } catch (error) { next(error); } });
  router.get('/admin', asyncRoute(async (_req, res) => {
    const [prices, packages, audits, orders, refunds] = await Promise.all([
      pool.query('SELECT * FROM studio_prices ORDER BY key'), pool.query('SELECT * FROM studio_packages ORDER BY amount,id'),
      pool.query('SELECT * FROM studio_audit ORDER BY id DESC LIMIT 100'),
      pool.query('SELECT id,user_id,package_name,amount,currency,paid,refunded_amount,created_at FROM studio_orders ORDER BY created_at DESC LIMIT 100'),
      pool.query('SELECT * FROM studio_refund_requests ORDER BY created_at DESC LIMIT 100'),
    ]);
    res.json({ prices: prices.rows.map(x => ({ ...x, label: STUDIO_FEATURES[x.key as StudioFeature] })), packages: packages.rows, audit: audits.rows, orders: orders.rows, refunds: refunds.rows });
  }));
  router.put('/admin/prices/:key', asyncRoute(async (req, res) => {
    const key = String(req.params.key), user = requireStudioAdmin(req); ensureCredit(Object.hasOwn(STUDIO_FEATURES, key), 400, 'This browser-only or unknown feature cannot be priced.');
    const cost = integer(req.body?.cost), version = integer(req.body?.version, 1);
    await transaction(pool, async db => {
      const changed = await db.query('UPDATE studio_prices SET cost=$2,version=version+1 WHERE key=$1 AND version=$3 RETURNING *', [key, cost, version]);
      ensureCredit(changed.rowCount === 1, 409, 'Pricing changed in another session. Refresh before saving.');
      await audit(db, user.id, 'pricing.updated', key, { cost, previousVersion: version });
    }); res.json({ ok: true });
  }));
  router.put('/admin/packages/:id', asyncRoute(async (req, res) => {
    const id = String(req.params.id), user = requireStudioAdmin(req), { name, currency, active } = req.body || {};
    ensureCredit(uuidPattern.test(id) && typeof name === 'string' && name.trim().length > 0 && name.length <= 100 && typeof currency === 'string'
      && /^[a-z]{3}$/.test(currency) && typeof active === 'boolean', 400, 'Invalid package details.');
    // Stripe-supported minor-unit currencies. Restrict rather than silently misprice zero-decimal currencies.
    ensureCredit(['eur', 'usd', 'gbp', 'czk', 'pln'].includes(currency), 400, 'Supported package currencies: EUR, USD, GBP, CZK, PLN.');
    const credits = integer(req.body.credits, 1), amount = integer(req.body.amount, 50, 100000000), version = integer(req.body.version, 0);
    await transaction(pool, async db => {
      const changed = version === 0 ? await db.query(`INSERT INTO studio_packages(id,name,credits,amount,currency,active) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`, [id, name.trim(), credits, amount, currency, active])
        : await db.query('UPDATE studio_packages SET name=$2,credits=$3,amount=$4,currency=$5,active=$6,version=version+1 WHERE id=$1 AND version=$7 RETURNING id', [id, name.trim(), credits, amount, currency, active, version]);
      ensureCredit(changed.rowCount === 1, 409, 'Package changed in another session. Refresh before saving.');
      await audit(db, user.id, 'package.updated', id, { name: name.trim(), credits, amount, currency, active, previousVersion: version });
    }); res.json({ ok: true });
  }));
  router.post('/admin/refunds', asyncRoute(async (req, res) => res.json(await payments.requestRefund(requireStudioAdmin(req).id, req.body?.orderId, req.body?.amount, req.body?.reason, requestKey(req.get('idempotency-key'))))));
  app.use('/api/credits', router);
  const heartbeatTimers = new Map<string, ReturnType<typeof setInterval>>();
  const keepAlive = (id: string, lost?: () => void) => {
    const timer = setInterval(() => { service.heartbeat(id).then(alive => { if (!alive) { stop(id); lost?.(); } }).catch(() => { /* Lease fencing prevents output after a database outage. */ }); }, 20000); timer.unref(); heartbeatTimers.set(id, timer);
  };
  const stop = (id: string) => { clearInterval(heartbeatTimers.get(id)); heartbeatTimers.delete(id); };
  const guard: RequestHandler = (req, res, next) => { (async () => {
    const feature = classifyStudioOperation(req); if (!feature) { next(); return; }
    const user = requireStudioUser(req), bytes = Buffer.isBuffer(req.body) ? req.body : req.studioRawBody;
    ensureCredit(bytes, 400, 'Original operation bytes are required.');
    const operation = await service.reserve(user.id, requestKey(req.get('idempotency-key')), req.get('x-studio-quote') || '', feature, createHash('sha256').update(bytes).digest('hex'));
    const sendSaved = (saved: SavedResponse) => { res.status(saved.status).type(saved.type); if (saved.disposition) res.set('Content-Disposition', saved.disposition); res.send(saved.body); };
    if (operation.state === 'captured' || operation.response) {
      ensureCredit(operation.response, 410, 'This completed result has expired. It will not be charged again.');
      sendSaved({ body: operation.response, type: operation.response_type!, status: operation.response_status!, disposition: operation.response_disposition || '' }); return;
    }
    // A replay while executing must never launch another worker, even in the same process.
    const claimed = await pool.query("UPDATE studio_operations SET response_status=-1 WHERE id=$1 AND response_status IS NULL AND worker=$2 AND state='reserved' AND lease_until>now() RETURNING id", [operation.id, service.worker]);
    ensureCredit(claimed.rowCount === 1, 409, 'This operation is already running.');
    req.studioOperation = operation.id; keepAlive(operation.id);
    const send = res.send.bind(res); let sent = false;
    res.send = ((body: unknown) => {
      if (sent) return res; sent = true;
      const saved: SavedResponse = { body: Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)),
        status: res.statusCode, type: String(res.get('Content-Type') || 'application/octet-stream'), disposition: String(res.get('Content-Disposition') || '') };
      (async () => {
        if (res.statusCode >= 400) { await service.release(operation.id, `Operation failed (${res.statusCode})`); stop(operation.id); }
        else if (feature === 'photo.render' && res.statusCode === 202) {
          const job = JSON.parse(saved.body.toString()); await service.defer(operation.id, job.id, saved);
        } else { await service.capture(operation.id, saved); stop(operation.id); }
        res.send = send; res.set('X-Studio-Operation', operation.id); res.set('X-Studio-Cost', String(operation.cost)); send(saved.body);
      })().catch(async error => { stop(operation.id); await service.release(operation.id, 'Settlement failed').catch(() => {}); res.send = send; next(error); });
      return res;
    }) as typeof res.send;
    next();
  })().catch(next); };
  const requireOwner = async (req: Request, resource: string, completed = false) => {
    const op = await service.resource(requireStudioUser(req).id, resource);
    ensureCredit(op.state !== 'released', 409, 'This render ended without charge.');
    if (completed) ensureCredit(op.state === 'captured', 409, 'This render has not completed billing settlement.');
    return op;
  };
  let maintenanceBusy = false;
  const maintenance = setInterval(() => { if (maintenanceBusy) return; maintenanceBusy = true; (async () => { await service.reap(); await payments.recover(); })().catch(() => console.error('Studio Credits maintenance needs a retry.')).finally(() => { maintenanceBusy = false; }); }, 30000); maintenance.unref();
  await service.reap();
  return { service, payments, guard, requireOwner, complete: async (id: string) => { await service.capture(id); stop(id); },
    fail: async (id: string, reason: string) => { await service.release(id, reason); stop(id); },
    close: async () => { clearInterval(maintenance); for (const id of heartbeatTimers.keys()) stop(id); await pool.end(); } };
}
declare global { namespace Express { interface Request { studioRawBody?: Buffer; } } }
export const creditErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) { next(error); return; }
  if (error instanceof CreditError) { res.status(error.status).json({ error: error.message }); return; }
  next(error);
};
