# Bug Verification: Decal transparency and circle-free emergency lights

- **Slug**: vehicle-preview-visibility (continued from assessment/fix)
- **Tested**: 2026-10-25
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The current actual RAV4 resource no longer receives an opaque black decal overlay.
PNG alpha survives export and target changes. Emergency playback has no sphere markers;
real surfaces, mapped-color region glow and selective bloom activate, flash and clean up.
Existing source geometry, UVs and original input files remain intact.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Type-check | `npm run lint` | pass | Final implementation. |
| Focused and existing tests | `npm test` | pass | 133 passed, 0 failed. Includes exact zero/interpolated alpha, materials, emitter regions and cleanup. |
| API and production build | `npm run test:api` | pass | 12 passed; existing bundle-size advisory remains. |
| Actual source model audit | `verify:models` on current `rav4pz/stream/rav4pz.yft` and `testamg/g65amg.yft` | pass | Independently matched 416,006 and 253,810 retained source triangles, respectively. `.local/visibility-model-audit/models-report.json`. |
| Independent texture decode | Bug diagnostic script on current RAV4 YFT/YTD | pass | Main decoder matches independent alpha for paint and decal: 0 changed alpha / 0 became opaque black. `.local/preview-visibility/diagnosis.json`. |
| Browser reproduction without META | `npm run verify:vehicle-preview -- <current-resource.yft> <current-resource.ytd>` | pass | Final rerun after server restart, with final fog mask restore and bloom re-enable/off checks. Headless Edge/D3D11. |
| Browser playback with explicit fixture META | `BROWSER_HARDWARE_GPU=1`, `VERIFY_OUTPUT_DIR=.local/vehicle-preview-meta`, `verify:emergency-playback:browser` on current resource | pass | 9 actual emitter meshes; flashing, steady idle, shading/color draft, off/close and original geometry/UVs. Generated META is explicitly a regression fixture. |
| Visual inspection | Actual browser screenshots | pass | Restored paint and POLICIA, source-shaped light cores/soft glow, no hard circles. |
| Original file preservation | SHA-256 before/after browser workflow | pass | Actual YFT/YTD untouched. |
| OpenIV / CodeWalker GUI / FiveM / ELS | External applications/game | not-run | Browser preview does not certify game photometry or controller behavior. |

## Output Excerpts

Final browser report: 8 authored decal users, each with 15,257,301 nonopaque pixels,
zero opaque black pixels, blending enabled, depthWrite disabled and polygonOffset enabled.
Actual exported PNG retains 15,257,301 nonopaque pixels. 0 markers; 9 emitter meshes;
40 source-region glows; brightness control, fallback flashes and selective bloom pass.
Browser page/WebGL shader errors: none. Target switching and repeated bloom recreation pass.

Artifacts: `.local/vehicle-preview-visibility/report.json`, `paint-restored.png`,
`lights-on-no-markers.png`; META fixture report:
`.local/vehicle-preview-meta/rav4pz/report.json`. These machine-local assets are not
included in the portable project ZIP.

## Residual Risks

- Studio timing and glow approximate supported emitter data; native shader light IDs,
  custom ELS/controller behavior and complete GTA lighting remain outside the preview.
- Unsupported/unsampleable emitter colors retain actual textured emission without
  invented red/blue glow assignments. Hidden emitters remain selectable in the list.
- Native writers were not changed in this repair. The existing full native emergency
  export browser suite was not rerun; this repair validates decoded data, snapshots,
  PNG output and archive preservation, not a new external runtime certification.

## Recommendation

Close this preview bug. Keep the real-asset alpha/export and playback regressions when
changing shader, texture or postprocessing behavior. Verify any game-specific appearance
separately in the intended FiveM resource.
