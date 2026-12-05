# Studio Credits validation — 2026-10-30

## Implemented
PostgreSQL wallets/ledger/audit, atomic quotes and reserve/capture/release, durable result replay,
worker leases and abandoned-hold recovery, OIDC signed login/PKCE/nonce/state and hashed sessions,
owner/role authorization, origin checks, Stripe Checkout snapshots/webhooks/refunds/reconciliation,
admin price/package/refund controls, compact wallet/history/confirmation UI and all nine supported
server feature integrations. Browser-only edits/exports remain free. No asset parser/UV/native
shader changes; removed Reflective Livery Editor remains removed.

## Verification evidence

- `npm run lint`: passed.
- `npm test`: 182 existing unit regressions passed.
- `npm run test:api`: build and 14 existing production API checks passed, billing explicitly disabled.
- `npm run test:credits`: 25 checks passed against **actual PostgreSQL 17.6**, downloaded from the
  official EDB binary distribution into ignored `.local/credits-postgres`. Dedicated test database
  on loopback port 55432; no production database used.
- Financial coverage: simultaneous spend; repeated capture/release; input/owner/key binding;
  quote expiry and price snapshots; reaper after lease expiry; append-only history; concurrent
  duplicate payment snapshots; unpaid/mismatched payments; partial/full/refund-before-fulfillment;
  spent-credit debt and pending holds; succeeded-only refunds; Checkout idempotency/snapshots;
  durable admin refund requests and excess-pending rejection.
- Auth/API coverage: actual enabled `server.ts` rejects anonymous work, debits successful
  deterministic livery generation and releases failures across native/UV/emergency/photo paths;
  real session lookup, invalid/expired/disabled sessions, role/header forgery rejection, CSRF
  origin rejection, version conflicts, owner-only result replay/download and render settlement.
- OIDC protocol fixture: cryptographically signed RSA ID token, metadata discovery, JWKS lookup,
  PKCE verifier/challenge, browser cookie binding, single-use state and nonce checked through
  actual `openid-client` code. Forged signature/nonce and token admin role claims rejected.
- Stripe: real SDK signature verification; forged signature rejected. External API responses
  are test fixtures; no card/real Checkout or monetary refund was made.
- `npm run verify:credits:browser`: passed using isolated production build and documented API
  fixtures. Cost appears before sending exact input; cancel sends no operation; accepted request
  has quote+key+matching SHA-256; admin price/package/refund flow, history pagination, checkout
  return without wallet funding, narrower modal all passed; no browser errors.
  Screenshots/report: `.local/credits-ui/`.
- `npm run verify:studio-shell`: passed real cube GLB export, exact glTF UV import/export,
  invalid-input preservation, optional panels and existing branding. `.local/studio-shell/`.
- `npm run verify:layout`: passed drag/keyboard/reflow/persistence/reset, desktop/stacked layouts
  at 1600/900/600 and renderer sizing. First attempt was interrupted by Vite's first dependency
  optimization reload; rerun after warm-up passed. `.local/credits-layout/report.json`.
- `npm run credits:migrate`: passed repeat migration on the dedicated test database.
- `npm audit --omit=dev`: zero vulnerabilities; patched transitive body-parser through npm's
  supported audit fix. npm and Bun dependency locks synchronized.

## Spec analysis and convergence
Nine FR requirements, four buildable SC criteria, three user stories and fourteen tasks checked.
All requirements map to tasks; no unresolved intent/constitution conflicts. Source review confirms
server enforcement for every supported operation, including conversational edits; generate-alternative
commands route directly to the separately quoted generation operation to avoid double charging.
Convergence found no remaining implementation tasks. Original vehicle/native/UV invariants retained.

## Deployment boundaries
`localhost:3000` runs this Documents checkout with credits disabled. The UI explains disabled mode;
there is no fake funded account or browser-only payment confirmation. Configure your PostgreSQL,
OIDC provider, HTTPS origin, admin subject allowlist and Stripe keys/webhook before enabling it.

Live OIDC provider configuration, Stripe test-mode/end-to-end webhooks, live purchases, real financial
refunds, load testing, backup restoration and deployed reverse-proxy/TLS settings have **not** been
verified against a hosted account. Follow `docs/STUDIO-CREDITS.md` before accepting real payments.
Active render jobs use process-local workers; deployment needs one render instance or sticky routing
and a shared persistent artifact volume. Successful render artifacts are reopened only after their
independent validation hash matches; actual Cycles/native geometry compatibility is covered by the
existing photo bridge workflow, not newly claimed from synthetic payment fixtures.
