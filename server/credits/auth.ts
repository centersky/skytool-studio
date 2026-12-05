import { createHash, randomBytes, randomUUID } from 'node:crypto';
import express from 'express';
import type { Request, RequestHandler, Response } from 'express';
import type pg from 'pg';
import * as oidc from 'openid-client';
import { rateLimit } from 'express-rate-limit';
import { audit, CreditError, ensureCredit, transaction } from './database.ts';

export type StudioUser = { id: string; name: string; admin: boolean };
declare global { namespace Express { interface Request { studioUser?: StudioUser; studioOperation?: string; } } }
export const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
export type AuthConfig = { origin: string; issuer: string; clientId: string; clientSecret: string; adminSubjects: string[] };
export function readAuthConfig(): AuthConfig {
  const required = (key: string) => { const value = process.env[key]?.trim(); ensureCredit(value, 503, `Studio Credits requires ${key}.`); return value; };
  const origin = new URL(required('STUDIO_PUBLIC_URL'));
  ensureCredit(origin.pathname === '/' && !origin.search && !origin.hash && !origin.username && !origin.password, 503, 'STUDIO_PUBLIC_URL must be an origin.');
  ensureCredit(origin.protocol === 'https:' || process.env.NODE_ENV !== 'production' && origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname), 503, 'Studio Credits requires HTTPS.');
  const issuerValue = required('OIDC_ISSUER'), issuer = new URL(issuerValue);
  ensureCredit(issuer.protocol === 'https:' && !issuer.username && !issuer.password, 503, 'OIDC_ISSUER must use HTTPS.');
  let subjects: unknown;
  try { subjects = JSON.parse(process.env.STUDIO_ADMIN_SUBJECTS || '[]'); } catch { throw new Error('STUDIO_ADMIN_SUBJECTS must be a JSON array of OIDC subjects.'); }
  ensureCredit(Array.isArray(subjects) && subjects.every(x => typeof x === 'string' && x.length > 0 && x.length <= 512), 503, 'Invalid admin subject allowlist.');
  return { origin: origin.origin, issuer: issuerValue, clientId: required('OIDC_CLIENT_ID'), clientSecret: required('OIDC_CLIENT_SECRET'), adminSubjects: subjects };
}
export function requireStudioUser(req: Request) { ensureCredit(req.studioUser, 401, 'Sign in to Studio Credits to continue.'); return req.studioUser; }
export function requireStudioAdmin(req: Request) { const user = requireStudioUser(req); ensureCredit(user.admin, 403, 'Administrator permission required.'); return user; }
export const originGuard = (origin: string): RequestHandler => (req, _res, next) => {
  try {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) ensureCredit(req.get('origin') === origin, 403, 'This request must originate from your studio.');
    next();
  } catch (error) { next(error); }
};
export const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res)).catch(next); };

export function studioAuth(pool: pg.Pool, config: AuthConfig) {
  const secure = config.origin.startsWith('https:'), cookieName = secure ? '__Host-studio_session' : 'studio_session', loginCookie = secure ? '__Host-studio_login' : 'studio_login';
  const options = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' };
  const cookie = (req: Request, name: string) => req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`))?.slice(name.length + 1) || '';
  let discovery: Promise<oidc.Configuration> | undefined;
  const configuration = () => discovery ||= oidc.discovery(new URL(config.issuer), config.clientId, config.clientSecret).then(value => {
    oidc.enableNonRepudiationChecks(value); return value;
  }).catch(error => { discovery = undefined; throw error; });
  // Session middleware must explicitly continue even when there is no valid cookie.
  const authenticate: RequestHandler = (req, res, next) => { Promise.resolve((async () => {
    const raw = cookie(req, cookieName);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(raw)) return;
    const { rows } = await pool.query(`SELECT u.id,u.name,u.subject,u.issuer FROM studio_sessions s JOIN studio_users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>now() AND NOT u.disabled`, [tokenHash(raw)]);
    if (rows[0]) req.studioUser = { id: rows[0].id, name: rows[0].name, admin: rows[0].issuer === config.issuer && config.adminSubjects.includes(rows[0].subject) };
  })()).then(() => next(), next); };
  const router = express.Router();
  router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
  router.get('/login', asyncRoute(async (req, res) => {
    const config = await configuration(), state = oidc.randomState(), verifier = oidc.randomPKCECodeVerifier(), nonce = token(), browser = token();
    await pool.query('INSERT INTO studio_logins(state_hash,browser_hash,verifier,nonce,expires_at) VALUES($1,$2,$3,$4,now()+interval \'10 minutes\')', [tokenHash(state), tokenHash(browser), verifier, nonce]);
    res.cookie(loginCookie, browser, { ...options, maxAge: 600000 });
    const url = oidc.buildAuthorizationUrl(config, { redirect_uri: `${configOrigin()}/api/auth/callback`, scope: 'openid profile', state, nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256' });
    res.redirect(url.href);
  }));
  const configOrigin = () => config.origin;
  router.get('/callback', asyncRoute(async (req, res) => {
    const state = String(req.query.state || ''), browser = cookie(req, loginCookie);
    ensureCredit(state.length >= 20 && state.length < 256 && /^[a-zA-Z0-9_-]{43}$/.test(browser), 400, 'Invalid login handshake.');
    const { rows } = await pool.query('DELETE FROM studio_logins WHERE state_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING *', [tokenHash(state), tokenHash(browser)]);
    ensureCredit(rows[0], 400, 'Login expired or already used.');
    let tokens: Awaited<ReturnType<typeof oidc.authorizationCodeGrant>>;
    try {
      tokens = await oidc.authorizationCodeGrant(await configuration(), new URL(req.originalUrl, config.origin), {
        pkceCodeVerifier: rows[0].verifier, expectedState: state, expectedNonce: rows[0].nonce, idTokenExpected: true,
      });
    } catch { throw new CreditError(401, 'The identity provider response could not be verified. Start a new sign-in.'); }
    const claims = tokens.claims(); ensureCredit(claims?.sub && claims.iss === config.issuer, 401, 'Identity validation failed.');
    const newToken = token();
    await transaction(pool, async db => {
      const user = (await db.query(`INSERT INTO studio_users(id,issuer,subject,name) VALUES($1,$2,$3,$4)
        ON CONFLICT(issuer,subject) DO UPDATE SET name=excluded.name RETURNING id,disabled`, [randomUUID(), config.issuer, claims.sub, String(claims.name || 'Studio user').slice(0, 150)])).rows[0];
      ensureCredit(!user.disabled, 403, 'This account is disabled.');
      await db.query('INSERT INTO studio_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING', [user.id]);
      const previous = cookie(req, cookieName); if (previous) await db.query('DELETE FROM studio_sessions WHERE token_hash=$1', [tokenHash(previous)]);
      await db.query('INSERT INTO studio_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'8 hours\')', [tokenHash(newToken), user.id]);
      await audit(db, user.id, 'auth.login', user.id);
    });
    res.clearCookie(loginCookie, options); res.cookie(cookieName, newToken, { ...options, maxAge: 8 * 3600000 }); res.redirect('/');
  }));
  router.post('/logout', asyncRoute(async (req, res) => {
    const user = requireStudioUser(req);
    await transaction(pool, async db => { await db.query('DELETE FROM studio_sessions WHERE token_hash=$1', [tokenHash(cookie(req, cookieName))]); await audit(db, user.id, 'auth.logout', user.id); });
    res.clearCookie(cookieName, options); res.json({ ok: true });
  }));
  return { authenticate, router };
}
