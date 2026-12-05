# Bug Fix: Full camera viewing sphere

- **Slug**: camera-underside-orbit (resolved from this session's assessment)
- **Fixed**: 2026-10-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Replaced the above-horizon camera cap with the full polar range, enabling underside
inspection without changing damping, zoom, pan, preset transitions or transform arbitration.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `src/components/Viewport3D.tsx` | Modified | Set `maxPolarAngle` to `Math.PI`; all other controls retained. |
| `scripts/verify-camera-orbit.ts` | Added | Real pointer/wheel gestures in the mounted viewer, test-response-only observation. |
| `package.json` | Modified | Add `verify:camera` command. |
| `docs/PROJECT.md` | Modified | Document full-sphere orbit and verification. |

## Tests Added or Updated

`verify:camera` checks crossing the horizon, reaching both poles, a complete horizontal
revolution, continued damping after release, wheel zoom, right-drag pan, front/top/perspective
presets, subsequent free orbit and idle rendering. An optional actual YFT tests underside
access after import. `--expect-limited` records the original reproduction when run against
the pre-fix code; it is not the passing condition for the fixed application.

## Local Verification

- Before the fix, the real browser drag reproduced a 1.550796-radian cap, leaving camera
  Y at 0.666216 above the target at 0.55. Evidence: `.local/camera-orbit-before/report.json`.
- `npm run lint`: passed.
- `npm test`: 87 passed, 0 failed.
- Build/API and post-fix browser outcomes are recorded separately in `test.md` after completion.

## Deviations from Assessment

None. Only the camera cap changed in application code. No vehicle, UV or texture state changed.
Extension hooks were checked; no before/after bug-fix hooks are registered.

## Follow-ups

Run the already-authorized `speckit-bug-test` validation in this session and refresh the project ZIP.
