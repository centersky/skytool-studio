import type { StudioFeature } from './studioCreditFeatures';
export type CreditUser = { id: string; name: string; admin: boolean };
export type CreditStatus = { enabled: boolean; user?: CreditUser | null };
export type CreditWallet = { balance: number; reserved: number; available: number };
export type CreditQuote = { id: string; cost: number; label: string; expires_at: string; wallet: CreditWallet };
export class StudioCreditError extends Error {}
let status: CreditStatus | undefined;
let confirmer: ((quote: CreditQuote, signal?: AbortSignal | null) => Promise<boolean>) | undefined;
const pending = new Map<string, { quote: CreditQuote; key: string }>();
export function setCreditConfirmer(handler: typeof confirmer) { confirmer = handler; }
export async function creditsApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...init.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new StudioCreditError(body.error || `Studio Credits returned ${response.status}.`);
  return body;
}
export async function creditStatus(refresh = false): Promise<CreditStatus> {
  if (!status || refresh) status = await creditsApi<CreditStatus>('/api/credits/status');
  return status;
}
/** Quotes/reservations are enforced again by the server; this only presents consent. */
export async function studioFetch(url: string, init: RequestInit, feature: StudioFeature | null, hashBytes?: Uint8Array): Promise<Response> {
  if (feature === null) return fetch(url, init);
  const current = await creditStatus();
  if (!current.enabled) return fetch(url, init);
  if (!current.user) throw new StudioCreditError('Sign in through Studio Credits before running this operation.');
  init.signal?.throwIfAborted();
  let bytes: Uint8Array<ArrayBuffer>;
  if (hashBytes instanceof Uint8Array) bytes = new Uint8Array(hashBytes);
  else if (typeof init.body === 'string') bytes = new TextEncoder().encode(init.body);
  else if (init.body instanceof Uint8Array) bytes = new Uint8Array(init.body);
  else throw new StudioCreditError('This operation does not provide verifiable request bytes.');
  const inputHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
  const pendingId = `${current.user.id}:${feature}:${inputHash}`;
  let accepted = pending.get(pendingId);
  if (!accepted) {
    const quote = await creditsApi<CreditQuote>('/api/credits/quotes', { method: 'POST', body: JSON.stringify({ feature, inputHash }), signal: init.signal });
    if (!confirmer || !await confirmer(quote, init.signal)) throw new StudioCreditError('Operation cancelled before execution. No credits charged.');
    accepted = { quote, key: crypto.randomUUID() };
    pending.set(pendingId, accepted);
  }
  init.signal?.throwIfAborted();
  const headers = new Headers(init.headers); headers.set('X-Studio-Quote', accepted.quote.id); headers.set('Idempotency-Key', accepted.key);
  // Retry a lost response with the same key, never a new reservation. The server returns saved results.
  let response: Response;
  try { response = await fetch(url, { ...init, headers }); }
  catch (error) { if (init.signal?.aborted) throw error; response = await fetch(url, { ...init, headers }); }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('studio-credits-changed'));
  const failure = !response.ok ? await response.clone().json().catch(() => ({})) : null;
  const running = response.status === 409 && /already running/.test(failure?.error || '');
  if (!running) pending.delete(pendingId);
  if ([401, 402, 403, 409, 410, 503].includes(response.status)) {
    throw new StudioCreditError(failure?.error || 'Studio Credits could not authorize this operation.');
  }
  return response;
}
