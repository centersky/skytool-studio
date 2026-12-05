# Feature Specification: Studio Credits

**Created**: 2026-10-30
**Status**: Specified
**Input**: Production Studio Credits wallets, packages, Stripe payments, history, admin pricing, atomic reservations, authorization, audit and refunds.

## User Scenarios & Testing

### User Story 1 - Pay only for completed work (Priority: P1)
Users sign in, see their available and reserved credits, review the exact cost of an operation and explicitly accept it before execution.
**Independent Test**: Fund a test wallet; race requests, fail an operation, complete another and compare history with balances.
**Acceptance Scenarios**:
1. Given sufficient credits, when the user accepts a quoted cost, credits are reserved and captured exactly once after server-verified success.
2. Given failure, cancellation or an abandoned server worker, the reservation is released automatically and no result is delivered after release.
3. Given insufficient credits or a stale quote, execution is rejected before work starts.

### User Story 2 - Purchase and refund credits (Priority: P1)
Users purchase published packages using hosted checkout and see confirmed payments and refunds in history.
**Independent Test**: Deliver signed duplicate, delayed and reordered test events; balances change only once.
**Acceptance Scenarios**:
1. A checkout redirect never grants credits; verified successful payment does.
2. Partial/full refunds remove proportional credits exactly once, including refunds arriving before payment fulfillment.
3. Spent credits may become debt after refund; debt blocks new spending without hiding history.

### User Story 3 - Administer transparent pricing (Priority: P2)
Authorized admins edit feature prices and credit packages, review audit history and request payment refunds.
**Independent Test**: A normal user is denied all administration routes; admin changes are audited and do not alter existing quotes or purchases.
**Acceptance Scenarios**:
1. Admins can assign integer credit costs to supported server operations and exports; all start free until deliberately priced.
2. Package credits, currency and money amounts are immutable snapshots per purchase.
3. Refund requests require an amount and reason and remain pending until processor confirmation.

### Edge Cases
Concurrent spending; request-key reuse with different content; price changes; unsigned events; database outage; delayed payments; expired quotes; duplicate events with different IDs; crash during capture; orphaned rendering; payment refunds during reservations; revoked admins; unauthorized render download/cancel; multi-instance rendering ownership.

## Requirements
### Functional Requirements
- **FR-001**: Authenticate users with validated external identity and server sessions; authorize every wallet, job and admin action by owner/role.
- **FR-002**: Persist wallets, immutable history, quotes, reservations, packages, orders, events and audits durably; validate balances atomically on the server.
- **FR-003**: Show exact cost before execution; bind quotes to user, operation and input; prevent overspending and replay; charge successful work only.
- **FR-004**: Release failed/cancelled/abandoned reservations automatically and prevent late success after release.
- **FR-005**: Sell configurable packages through Stripe Checkout; fulfill exclusively from verified server-side processor state, idempotently.
- **FR-006**: Handle partial/full and reordered refunds; provide admin refund controls and debt accounting.
- **FR-007**: Provide wallet, paginated transaction history, package selection and role-restricted pricing/audit administration in the existing compact editor.
- **FR-008**: Preserve existing asset, export and offline fallback behavior when billing is explicitly disabled. Enabled billing fails closed on configuration or infrastructure errors.
- **FR-009**: Protect cookies, login handshakes, mutation routes and webhook payloads; keep credentials out of client/build/logs; audit privileged/financial state transitions.

### Key Entities
Identity/session; wallet; ledger entry; price; quote; operation/reservation; package; order; payment event; refund request; audit entry.

## Success Criteria
- **SC-001**: Concurrent requests cannot spend the same available credit; replay cannot repeat a debit or grant.
- **SC-002**: Every accepted operation has a quoted cost and exactly one terminal outcome: captured successful work or released unsuccessful work.
- **SC-003**: Invalid identity, webhook signature, ownership or admin permission grants no credits and performs no privileged action.
- **SC-004**: Existing lint, regression and API checks pass; financial concurrency and refund lifecycle have focused database integration checks.

## Assumptions
No authentication/database exists in this checkout. Add OIDC Authorization Code + PKCE with PostgreSQL-backed sessions; admins use explicit issuer-subject allowlist. Deployment supplies database, HTTPS URL, identity provider and Stripe credentials. Packages start unpublished; no real charge is initiated during development. Supported monetized operations are server AI generation/reference/edit, native vehicle export, UV inspect/apply, emergency inspect/export and offline render. Local browser painting, previews, PNG/DDS/OBJ/GLB/template exports remain free: client success cannot securely establish billable completion. Prices default to zero. Refunds round cumulative revoked credits upward; negative balances are visible debt. Browser downloads completing over a user's network cannot be proven; successful server artifact creation is the charge point.
