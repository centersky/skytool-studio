# Skytool account dropdown
Created 2026-10-31. Scope: existing editor account integration.
## User scenarios
US1 (P1): open Profile and see server identity, actual billing mode and available/reserved credits; loading/failure must never show a made-up balance. Poll while open and refresh on credit events/focus.
US2 (P1): navigate transaction history and sign out using existing wallet/auth endpoints; successful sign-out clears displayed identity without discarding scene. Failed logout stays recoverable.
US3 (P1): save, list, reopen, rename through save, copy and delete account-owned projects. Preserve original archives, exact geometry/UV buffers, texture artwork, material/layer/light/photo settings and history. Settings operate existing layout controls.
## Requirements
FR1 clickable accessible dark dropdown, outside/Escape close and focus return.
FR2 fresh authoritative account/wallet data, loading, error, retry and stale-request cancellation.
FR3 actual history tab and POST logout; anonymous/configuration-disabled states offer appropriate actions.
FR4 actual project CRUD backed by PostgreSQL and existing authentication; owner isolation, CSRF, quota and optimistic-version checks. No placeholder actions.
FR5 original bytes, typed geometry, UV and artwork round-trip losslessly; block unsaved UV drafts and active operations. Reject unsupported/corrupt snapshots before changing the scene.
FR6 real dock visibility/layout reset; account storage unavailable states explicit.
## Success criteria
Keyboard/pointer and narrow viewport usable; existing Cube and viewport survive actions; disabled/enabled/error/logout cases verified; required lint/unit/API checks pass.
## Assumptions
User explicitly selected account project storage. Implement it using existing PostgreSQL/OIDC accounts. Current plan means credit billing mode, because there is no subscription product. Existing deployment has accounts disabled until operator supplies real credentials. Camera orbit and transient editor selection tools are not persisted; original assets and edits are. Per-account 50 projects/1 GiB, saved archive 128 MiB, unpacked 256 MiB.
