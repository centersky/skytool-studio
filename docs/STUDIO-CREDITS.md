# Studio Credits

Studio Credits adds PostgreSQL wallets, hosted Stripe Checkout, signed payment webhooks,
quoted feature prices, atomic reservations, transaction history and an admin dialog in the
existing Skytool toolbar. It is disabled by default: existing local editing continues free.
Enabled mode never falls back to a browser balance or an unprotected paid endpoint.

## Deployment

1. Provision PostgreSQL 16+ with durable storage, automated backups and verified TLS for
   remote connections. Use a dedicated database/schema. Set `DATABASE_URL` for a migration
   role and run `npm run credits:migrate`. Migrations are transactional and advisory locked.
2. Use a separate least-privilege runtime role. Grant schema usage, table SELECT/INSERT,
   sequence USAGE/SELECT; UPDATE only on users, wallets, prices, packages, operations, orders,
   events and refund requests; DELETE only on sessions, login handshakes and unused quotes.
   It needs no DDL, table ownership, TRUNCATE or UPDATE/DELETE on ledger/audit. For example,
   after migrations (substitute your existing runtime role):

   ```sql
   GRANT USAGE ON SCHEMA public TO studio_runtime;
   GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA public TO studio_runtime;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO studio_runtime;
   GRANT UPDATE ON studio_users,studio_wallets,studio_prices,studio_packages,
     studio_operations,studio_orders,studio_events,studio_refund_requests TO studio_runtime;
   GRANT DELETE ON studio_sessions,studio_logins,studio_quotes TO studio_runtime;
   ```

   On a shared database, restrict these grants to the `studio_*` tables/sequences instead of
   `ALL`. Keep the migration role unavailable to the running web process.
3. Register an OIDC **confidential web client**, Authorization Code flow, client secret and
   PKCE S256. Register the exact callback `https://your-origin/api/auth/callback`. Set
   `STUDIO_PUBLIC_URL`, exact `OIDC_ISSUER` (including any provider-required trailing slash),
   `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`. Discovery/issuer, ID token signatures, audience,
   nonce, state and PKCE are validated through `openid-client`. Only the configured issuer
   is trusted. Do not expose the client secret to Vite.
4. Configure `STUDIO_ADMIN_SUBJECTS` as a JSON array of exact subject identifiers from that
   issuer, e.g. `["your-subject"]`. Email and browser role headers confer no privileges.
   Restart after allowlist changes. Setting `studio_users.disabled=true` revokes that account
   immediately, including existing sessions.
