# Validation — 2026-10-24

## Verified native behavior

- `verify:visual-uv`: real `g65amg.yft` and `rav4pz.yft` passed native island rotation/scale,
  exact native face provenance, independent CodeWalker reopening, repeated-save replay,
  untouched UV/position/normal/index checks and immutable original inputs.
- AMG: 14,142 edited UV coordinates; 2,689,446 untouched coordinates remained exact.
- RAV4: 7,800 edited UV coordinates; 3,076,362 untouched coordinates remained exact.
- `verify:models`: independently matched 253,810 retained AMG source triangles and 432,808
  RAV4 triangles to explicit native position/index/UV/material buffers after the provenance changes.
- `verify:advanced-uv`: supported existing-surface assignment/export passed on both real
  vehicles. AMG paint target triangles increased 40,099 → 49,426; 196 YTD entries retained,
  195 unrelated entries/mips unchanged. RAV4 paint triangles increased 25,204 → 25,300;
  32 entries retained, 31 unrelated entries unchanged. Unsupported component writes were rejected.
- Actual native reports show identical hashes for all resource bytes outside approved UV
  and explicit ShaderMapping edit ranges, with unchanged native geometry/skeleton inventory.

## Browser and automated checks

- Headless Edge/software WebGL on actual AMG: 3D raycast selection, exact 2D island display,
  mouse move/rotate/scale, live GPU UV changes, cancel restoration, native save, changed PNG,
  original artwork/full texture list preservation, real modified model ZIP and exact original
  template restoration passed. No browser errors.
- An initial test was interrupted by a development reload while package configuration changed;
  it was rerun with stable application sources. A cancel timing failure led to layout-phase
  UV synchronization; the subsequent real-browser test proved exact restoration.
- Added a focused regression for authored attribute replacement during material/shading updates:
  the draft stays visible and cancel restores the latest actual native UV source.
- Latest `npm run lint`: passed. `npm test`: 94 passed. `npm run test:api`: 11 passed,
  including production build. Existing large JavaScript bundle warning remains (~1.61 MB).
- `npm run spec:check`: installed Spec Kit integration healthy, no missing/modified managed files.

Local proof artifacts are under `.local/visual-uv-verification/`, `.local/advanced-uv-model-audit/`,
`.local/advanced-uv-verification/` and `.local/advanced-uv-browser/`. They and the actual vehicles
are excluded from the portable source archive.

## Explicit verification limits

No genuine `_hi.yft` companion was supplied for these local AMG/RAV4 samples. The API preserves
provided companions and records each file's modifications, but a real base/hi pair round trip
was not exercised in this run. No companion was synthesized.

OpenIV GUI, CodeWalker GUI and FiveM runtime were not run. CodeWalker.Core reopening is an
independent offline check, not evidence of external GUI or in-game execution. General topology
changes, native seam splits, new UV attributes, shader cloning and tangent regeneration remain
unsupported and cannot silently produce an original-file substitute.

## Final visual revision and convergence

- The extended actual RAV4 browser run passed all three mouse tools, exact cancel, native save,
  retained artwork/32 texture slots, modified native ZIP and exact original-template restoration.
  Solid/Rendered switches preserved the live UV draft; leaving with an unsaved draft was blocked.
  No browser errors. This run includes the final GPU attribute-replacement helper.
- Browser QA blocks the Vite development HMR websocket in its isolated context, so build/docs
  activity cannot reload the vehicle session during verification. Fetch/import/export and actual
  Three.js rendering remain active. This does not change application/runtime code.
- Final spec/plan/task and constitution review: FR-001–FR-011 and SC-001–SC-004 have code/test
  coverage; no remaining implementation gaps within the explicitly supported native scope.
  No convergence tasks needed. Unsupported operations and unperformed GUI/runtime/hi checks
  are limits reported by the contract, not hidden original-file substitutions.
- Final required checks: lint passed; 94 regression tests and 11 API checks passed. Latest
  production build passed with the existing bundle-size warning. No live Gemini calls were made.

Portable packaging passed (170 archived files). The source ZIP excludes local vehicles,
generated dependencies, SDKs, temporary QA artifacts and secrets. The packager reopened the ZIP
and verified every archived file hash. The final archive includes this completion record and
is copied to `Desktop/livefivemstudio-latest.zip` with a separate SHA-256 equality check.
