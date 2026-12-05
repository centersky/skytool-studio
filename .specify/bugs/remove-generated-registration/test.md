# Verification: Generated registration removed

- **Status**: verified
- **Date**: 2026-10-26
- **Assessment**: [assessment.md](assessment.md)
- **Fix**: [fix.md](fix.md)

## Results

- `npm run lint`: passed.
- `npm test`: 160 passed, no failures, including preserved authored-atlas lamp regression
  and explicit rejection of both retired registration markers.
- `npm run test:api`: production build passed; 13 API tests passed, no failures.
- `npm run verify:plate-lights -- <rav4pz.yft> <rav4pz.ytd>`: passed actual import,
  front/rear screenshots, HD photo capture and photo-mode exit. Both plate materials
  have no generated registration; 28 authored lamp atlases retain neutral emission.
  Original input files, native buffers, YTD entries and scene geometry/UV fingerprints
  remained unchanged. No browser errors.
- Blender 4.5.15 independent reader: a retired snapshot fails explicitly with
  `Generated registration previews were removed. Reload the vehicle before rendering.`
  A real vehicle snapshot without generated registration passes `--validate-only`,
  including exact geometry, UV and texture-pixel checks. No substitute geometry or
  added vehicle components. Source scan confirms registration producers and Cycles
  registration masks are absent.

Evidence is in ignored `.local/registration-removal*`,
`.local/plate-light-verification/rav4pz/` and the local photo transfer report.
The initial attempt to reopen an expired local job found no manifest; the available
original-plate snapshot was then reopened successfully. No source fix was needed.

## Limits

This restores authored plate appearance; it does not supply missing game fonts or
implement a 1:1 plate replacement. No new full 4K path-traced render or FiveM/OpenIV
runtime verification was performed for this removal. Previous approximate registration
renders are historical and should not be used as current examples.