5. Set `STRIPE_SECRET_KEY` and the endpoint's `STRIPE_WEBHOOK_SECRET`. Initially use Stripe
   **test mode**. Register a snapshot webhook at
   `https://your-origin/api/credits/stripe/webhook` for:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`,
   `refund.created`, `refund.updated`, `refund.failed`, `charge.refund.updated`.
   Use the API version pinned by the installed Stripe SDK for the destination. Signature
   validation uses exact raw bytes before JSON parsing. This integration uses direct account
   payments, not Connect. Test/live key mode must match all received events.
6. Set `STUDIO_CREDITS_ENABLED=true`, build and start the server. Enabled startup rejects
   missing configuration/schema; request failures do not switch billing off. Production
   requires HTTPS. HTTP loopback is permitted only in non-production development.
   Set `STUDIO_TRUST_PROXY_HOPS` only for your actual controlled reverse proxy; never trust
   arbitrary forwarded client headers.
7. Sign in as an allowlisted admin. In **Studio Credits → Admin pricing**, assign integer
   feature costs and create/publish packages. Prices start at zero and packages are not seeded
   or sold automatically. Supported currencies: EUR, USD, GBP, CZK, PLN, with prices expressed
   in minor currency units. Validate your package amounts against Stripe's currency minimums
   in test Checkout before publishing. Updating a package never changes prior order snapshots.

The repository does not contain a configured hosted database, identity provider, Stripe account
or public webhook. No live purchase/refund was made during implementation. Complete a test-mode
OIDC login, Checkout, delayed payment, refund and webhook retry on the intended deployment before
switching to live keys. Keep HTTPS/TLS, database backups, disk capacity, process monitoring and
webhook delivery alerts enabled. Stripe's guide: [webhooks](https://docs.stripe.com/webhooks),
[fulfillment](https://docs.stripe.com/checkout/fulfillment), [refunds](https://docs.stripe.com/refunds).

## What can be priced

Server AI livery generation, reference analysis and edit command; Ready-to-Paint export;
native UV inspection/save; Emergency Lights inspection/export; Ultra Realistic 4K render.
Native action pricing is resolved from the actual bounded ZIP manifest. A client cannot
select a cheaper feature header. Free-priced operations still require an authenticated quote
when billing is enabled, with the same ownership and idempotency guarantees.

Local painting, previews and browser PNG/DDS/OBJ/GLB/template exports remain free. They have
no trustworthy server completion signal and cannot be turned into secure paywalls by client
balance checks. Local deterministic fallback remains available without Gemini; cancellation
of a credit confirmation does not start a paid request or modify the livery through that request.

## Accounting and recovery

- Quotes bind identity, feature, SHA-256 of the **exact** input bytes, cost and five-minute
  expiry. Price updates affect new quotes only. Every execution shows cost before consent.
- Reserving locks the wallet and quote. Available credits are balance minus reserved.
  Per-user idempotency keys and single-use quotes prevent repeated work/debits. Changed input
  with the same key is rejected. Capture stores successful response bytes and the debit in
  one transaction. Replaying a completed request returns those bytes without rerunning work.
- Success means the server created the result; browser download/network delivery cannot be
  proven. A failed HTTP operation releases its hold. A render's 202 response is **not** success:
  the independently validated Cycles PNG completion callback performs capture. Cancellation,
  renderer failure and timeout release. No endpoint accepts a client completion or balance claim.
- Workers renew a 90-second lease every 20 seconds; maintenance runs every 30 seconds.
  Expired reservations are released automatically and late workers cannot capture or serve
  an output. Following a crash, allow up to roughly two minutes for expiry/recovery. If the
  database is unavailable, settlement fails closed and recovery waits for connectivity.
- Saved synchronous results remain retrievable for 24 hours in **Transactions → Recent
  operations**. Idempotency/ledger records remain after result bytes expire. In enabled mode,
  render files are retained for 24 hours; completed render status/artifacts can be reopened
  after a process restart and are checked again against the independent PNG validation hash.
  The original disabled-mode two-render/one-hour retention remains unchanged.
- Rendering uses local files and process-local active jobs. Use a single render instance, or
  sticky job routing plus a shared durable `.local/photo-renders` volume. An interrupted render
  is released, never resumed or charged as completed. Keep the volume backed up if paid outputs
  must survive machine loss. Database restore and artifact restore must use coordinated snapshots.
- Checkout orders snapshot package price/credits before external calls and reuse a stable
  Stripe idempotency key. Redirects never grant credits. Verified processor retrieval plus
  locked order/wallet reconciliation grants once, including concurrent and reordered events.
- Only **succeeded** refunds revoke credits. Cumulative revoked credits are
  `ceil(packageCredits * successfulRefundAmount / orderAmount)`, calculated with integer
  arithmetic. Repeated/stale events cannot decrease revocation or repeat deductions. A refund
  of spent funds may create a visible negative balance; new reservations cannot spend it.
  Existing holds still settle correctly. Partial refunds do not delete historical transactions.
- Admin refund requests record amount, reason and stable key before contacting Stripe.
  Pending/uncertain requests remain reserved against additional admin refunds. Definitive
  processor validation failure is audited. Recovery retrieves existing refunds and does not
  blindly recreate an uncertain monetary request beyond Stripe's idempotency retention window.
  An unresolved old request requires operator review in Stripe; do not clear it or reissue it
  without matching processor records. Refunds issued in Stripe Dashboard also reconcile by webhook.
- Pending purchases/refunds are reconciled periodically. Monitor failed webhook deliveries;
  redeliver events after restoring service. Financial ledger/audit rows reject UPDATE, DELETE
  and TRUNCATE; retain them under your deployment's retention/privacy policy. Admin mutations,
  authentication transitions, reservations, captures, releases, purchases and refunds are audited.

## Verification

```powershell
$env:CREDITS_TEST_DATABASE_URL='postgresql://test-user@localhost:5432/dedicated_test_database'
npm run test:credits
npm run lint
npm test
npm run test:api
```

Use a dedicated test database: tests create fixture identities/orders and update fixture feature
prices. They use actual PostgreSQL locks/transactions, real Stripe signature verification and
stubbed external Stripe responses. They do not charge a card, contact the real identity provider,
or certify deployment operations. See [validation](../specs/010-studio-credits/validation.md).
