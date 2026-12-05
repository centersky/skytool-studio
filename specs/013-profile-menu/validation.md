# Validation — profile and account projects

2026-10-31. Scope expanded with the user's explicit selection of account project storage.
Six requirements and three journeys map to eight tasks; no outstanding spec/plan/code
conflict in final review. All five constitutional principles retained. No external hooks
registered, agents spawned, deployments or real messages/payments performed.

- TypeScript lint passed.
- 184 unit tests passed, including archive binary/typed-UV round-trip and malformed/version/
  prototype/path rejection tests.
- Production build and 15 API tests passed. Existing large editor bundle warning remains.
- 26 real PostgreSQL tests passed, including authenticated project create/read/list/update/
  delete, cross-owner isolation, Origin enforcement, stale versions, exact stored bytes and
  idempotent save retries. Existing OIDC/Stripe use test fixtures; no live providers contacted.
- Profile browser journey passed with fixture account name/balance, credit-event refresh,
  history tab, outside/Escape close/focus, actual dock/reset controls, failed/successful logout,
  anonymous/retry states and a 375px popover. Saved Cube color restored after intervening edit.
- Same browser journey passed with actual `Desktop/rav4pz.yft` and `Desktop/rav4pz.ytd`.
  Before/after SHA256 of every source archive and all geometry position/normal/UV/index
  buffers matched; parts, material edits, YTD entries/artwork and texture transform matched.
  Actual restored RAV4 screenshot inspected in `.local/profile/restored-scene.png`.
- Account/project browser responses are isolated fixtures. Real persistence/authorization
  is independently verified against PostgreSQL, not asserted from those browser responses.

The native browser test originally omitted the optional inspection quote response, which
caused a fixture-only modal failure. It now supplies a valid quote and explicitly cancels
optional paid inspection; it does not claim to test a paid native operation.

## Operational limits

Local running deployment has accounts disabled. Live sign-in and project persistence require
the existing OIDC/PostgreSQL setup and `npm run credits:migrate`; no synthetic login added.
128 MiB saved / 256 MiB expanded archives; 50 projects / 1 GiB per account. Unsupported values,
unfinished UV drafts and active operations fail before save/restore. Closing during decoding
or editing the scene prevents a late replacement. No orbit-camera or transient tool state
persistence. Project snapshot is not a native FiveM export; existing independent export
validation remains in force. No FiveM runtime, GUI native writer, offline Cycles or live
payment tests were performed in this feature.
