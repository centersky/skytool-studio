# Quickstart
Deployment: docs/STUDIO-CREDITS.md. Default disabled preserves local editor. Enabled requires database, HTTPS origin, OIDC provider/client/secret, Stripe API/webhook credentials. Publish packages/set prices in admin UI. No real purchases in development.
Run lint, unit/API suites, npm run test:credits with dedicated CREDITS_TEST_DATABASE_URL. Cover concurrency, replay, crash/release, payment/refund reordering, forged signatures, ownership, roles, pricing. Live Stripe/OIDC validation is separate from local tests.
