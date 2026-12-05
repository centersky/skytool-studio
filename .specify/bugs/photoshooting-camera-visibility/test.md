# Bug Verification: Clear photo cameras

- **Slug**: photoshooting-camera-visibility (assessment/fix context)
- **Tested**: 2026-10-29
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

Rear cameras no longer intersect foreground room furniture. Actual RAV4 rays and saved photographs passed both environments and every preset; an independently validated rear-quarter 4K Cycles image completed and was visually inspected. Vehicle assets and editor state remain intact.

## Checks Performed

| Check | Command / action | Result | Notes |
| --- | --- | --- | --- |
| Reproduction | Pre-fix rear ray hit tool_pegboard; fixed geometry and actual-vehicle browser ray audit | pass | No foreground room blocker in the final implementation. |
| Camera/frustum/room regressions | npm test | pass | 182 tests overall. Includes 54 preset/aspect/environment combinations, 144 free-orbit/elevation cases, whole envelope rays, threshold, transformed/pre-hidden stage and thrown-draw restoration. |
| Actual vehicle camera audit | npm run verify:photo-angles -- actual RAV4 YFT/YTD | pass | Final entrance included: 16 preset/environment combinations plus rear landscape/square/portrait; saved PNG sizes, geometry/index/UV hashes, editor camera and source SHA256 restored; no page errors; idle settles. `.local/photo-angle-verification/report.json` |
| Existing photography regression | npm run verify:photoshooting -- actual RAV4 YFT/YTD | pass | HD/4K, both backgrounds, real part detail, beacons, measured AO/reflection contribution, unsaved UV and panels/history/camera restoration, disposal, GPU limit recovery, idle and narrow layouts. `.local/photo-visibility-regression/rav4pz/report.json` |
| Final type check | npm run lint | pass | New scripts included. |
| Final build/API | npm run test:api | pass | 14 tests, isolated production server. |
| Physical rear render | npm run verify:offline-photo -- actual RAV4 YFT/YTD --rear | pass | Final PNG 3840 × 2160; official Blender 4.5.15 LTS Cycles, OptiX RTX 3050 Ti, 256 samples, denoising, 302.69 s. 138 vehicle meshes / 446608 triangles; 225 actual visible stage meshes; 32 texture audits and 363 exact mesh audits. No substituted geometry or added vehicle components. |
| Source/renderer integrity | Independent Blender reader, final PNG SHA256, original-file hashes | pass | Geometry/UV/material/pixel audit passed; original source files unchanged. Companion PNG correction is separately documented. |
| Availability | localhost:3000 homepage/health and photo-render capabilities | pass | HTTP 200, installed Cycles available. No server restart needed for frontend/trusted-script changes. |

## Output Excerpts

`182 passed; 0 failed` / `14 API tests passed`.

Final render job: `072f79c8-b927-4e09-889a-a8570a3eee3d`.
Evidence: `.local/photo-visibility-cycles-exact/rav4pz/validation.json`, `ultra-4k.png`.
PNG SHA256: `6cac25885ce567e2b152f32a3767843407e75a435443248e2cc578bc866cc808`.

## Residual Risks

- Camera-side room sections are intentionally opened, including attached furniture. Complete room remains in the realtime environment probe; the offline scene contains the same remaining actual stage geometry as the chosen camera cutaway.
- Actual vehicle polygon/normal detail and available texture maps limit realism. No invented registration text, remeshing, replacement textures or GTA/ELS emulation.
- Software/other GPU drivers and every possible vehicle were not exhaustively tested. Tests distinguish interactive PBR from the actual Cycles render; no OpenIV/CodeWalker GUI or FiveM runtime claim is made.
- First custom browser attempt sampled the initial Cube before import finished; readiness was corrected and actual-vehicle tests passed. First offline attempt encountered an unrelated active job and was not used as rear verification. Own rear attempt then exposed a separately fixed PNG mismatch; final matched render above passed unchanged independent audits.

## Recommendation

Close the camera bug. Photo-only polish and the original source/editor invariants are verified, including the final physical 4K result. Extension hooks are empty; no approval gates or additional agents were introduced.
