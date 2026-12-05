# Account menu and saved projects

Profile opens the server identity, actual billing mode and available/reserved wallet balance.
The dropdown refreshes while open (15 seconds), on focus/visibility and credit events. Errors
clear stale identity/balance; retry, Escape, outside click and focus return are supported.
Transaction History uses the existing wallet; Sign Out uses the original CSRF-protected API.
Settings controls the current dock and existing persisted panel sizes.

My Projects supports named account saves, versioned updates, copies, reopen and deletion.
Opening asks before replacing the current scene; deleting asks before removing the saved copy.
Changes made while decoding, a closed project panel, pending native UV drafts and busy native
operations prevent unsafe replacement. Source archives, decoded geometry and exact typed UV
buffers, original texture names/artwork, materials, layers/history, saved native UV operations,
shared colors, light controls and photo settings are retained. Camera orbit and transient
tools/dialog state are not persisted. Project ZIPs are internal snapshots, not FiveM exports;
all existing native export validation still applies.

## Setup

Account storage uses the same configured PostgreSQL/OIDC authentication as Studio Credits.
Run `npm run credits:migrate` against the intended database to install the additive
`studio_projects` table before enabling this feature. Existing sessions, wallet schema and
payments are retained. With `STUDIO_CREDITS_ENABLED=false`, account storage/sign-in are
explicitly unavailable; no local identity or fake subscription is invented.

Every project read/write is owner-scoped. Mutations use the existing Origin check. A save
locks its owner's row for the 50-project / 1 GiB quota, verifies its optimistic version, and
records an audit entry. An identical retry returns its saved version; changed stale writes
return 409. Deletion requires a matching version. Limits: 128 MiB saved archive, 256 MiB
expanded; snapshots exceeding them fail clearly. Database backups must include project bytea
data; there is no third-party object storage, public sharing or automatic retention policy.

## Verification

`node --import tsx scripts/verify-profile.ts` checks browser account/project flows using
isolated responses. Optional YFT/YTD paths exercise actual vehicle round-trip fingerprints.
`npm run test:credits` runs real PostgreSQL ownership, CSRF, stale-save and deletion tests;
external OIDC/Stripe remain fixtures. `npm test` includes lossless archive/type and rejection
tests. These checks are not FiveM runtime or live provider certification.
