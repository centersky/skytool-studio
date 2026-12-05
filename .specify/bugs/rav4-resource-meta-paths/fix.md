# Bug Fix: RAV4 resource META paths

- **Slug**: rav4-resource-meta-paths (reused from assessment context)
- **Fixed**: 2026-10-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary and Changes

Changed only `C:/Users/gajak/Desktop/rav4pz/fxmanifest.lua`: files lists the existing
four root META files; all four data_file registrations use those same root paths.
Removed the registration of nonexistent vehiclelayouts.meta. Kept fx_version/game intact.

Original manifest and whole-resource SHA-256 snapshot are under ignored
`.local/rav4-resource-meta-paths/`. All asset/metadata bytes remain unchanged.

## Local Verification

Four manifest registrations resolve to actual files, all four META parse with DTD and
external resolution disabled, and modelName/txdName/handlingId=rav4pz and siren ID=105
resolve consistently. Current native YFT and YTD match the export report's output hashes.
Only fxmanifest.lua differs from the before snapshot.

No app source/dependencies changed. App lint/unit/API suites do not validate Lua resource
paths and were not rerun. Focused path/XML/reference/hash checks exercise this repair.

## Deviations and Follow-up

No scope deviation: the user-supplied external resource is the explicit target recorded
in assessment.md. Live-server deployment/restart and in-game reproduction were not performed.
Copy the corrected manifest to the server, refresh/ensure rav4pz and spawn rav4pz.
