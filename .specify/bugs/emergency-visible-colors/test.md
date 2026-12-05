# Bug Verification: Actual emergency appearance colors

- **Slug**: emergency-visible-colors (from current assessment/fix context)
- **Tested**: 2026-10-24
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial — offline and browser checks pass; corrected FiveM runtime not rerun

## Summary

The original export changed META colors while leaving the visible lens YTD unchanged.
The corrected export modifies actual selected RGB data, and the real browser preview uses
the same decoded bytes. RAV4 `elektra_lsn` has 225401 red top-mip pixels before and zero
after; its actual lens DataTexture also has zero red pixels. The browser-exported YTD is
byte-identical to the YTD delivered in the repaired desktop resource. No software regression
remains in the checks below. The user's original FiveM reproduction cannot be rerun here.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Type checking | `npm run lint` | pass | Final code, including DataTexture and browser verification scripts. |
| Unit regression | `npm test` | pass | 113 tests, zero failures. Includes selective native RGB, disjoint immutable replay, large BGRA regions, protected scope, rectangular mips, exact low-alpha preview, material properties, immediate marker raycasting and cleanup. |
| Production build and API | `npm run test:api` | pass | Frontend built; 12 API tests pass. Existing bundle-size warning remains non-blocking. |
| Actual RAV4 native export | `scripts/verify-emergency-appearance.ts <original RAV4 resource> elektra_lsn` | pass | Independent CodeWalker inventory/reopening, full-resource allowlist, all unrelated payloads, non-red endpoints, alpha/index bytes and original YFT pair checked. |
| Actual AMG regression | `verify:emergency-lights` with original `hazz/g65amg.yft`, hi and YTD | pass | Genuine YTD tint and native preservation; explicitly generated META fixture. This fixture has no native LightAttributes. |
| Actual RAV4 browser | `verify:emergency-lights:browser` with original backup YFT/YTD and `BROWSER_HARDWARE_GPU=1` | pass | Isolated headless Edge in D3D11 mode; automatic scan, multi-select, real 3D pointer/Shift selection, META material preservation, actual lens pixels, genuine META/YTD ZIP downloads, reset, keyboard panel reflow at 1600/900/600 and new scene. No page errors. META is an explicitly generated regression fixture. |
| Delivery verification | `.local/rav4-light-colors/verify-delivery.ts` | pass | All 9 ZIP files match the repaired resource. Only YTD and emergency report differ from its backup; original manifest, 4 META and base/hi pair preserved. |
| Browser/delivery equivalence | `.local/rav4-light-colors/verify-browser-delivery.ts` | pass | The browser-exported YTD exactly equals the delivered YTD. |
| Local server | Health and emergency capabilities endpoints | pass | HTTP 200 on localhost:3000; server remains running. |
| OpenIV GUI / CodeWalker GUI / FiveM runtime | Not available in this verification | not-run | No offline check is described as a game or external GUI test. |

## Actual Native Pixel Evidence

Counts refer to visible top-mip pixels classified by the declared original red family;
other RGB endpoint families, alpha, indices and unsupported legacy mip-tail bytes survive.

| Texture | Red before | Red after |
| --- | ---: | ---: |
| elektra_lsn | 225401 | 0 |
| emmisives pack | 260039 | 0 |
| hide_a_blast | 4216 | 0 |
| zablesk_cerv | 4096 | 0 |
| 62417Virtue-Linear-3-Watt-LED-Module | 4 | 0 |
| 77502Z-6-TIR-LED-Surface-Mount-Grille-Light-Back | 8 | 0 |
| modules | 60 | 6 |

The dictionary has 32 entries: 7 selected appearance payloads change; the other 25,
including ordinary rear lamp textures and livery, remain byte-identical. `modules` residuals
come from mixed compressed endpoints, are explicitly warned about, and are not erased by
changing unrelated endpoints or indices. The actual RAV4 META already contained the user's
blue siren settings, so those META bytes remain unchanged in the desktop repair.

## Output and Evidence

- Repaired resource: `C:/Users/gajak/Desktop/rav4pz`.
- Complete resource ZIP: `C:/Users/gajak/Desktop/rav4pz_blue_fixed.zip` (21757933 bytes).
- Original backup: `.local/rav4-light-colors/original-resource/`.
- Delivered YTD SHA-256: `bfc6dd3922f6cfe5819ebe7c208b14b853a309a8fff6475b0aa983da03b3fa05`.
- Native round-trip evidence: `.local/rav4-light-colors/final/validation.json`.
- Browser evidence: `.local/rav4-light-colors/browser-data-texture/report.json`,
  `appearance-evidence.json`, `preview-debug.json` and `actual-appearance.zip`.
- Delivery match: `.local/rav4-light-colors/browser-delivery-match.json`.
- Native lens PNG `.local/rav4-light-colors/elektra-blue-fixed.png` visually inspected.
  The browser check reads actual material DataTexture bytes, not screenshot color estimates.

## Residual Risks

- Corrected resource has not been tested in FiveM; its original failure was demonstrated
  by the user's screenshot, while this repair is verified offline and in the editor only.
- Six mixed-color interpolation pixels on `modules` remain as reported; arbitrary masked
  recompression is unsupported. Shared recoloring also affects matching display/housing
  areas explicitly listed by the editor.
- The original dictionary owning `sheriff_lights` was not supplied. It is reported as missing
  and is never synthesized or silently substituted. Scripted/ELS, shader constant and packed
  vertex-color modifications remain unsupported.
- No actual supplied model contains native LightAttributes, so real YFT RGB-field writing
  is not covered by these two actual-vehicle fixtures. Both RAV4 YFT files are unchanged.
- Earlier software-GPU runs and initial fixture assumptions were inconclusive. D3D11 runs
  exposed and verified the immediate-marker-matrix and Canvas low-alpha issues recorded in
  fix.md; the final complete browser run passes with no page errors.

## Recommendation

The implementation and delivered resource are ready for the user's FiveM check. Keep the
runtime verification open until the corrected resource is loaded in the game. No Spec Kit
before/after test hooks are registered in `.specify/extensions.yml` (`hooks: {}`).
