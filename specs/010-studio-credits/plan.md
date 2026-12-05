# Implementation Plan: Studio Credits
**Date**: 2026-10-30 | **Spec**: [spec.md](spec.md)
## Summary
Optional fail-closed billing subsystem for Express; PostgreSQL locks and durable idempotency, Stripe SDK and OIDC sessions. Asset state untouched.
## Technical Context
TypeScript / Node 22.12+, React 19, Express 4; pg, stripe, openid-client, express-rate-limit. PostgreSQL 16+ when enabled. Bounded integer credits/minor money units. Separate migration command; startup validates configuration/schema. No hosted credentials available.
## Constitution Check
All five principles pass before/after design: authored assets and UV unchanged, existing compact styling, separate billing modules, database/API tests, explicit deployment limits. Browser-only exports remain free. No agents or publishing.
## Project Structure
- server/credits/: schema.sql, database.ts, auth.ts, service.ts, payments.ts, index.ts.
- src/utils/studioCredits.ts: supported features, transport.
- src/components/StudioCredits.tsx: wallet/history/admin dialog and quote confirmation.
- Existing clients use studioFetch; Express guards classify bounded ZIP manifests, never client feature headers.
- server/offlinePhoto.ts: ownership, deferred capture after independent validation, release on failure/cancel.
- scripts/credits-db.ts; tests/credits.test.ts; tests/credits-http.test.ts; docs/STUDIO-CREDITS.md; .env.example.
## Phases
Persistence/auth -> quote/reserve/settle -> Stripe/admin -> operation/UI integration -> tests/documentation/convergence.
## Operational semantics
Five-minute quotes bind user, operation, cost and SHA-256 of exact input bytes. Wallet and quote locks reserve atomically. Successful bytes are saved with capture; replay never reruns work. Failed keys remain terminal. Ninety-second leases and worker heartbeats fence late completion; reaper releases abandoned reservations. Render 202 stays reserved until audited PNG completion. Ownership applies to all render resources. Refunds reconcile successful cumulative processor refunds, round revoked credits upward and expose debt. External calls stay outside wallet transactions. Sessions are hashed opaque cookies; OIDC PKCE/state/nonce validated; admin identity is server-configured issuer/subject; mutation Origin checked.
