# Bug Verification: Exact offline texture pixels

- **Slug**: offline-photo-pixel-encoding (assessment/fix context)
- **Tested**: 2026-10-29
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The actual RAV4 rear snapshot that previously failed independent PNG pixel validation now transfers and completes a physical Cycles render. The independent audit was retained unchanged.

## Checks Performed

| Check | Command / action | Result | Notes |
| --- | --- | --- | --- |
| Regression of observed failure | npm run verify:offline-photo -- actual RAV4 YFT/YTD --rear | pass | All 32 decoded texture pixel hashes matched. Final 3840 × 2160 PNG completed with independently audited actual geometry, UVs and material bindings. |
| Straight RGBA preservation | src/utils/pngEncoding.test.ts via npm test | pass | Independent Node zlib decoding preserves fractional alpha and nonzero RGB under alpha 0; raw-byte/data-URL output identical. |
| Snapshot copy/DOM guard | src/three/offlinePhotoSnapshot.test.ts via npm test | pass | RGBA8 DataTexture encoded and hashed byte-for-byte in Node without browser canvas; source data/material preserved. |
| Typecheck and broader regression | npm run lint; npm test | pass | 182 tests passed, no failures. |
| Production build/API | npm run test:api | pass | Build and 14 isolated API tests passed. |
| Original asset integrity | Actual vehicle verification hashes | pass | Native input files, source mesh/UV buffers and source textures not modified. |

## Evidence

Failure before correction: job `f4b5d240-06f7-4f2d-a80f-da5709631b7b` refused `images/texture_2.png` without substituting a screenshot.

Success after correction: job `072f79c8-b927-4e09-889a-a8570a3eee3d`, Blender 4.5.15 LTS / Cycles / OptiX, 138 vehicle meshes and 446608 triangles, 32 texture audits, no geometry substitution or added vehicle components. Render took 302.69 seconds at 256 samples. `.local/photo-visibility-cycles-exact/rav4pz/validation.json` records the independent audits and final image hash.

## Residual Risks / Recommendation

Browser image sources still require a synchronous read of their current decoded pixels; PNG encoding is now deterministic from that exact snapshot. DataTextures preserve original straight RGBA directly. Existing size budgets remain in force and missing source maps remain explicitly reported. Close this bug; do not weaken the independent pixel check.
