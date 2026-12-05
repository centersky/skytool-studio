# Bug Verification: Actual embedded AMG lamps

- **Slug**: emergency-embedded-textures (continued from fix context)
- **Tested**: 2026-10-26
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial — all offline/browser checks pass; new FiveM gameplay test not performed

## Summary

The exported `Desktop/newamg` reproduces the ownership mismatch: external blue YTD textures coexist with original red embedded YFT maps. The corrected writer changes three embedded textures in each original model and independently reopens them. Browser verification uses the user's actual supplied META and proves original/edited GPU pixels, textured emission, native downloads of both models and reset. No native geometry, UV, skeleton, material binding, flash timing or external YTD/META bytes change.

## Checks performed

| Check | Action | Result |
|---|---|---|
| Native inspector build | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-asset-export.ps1` | pass, emergency capability 2 |
| TypeScript | `npm run lint` | pass |
| Unit regressions | `npm test` | pass, 165 tests |
| API + frontend build | `npm run test:api` | pass, 13 tests; existing bundle size advisory |
| Actual AMG native export | `VERIFY_OUTPUT_DIR=.local/amg-runtime-red/verified-final node --import tsx scripts/verify-emergency-embedded.ts C:/Users/gajak/Desktop/newamg` | pass; six actual embedded edits, independent source/output reopen and full byte allowlist |
| Actual RAV4 regression | `MATCH_EMERGENCY_SHADE=1 VERIFY_OUTPUT_DIR=.local/amg-runtime-red/rav4-regression node --import tsx scripts/verify-emergency-appearance.ts .local/rav4-light-colors/original-resource elektra_lsn` | pass; seven supported YTD changes, other texture/model/META data preserved |
| Actual browser | `STUDIO_URL=http://127.0.0.1:3301 VERIFY_OUTPUT_DIR=.local/amg-runtime-red/browser-pass node --import tsx scripts/verify-emergency-embedded-browser.ts C:/Users/gajak/Desktop/newamg` | pass, headless Edge/SwiftShader, authored META, no browser errors |
| Download parity | Compare all six native/META files from UI ZIP with independently verified output | byte-identical |
| Desktop delivery | `.local/amg-runtime-red/deliver.ts` verifies copies, ZIP and untouched originals | pass |
| FiveM / OpenIV GUI / CodeWalker GUI | No new gameplay or GUI validation performed | not-run |

## Actual embedded pixels (each of base and hi)

| Texture | Visible red before | Visible red after |
|---|---:|---:|
| `gta_police2_generic_lightbar_e` | 8192 | 0 |
| `gta_police2_generic_lightbar_glass` | 2476 | 0 |
| `sheriff_lights` | 19947 | 47 |

The 47 remaining sheriff texels are mixed compressed-edge colors; every original red RGB565 endpoint has been replaced. Endpoint-only editing deliberately preserves alpha blocks and index bits. These residuals are explicitly reported. Native vertex/index buffers, complete resource sizes, texture metadata, skeleton and bindings are unchanged; all unapproved decompressed bytes match the source. The three existing META files and 195-entry external YTD remain byte-identical.

## Artifacts and limits

- Desktop output: `C:/Users/gajak/Desktop/newamg_blue_fixed_2026-10-26/` and sibling ZIP (44,417,741 bytes).
- ZIP SHA256: `068fe40d03d258311a42020a7e04792327e66fb91578ab2c93e652f240950bd0`.
- The original `Desktop/newamg` is unchanged. No fxmanifest/handling file was supplied or synthesized.
- Missing `vehicle_generic_detail2` and unsupported packed vertex/shader/controller modifications remain disclosed. There is no YFT LightAttributes record in this fixture, so the existing LightAttributes RGB writer is not covered by it.
- Browser artifacts: `.local/amg-runtime-red/browser-pass/report.json`, `matched-blue.png`, `browser-export.zip`. Isolated HMR WebSockets are stubbed so another running Vite instance cannot inject unrelated reload errors.

## Recommendation

The code and exported vehicle are ready for a new FiveM check. Replace both base and `_hi` YFT files in the actual resource; retaining an old companion can retain the old embedded colors. Runtime confirmation remains with the user; offline reopening is not gameplay verification.
