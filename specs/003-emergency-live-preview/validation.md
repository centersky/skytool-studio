# Validation — 2026-10-25

- Old server from `Documents/aiproject` was stopped. Port 3000 now serves the desktop
  `livefivemstudio` project. npm dependencies and its own pinned CodeWalker/.NET tool were installed.
- `npm run lint`: passed. `npm test`: 128 passed. `npm run test:api`: 12 passed, including
  production build. Existing large frontend bundle warning remains (~1.65 MB).
- Six focused playback tests cover unsigned META sequence bit 31, masks 0/all-on,
  BPM/multiples, fallback phase stability, steady mode, binding exclusions, byte-preserving
  META color patch, actual Three.js materials/UVs/alpha, resource disposal, hidden-emitter idle,
  and stripping active effects/materials from an export clone without stopping the live scene.
- Real `rav4pz.yft` + original YTD in isolated headless Edge/SwiftShader: 9 actual emitter
  meshes activated. Observed real time-varying material intensities and glow objects;
  steady mode stopped repeated identical GPU submissions. Solid/Rendered, color drafts,
  stopping, closing/reopening and exact geometry/UV preservation passed. No browser errors.
- Browser META were explicitly generated regression fixtures linked to the actual vehicle;
  they were not described as original vehicle controller data. Local report/screenshot are
  `.local/emergency-playback-browser/rav4pz/report.json` and `lights-on.png`.
- Default behavior and native exports retain static color semantics when playback is off.
  Playback is excluded from native asset fingerprints/operations; GLB filtering is covered
  by an actual Three.js clone regression. No native geometry or YFT writer changes were made.

## Spec Kit review
FR-001–FR-007 and SC-001–SC-003 are covered by controls, binding/timing policy, controller,
lifecycle/export filtering, automated checks and actual server switch. All five constitution
principles were checked. No critical/high inconsistencies or remaining implementation gaps
within the explicit studio-preview scope; convergence adds no tasks.

## Limits
LSB-first META timing is a documented studio interpretation. ELS controllers, packed shader
light IDs, rotation/direction/syncToBpm and in-game photometry are not emulated. Unknown colors
use authored emitter textures without invented colored corona lights. A shared emitter mesh
combines active bindings. OpenIV GUI, CodeWalker GUI and FiveM runtime were not run.

Source archive packaging reopens every file and verifies hashes; the final desktop copy is
checked separately. Actual vehicles, local SDKs, dependencies, proof artifacts and secrets
are excluded from the portable project ZIP.
