# Bug Verification: Glass/emergency orbit rendering

- Slug: orbit-render-artifacts (from assessment/fix context)
- Tested: 2026-10-25
- Assessment: ./assessment.md
- Fix: ./fix.md
- Result: verified for the tested assets/graphics path

## Summary

RAV4 and AMG pass the final full-quality orbit regression with real MSAA and shadows,
thin glass and source alpha masks. The invalid-program startup error is gone without
disabling shader checks. All source geometry/UV/texture/file fingerprints remain intact.
This covers the confirmed defects and tested poses, not every intermittent driver fault.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Type-check | `npm run lint` | pass | Final source and browser regression. |
| Focused/existing tests | `npm test` | pass | 140 passed, 0 failed. Thin glass tint/control, source data preservation, cutouts excluding paint alpha, depth/mode resets and custom physical glass. |
| Build/API | `npm run test:api` | pass | 12 passed; existing bundle-size advisory remains. |
| Original models | `VERIFY_OUTPUT_DIR=.local/orbit-render-artifacts/models`, `verify:models` on actual RAV4 and AMG | pass | 416,006 and 253,810 source triangles independently matched to native position/index/UV/material buffers, all wheel instances retained. |
| Source audit | Bug source-audit on actual RAV4 | pass | Coincident native faces retained; no deduplication or geometry deletion. Actual original dictionary confirms alpha masks and supplied glass sampler texture. |
| GPU startup A/B | Default Cube, interactive path, original vs no eager compile | pass | Original: 12 invalid-program diagnostics, GL error 1281. No compile call: GL error 0, no invalid-program diagnostics. Stock shaders/quality unchanged. |
| RAV4 full-quality browser | `verify:orbit-render -- <rav4pz/stream/rav4pz.yft> <rav4pz/stream/rav4pz.ytd>` | pass | Actual 19 glass bindings, opacity .65 default, native transmission 0, one pass, no false opaque shadows. |
| AMG full-quality browser | `verify:orbit-render -- <testamg/g65amg.yft> <testamg/g65amg.ytd>` | pass | Actual 28 glass bindings, same policy, correct source texture references. |
| Orbit / emission / reset | Both final browser runs | pass | 84 positions per asset: full orbits above, level and below; active steady emergency preview; Solid/Rendered reset. Return-to-pose PNG is pixel-identical. |
| Preservation | Browser attribute/image fingerprints and disk SHA-256 | pass | Position/normal/index/UV arrays, sampled texture image pixels, YFT/YTD files unchanged after rotation, shading and lights. |
| Visual review | Final RAV4 glass and AMG active-light screenshots | pass | Transparent windows/covers and visible lights; no corrupted frames in captured poses. |
| External runtimes / other GPUs | OpenIV/CodeWalker GUI/FiveM/other devices | not-run | Offline reader and this browser/GPU do not certify external game behavior or every graphics driver. |

## Output Excerpts

Both `.local/orbit-render-verification/{rav4pz,g65amg}/report.json` files:
completed=true, shadows=true, aa=true, GL error=0, orbitPositions=84,
samePosePixelsIdentical=true, materialResets=true, geometryUvsPixelsPreserved=true,
sourceFilesPreserved=true, lightsPreview=true, errors=[].

One nonfatal ANGLE HLSL X4122 precision warning from stock shader constants remains in
the warnings array; shader checks were not suppressed. There are no shader-link,
feedback-loop, invalid-program or context-loss errors in either final run.

Screenshots: `glass-after-orbit.png`, `lights-after-orbit.png` in each report directory.
Startup diagnostic variants: `.local/orbit-render-artifacts/startup-variants.json`.
Artifacts and actual vehicle data remain excluded from the portable source ZIP.

## Residual Risks

Intermittent corruption on other GPUs/drivers cannot be ruled out solely by these runs.
The repair uses the native thin-surface preview rather than full GTA optical simulation;
explicit custom physical materials remain available. No native writer was changed.

## Recommendation

Close the confirmed renderer/material defects. Keep interactive-quality orbit checks
alongside existing headless checks whenever shadows, alpha, glass or bloom changes.
