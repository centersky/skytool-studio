# Tasks: Studio Credits
## Phase 1: Setup
- [x] T001 Add pinned integration dependencies, configuration and migration CLI in package.json, .env.example and scripts/credits-db.ts; synchronize bun.lock.
## Phase 2: Foundation
- [x] T002 Add PostgreSQL schema, transactions and append-only audit/ledger in server/credits/database.ts and schema.sql (FR-002, FR-009).
- [x] T003 Add OIDC PKCE login, hashed sessions, CSRF and server roles in server/credits/auth.ts (FR-001, FR-009).
## Phase 3: US1 - Successful operations only
- [x] T004 [US1] Add focused concurrency/lifecycle database tests in tests/credits.test.ts (SC-001, SC-002).
- [x] T005 [US1] Implement quotes, atomic reservations, cached idempotent results, leases and reaper in server/credits/service.ts (FR-003, FR-004).
- [x] T006 [US1] Guard supported server routes and defer validated render capture; check job ownership in server.ts and server/offlinePhoto.ts (FR-001, FR-003, FR-004, FR-008).
- [x] T007 [US1] Show wallet and exact cost confirmation through src/components/StudioCredits.tsx and src/utils/studioCredits.ts; integrate existing clients without changing assets (FR-007, FR-008).
## Phase 4: US2 - Payments and refunds
- [x] T008 [US2] Test signed/duplicate/reordered payments/refunds in tests/credits.test.ts and tests/credits-http.test.ts (SC-001, SC-003).
- [x] T009 [US2] Add Checkout orders, signed webhooks, reconciliation and refund debt in server/credits/payments.ts and index.ts (FR-005, FR-006).
- [x] T010 [US2] Add packages and paginated transaction/order history in src/components/StudioCredits.tsx (FR-007).
## Phase 5: US3 - Administration
- [x] T011 [US3] Add authorized versioned prices/packages, audit retrieval and refund requests in server/credits/index.ts; test authorization (FR-006, FR-009).
- [x] T012 [US3] Add compact pricing/package/refund/audit administration in src/components/StudioCredits.tsx (FR-007).
## Phase 6: Verification and documentation
- [x] T013 Run lint, unit/API and actual PostgreSQL credit tests; record evidence in specs/010-studio-credits/validation.md (SC-004).
- [x] T014 Document deployment, disabled defaults, backup/recovery, limitations and remaining live provider checks in docs/STUDIO-CREDITS.md and docs/PROJECT.md; run converge.
## Dependencies and implementation strategy
T001 -> T002 -> T003 -> US1 -> US2 -> US3 -> verification. Tests precede related logic. Implement incrementally in this session; no extra agent processes. Independent documentation and source inspections may run in parallel. Each story has its independent acceptance tests in spec.md.
