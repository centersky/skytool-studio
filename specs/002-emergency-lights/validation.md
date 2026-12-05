# Validation: Emergency Lights

Date: 2026-10-24. Windows, Node 24.21.0, .NET SDK 8.0.426, pinned CodeWalker source.
Scope is the bounded feature in spec.md, not generic YFT rewriting or runtime certification.

## Artifact and implementation review

Specification quality checklist: 6/6 complete. Pre-implementation cross-artifact analysis:
10 functional requirements and 4 buildable success criteria mapped to 14 tasks, 100%
coverage, no unresolved ambiguities, duplication or constitution conflicts. No hooks ran
(`hooks: {}`). The current feature pointer is specs/002-emergency-lights; historical specs
and generated upstream skills/templates were preserved. Work ran in this session.

All three journeys are implemented: automatic evidence-based discovery; direct/list
multi-selection and color preview; original-file color replay and validated ZIP export.
The UI reuses WorkspacePanel, Lucide, existing English labels and editor colors.
Color drafts use disposable local materials, exact native texture block previews and
pick markers attached to actual mesh centers. Model/UV/material data stay coordinated.
Markers are excluded from geometry export. Scene replacement aborts scans and discards
old metadata/drafts. Export checks both original asset fingerprints and late scene changes.

## Automated checks

| Check | Result |
|---|---|
| `npm run lint` | Passed on final code |
| `npm test` | 106/106 passed |
| `npm run test:api` | Frontend build and 12/12 API checks passed |
| Native adapter setup/publish | Passed; protocol 2, UV layout 1 and emergency inspector 1 |
| `npm run verify:layout` | Passed: pointer/keyboard resizing, subsection reflow, persistence/reset, desktop/stacked layout and renderer size |
| `verify:emergency-lights` with actual AMG base/hi/YTD | Passed: independent native inventory/reopening, RGB block tint, exact approved ranges, unrelated payloads/metadata preserved, stale fingerprint rejected, META replay |
| `verify:emergency-lights:browser` with actual AMG base/hi/YTD | Passed in isolated headless Edge/SwiftShader; no page errors |
| Restarted local server smoke check | Health OK, lighting capability available, actual model scan HTTP 200 and exact siren/emissive/texture source classification |

Focused regressions cover native block alpha/index preservation, raw BGRA source immutability,
legacy sub-block mip tails, unsupported formats/layouts, out-of-range/overlapping native
patches, duplicate/unsafe requests, malformed/DTD XML, exact model/setting resolution,
shared siren consumers, alpha-preserving META tokens, isolated preview materials and marker cleanup.

The final browser check imported the complete actual dictionary and generated META fixtures,
selected two lights from the list and with real 3D pointer/Shift gestures, compared color
screenshots, reset, downloaded the ZIP, compared exact META token replacements and every
unchanged supplied native companion, resized the new panel with the keyboard at 1600/900/600,
and verified new-scene cleanup. Software PBR import is slow; the import wait budget is five
minutes. An unstable light-picking callback discovered during testing was memoized so import
status messages no longer trigger identical 3D frames. Production render/preview settings
were not weakened for the test.

## Actual inputs and exact preservation evidence

Local private fixtures, not added to source/project ZIP:

- `C:/Users/gajak/Desktop/hazz/g65amg.yft`
- `C:/Users/gajak/Desktop/hazz/g65amg_hi.yft`
- `C:/Users/gajak/Desktop/hazz/g65amg.ytd`

These supplied YFT buffers happen to have matching bytes; the test retains both supplied
files and never fabricates a companion. The scan found 55 bindings/candidates before META
fixtures, including canonical siren1–siren14 and unsupported/shared material or extra cases.
The current local YTD inventory has **195 entries** (not the 196-entry historical testamg
fixture documented elsewhere). `sheriff_lights` was genuinely recolored; all **194** other
payloads retained their hashes and metadata. Source format, dimensions, levels, alpha blocks
and color indices survived. Its five legacy sub-block mip bytes remained unchanged and were
reported. The other lightbar texture's protected/non-diffuse users block independent tint.

No authored vehicle META was available locally. Native and browser verification therefore
used explicitly generated carcols/carvariations regression fixtures with exact model links;
these are not described as the vehicle's original flashing setup. They prove selected color
token changes while preserving sequencers, alpha, other colors, whitespace and native files.

## Limits and checks not performed

- Available actual models have no LightAttributes records. The bounded YFT RGB path is
  implemented with independently discovered addresses, owner disclosure, resource allowlisting
  and mandatory reopening at every export, but a real vehicle's LightAttributes color write
  is **not covered by these actual fixtures**. No synthetic source is claimed as that evidence.
- No second distinct vehicle family was available for this feature run. No JavaScript native
  geometry parser/UV decoding rules were changed.
- Native shader/vertex light colors, ELS/script controllers, embedded YFT texture changes,
  DXT1/BC7 color writes, new allocations and ambiguous/shared protected bindings are rejected.
- The UI color aid is not the full RAGE light/shader/flash sequencer. Unmapped entries stay
  selectable in the list. Other resources not supplied may share settings/dictionaries.
- OpenIV GUI, CodeWalker GUI and FiveM runtime checks: **not run**. Reports say so.
- Existing Vite bundle-size warning remains; no claim is made about user GPU performance.

Local evidence: `.local/emergency-verification/validation.json`, `live-server.json`,
`.local/emergency-browser/report.json` and screenshots, `.local/layout-verification/`.
Earlier failed browser attempts remain local diagnostic history; the final full-input run
completed successfully. App/setup sources were checked again after final preservation guards.
