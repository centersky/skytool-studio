# Bug Verification: Runtime Slovak plate and lamp preview

> Historical checks established data/lifecycle consistency, not 1:1 visual authenticity.
> The user rejected the registration appearance and authorized its complete removal.
> See [current status](../remove-generated-registration/assessment.md). The lamp fix remains.

- **Slug**: vehicle-plate-and-light-preview
- **Tested**: 2026-10-26
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

Actual RAV4 front/rear previews show a shared readable registration with the original SK/EU
artwork. New imports reroll it; orbit, material refresh and photo entry/exit keep it stable.
White/clear front optics no longer inherit demo red; original rear red and amber optics remain.
AMG's nonmatching plate remains unmodified. Original geometry/UVs, native buffers, YTD entries
and input file hashes were checked unchanged.

## Checks performed

| Check | Command / action | Result |
| --- | --- | --- |
| Focused regression and full suite | npm test | 164 passed, 0 failed |
| Type check | npm run lint | passed |
| Production build and API | npm run test:api | build + 13 passed |
| Actual RAV4 browser | verify:plate-lights with original YFT/YTD | front/rear, photo HD, stable number and reimport passed |
| Final rear depth priority | same actual asset, --quick | readable rear number; original image/geometry behavior preserved |
| Actual AMG negative | verify:plate-lights with --no-plate --quick | no generated number, 25 atlas users checked, native hashes unchanged |
| Native/source preservation | before/after buffer/attribute/YTD entry fingerprints and source SHA256 | passed |
| Static model export | export clone material/order/shadow restoration regressions | passed; live preview unchanged |
| Actual Cycles front 4K | job ea8d21d7-8b0c-4210-8d65-38628e393e45 | 3840×2160, opaque PNG, SHA256 match; RL814KC, neutral headlights |
| Current Cycles registration layering | independent reconstruction + rear CPU render | eight original glyph triangles, 17 affected material graphs, no vertex/UV/image edits; rear readable |

Local evidence: `.local/plate-light-verification/{rav4pz,g65amg}/`,
`.local/offline-photo-verification/rav4pz/ultra-4k.png` and
`.local/plate-light-verification/cycles-current/`.

## Renderer evidence details

The front 4K UI render completed in 568.27 seconds while other checks were running.
It used the original 139 vehicle meshes / 458021 triangles, with lossless original images
and a separate generated font image. Positions, indices, normals, UVs and texture payloads
passed independent Blender reconstruction checks. The actual PNG was visually inspected.

The current layer-priority verification replayed those same captured asset buffers/PNGs
without changing resource bytes, adding the explicit runtime-registration metadata and opaque
paper flag. This exercises the current shader coverage path without editing native assets.
Its independently reopened scene then rendered a 960×540 rear CPU preview. Full 4K rear
was not run; no OpenIV/CodeWalker GUI or FiveM runtime check is claimed.

## Residual limits

Recognition is conservative and supports the supplied Slovak symbol motif with two authored
rectangular glyph fields. Other countries, ambiguous artwork and unsupported/shared/tiled
glyph UV layouts remain untouched. Generated characters are display-only, not issued EČV.
GTA continues to generate its own registration because original native files are unchanged.
Cycles' registration pass is a bounded shader-layer interpretation of actual glyph triangles,
not a general emulator of every GTA rendering feature.

## Recommendation

Close this preview bug. Portable source ZIP and desktop sample photos are refreshed.
