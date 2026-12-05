# Bug Verification: Matching emergency shade and brightness

- **Slug**: emergency-shade-match (from current assessment/fix context)
- **Tested**: 2026-10-25
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial — all offline/browser checks pass; new matching-mode FiveM check pending

## Summary

The new default matching mode copies a confident authored target shade and normalizes
both original colored sides to it. Real RAV4 opposite lens samples now both equal
RGBA [33,81,222,164], and the separate red flare uses its actual blue peer's #00319C.
The UI export is byte-identical to the independently reopened native candidate delivered
in the complete resource. Original alternating META sequencers and intensity remain intact.
The user confirmed the previous resource works in FiveM; the new matching mode is not
described as an agent-operated or user-confirmed game test yet.

## Checks Performed

| Check | Command / Action | Result | Evidence |
| --- | --- | --- | --- |
| Type checking | `npm run lint` | pass | Final source and verification scripts. |
| Unit suite | `npm test` | pass | 122 tests, zero failures; shade equality, exact RGB565, alpha/neutral preservation, explicit/implicit composition, conflicting custom targets, bounded/confident references, custom RGB, peer ambiguity, old-server guard and immediate marker raycasting. |
| Build/API | `npm run test:api` | pass | Final frontend build and 12 API tests. Existing large-bundle warning only. |
| Real RAV4 matching | `MATCH_EMERGENCY_SHADE=1` with `verify-emergency-appearance.ts` and preserved original resource | pass | Original source-model pair and all 4 META byte-identical; 7 selected YTD entries changed, remaining 25 entries unchanged; independent CodeWalker reopening and whole-resource allowlist. Both main-bar original dominant regions decode to exactly the same RGB. |
| Real AMG matching | Matching-mode `verify:emergency-lights` on original g65amg base/hi/YTD | pass | Real native YTD modification, unselected data preserved; explicitly generated META fixture. No native LightAttributes in this fixture. |
| Old-mode compatibility | RAV4 verification with `MATCH_EMERGENCY_SHADE=0` | pass | Output YTD SHA-256 is exactly the prior game-confirmed working YTD, bfc6dd3922f6cfe5819ebe7c208b14b853a309a8fff6475b0aa983da03b3fa05. |
| Browser | `verify:emergency-lights:browser` on original RAV4 backup, `BROWSER_HARDWARE_GPU=1` | pass | Isolated headless Edge/D3D11. Default checkbox, real 3D/Shift selection, META-only material honesty, matched native DataTexture RGB and authored alpha, reversible matching toggle, actual ZIP downloads, reset, panel keyboard reflow at 1600/900/600 and new scene. No page errors. |
| Browser/native equivalence | `verify-browser-delivery.ts` | pass | Actual downloaded matched YTD exactly equals independently verified candidate. |
| Complete delivery | `verify-delivery.ts` | pass | All 9 ZIP files match Desktop resource. Only YTD/report differ from previous-working backup; both YFT, 4 META and working manifest unchanged. |
| Local server | GET health on localhost:3000 | pass | HTTP 200, updated server remains running. |
| New FiveM runtime / external GUI | Not operated | not-run | Needs new resource loaded in game; no OpenIV/CodeWalker GUI or game claim inferred from offline checks. |

## Actual Color Evidence

- elektra_lsn original reference #2151DE -> both sampled sides [33,81,222,164].
- zablesk_cerv uses #00319C from zablesk, with exact compatible format/size/mips and shared
  canonical siren binding. The unselected blue peer payload remains unchanged.
- emmisives pack uses original #4A89F6; hide_a_blast uses original #1055FF.
- No confident blue exists in two grille-background entries or modules. Report explicitly
  records requested #0000FF fallback rather than choosing tiny dark/cyan reflections.
- All RAV4 META intensity tokens remain 0.50000000 and every alternating sequencer/BPM
  token is byte-identical. Native models, geometry, UVs and authored light IDs are untouched.

## Artifacts

- New complete ZIP: `C:/Users/gajak/Desktop/rav4pz_matched_blue.zip` (20914137 bytes).
- Updated local resource: `C:/Users/gajak/Desktop/rav4pz`.
- Prior game-confirmed ZIP preserved: `C:/Users/gajak/Desktop/rav4pz_blue_fixed.zip`.
- Previous working resource backup: `.local/emergency-shade-match/previous-working-resource/`.
- New YTD SHA-256: `c18dd4a68f2643a8b6149bbf509f48e1e28abaa4c71d35d48f6aae7eaa825d03`.
- Native evidence: `.local/emergency-shade-match/rav4-final/validation.json`.
- AMG evidence: `.local/emergency-shade-match/amg/validation.json`.
- Browser evidence: `.local/emergency-shade-match/browser-final-pass/report.json`,
  `appearance-evidence.json`, `preview-debug.json` and `actual-appearance.zip`.
- Equivalence/delivery evidence: `.local/emergency-shade-match/browser-delivery-match.json`
  and `delivery-validation.json`.

## Residual Risks / Recommendation

Uniform matching intentionally flattens chromatic shade detail in affected source/target
regions; users can disable it to retain old shading. Other families, unselected neutral
pixels, native alpha/index bytes and controller behavior survive. RGB565 quantization,
mixed endpoint pixels and original sub-block mip tails remain bounded limits. Six red
mixed-interpolation pixels on modules remain and are reported. Missing sheriff_lights
ownership and external/script/shader-constant edits stay unsupported as before.

Matching texture RGB does not calibrate different shaders, physical light orientation or
external controllers to identical perceived illumination. RAV4's authored META intensity
already matches across slots. The new resource is ready for a fresh FiveM check.
`.specify/extensions.yml` has `hooks: {}`; no post-test hook is registered.
