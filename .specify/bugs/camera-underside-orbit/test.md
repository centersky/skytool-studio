# Bug Verification: Full camera viewing sphere

- **Slug**: camera-underside-orbit (resolved from this session's fix)
- **Tested**: 2026-10-24
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The original horizon cap was reproduced with an actual pointer drag before changing the
source. Repeating the same drag after the fix reached below the scene, and an imported
`g65amg.yft` displayed its actual underside. All camera controls exercised and required
regression checks passed. No browser errors were recorded.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Original symptom | `verify-camera-orbit.ts --expect-limited` against pre-fix dev server | pass | Recorded polar cap 1.550796 radians, camera Y 0.666216 above target Y 0.55. |
| Reproduction after fix | `npm run verify:camera -- C:\Users\gajak\Desktop\testamg\g65amg.yft` | pass | Same drag reached polar angle 2.727481 radians and camera Y -4.769999. |
| Full horizontal orbit | Eight actual pointer drags | pass | Accumulated rotation -6.283184 radians (360 degrees). |
| Both poles | Actual vertical drags | pass | Near-bottom and near-top reachable; positions remain finite. |
| Smooth rotation | Release pointer and observe damping | pass | Polar angle continued from 1.979375 to 2.727481; damping remains 0.07. |
| Zoom and pan | Mouse wheel and right drag | pass | Zoom distance reduced from 5.811196 to 5.244604; target moved during pan. |
| Presets and subsequent orbit | Front, top, perspective buttons, then orbit beneath scene again | pass | Presets work and do not reinstate the old cap. |
| Real vehicle | Import original AMG YFT and inspect beneath it | pass | `.local/camera-orbit/vehicle-underside.png` shows the actual underside. |
| Idle renderer | Wait after damping settles | pass | Render frame counter stays unchanged. |
| TypeScript | `npm run lint` | pass | No errors. |
| Existing regression suite | `npm test` | pass | 87 passed, 0 failed. |
| Build and API | `npm run test:api` | pass | Build succeeded; 10 passed, 0 failed. Known bundle-size warning remains. |
| Workflow integrity | `npm run spec:check` | pass | Integration status `ok`; no modified or missing generated files. |

## Output Excerpts

Before: `Reproduced original cap: vertical drag cannot cross the horizon.`

After: `Verified full viewing sphere, horizontal revolution, damping, zoom, pan, presets and idle rendering.`

Machine-readable evidence: `.local/camera-orbit-before/report.json` and
`.local/camera-orbit/report.json`. Observation is injected into the development-module
response only inside the isolated test browser; application source contains no test API.

## Residual Risks

- Verification used isolated headless Edge with software WebGL. It does not measure the
  user's hardware GPU performance or replace OpenIV/FiveM runtime checks.
- OrbitControls retains its numerical pole safeguards and upright orientation. The complete
  sphere is accessible; camera roll/trackball/fly controls are outside this repair.
- Vehicle assets, shaders, UVs and native export behavior were not changed by this camera fix.

## Recommendation

Close the bug as verified. Keep `verify:camera` for future camera/navigation changes.
Before/after bug-test hooks were checked in `.specify/extensions.yml`; none are registered.
