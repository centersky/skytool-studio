# Bug Assessment: Camera cannot orbit underneath the vehicle

- **Slug**: camera-underside-orbit (auto-generated for this authorized repair)
- **Created**: 2026-10-24
- **Source**: pasted user request
- **Verdict**: valid
- **Severity**: medium

## Report

Allow unrestricted movement around the vehicle, including viewing the underside; preserve
smooth rotation, zoom and existing camera controls.

## Symptom

Dragging vertically stops the camera above the orbit target's horizon, making an underside
inspection impossible. Expected: all directions around the target, with unlimited horizontal
orbit and the full top-to-bottom polar range, retaining the current upright orbit controls.

## Reproduction

1. Open the current viewer with the initial Cube or an imported vehicle.
2. Drag upward in the canvas to lower the camera below the orbit target.
3. The polar angle is clamped to `Math.PI / 2 - 0.02` (about 88.85 degrees).
   The lower hemisphere is unreachable. This follows directly from the mounted controls'
   configuration; browser verification will record the original gesture before the fix.

## Suspected Code Paths

- `src/components/Viewport3D.tsx:429` creates OrbitControls and sets damping, distance limits,
  target and the restrictive `maxPolarAngle` at line 432.
- `Viewport3D.tsx` animation loop updates OrbitControls during damping and preset transitions;
  TransformControls temporarily disables orbit during a mesh transform.
- `src/components/BlenderToolPanels.tsx` supplies the existing camera preset/navigation buttons.

## Root Cause Hypothesis

High confidence: the explicit upper-hemisphere-only polar cap prevents the requested camera
positions. No competing camera clamp appears in the viewer. The scene uses a line grid and a
front-sided contact shadow, so no opaque ground needs removing to see the vehicle from below.

## Proposed Remediation

**Preferred**: replace the custom above-horizon cap with the full supported polar range ending
at `Math.PI`. Keep the default zero minimum, unbounded azimuth, damping factor, zoom distance
limits, pan, camera presets, rendering invalidation and transform-drag arbitration unchanged.
This covers the complete viewing sphere while preserving upright orbit behavior; it does not
introduce camera roll or change to trackball/fly navigation.

**Files likely to change**:
- `src/components/Viewport3D.tsx` — polar limit only.
- `scripts/verify-camera-orbit.ts` and `package.json` — browser regression command.
- `docs/PROJECT.md` — document camera behavior and its verification.
- `.specify/bugs/camera-underside-orbit/` — assessment, fix and validation evidence.

**Tests to add or update**:
- Reproduce the original cap with a real mouse drag in the mounted application.
- After repair, cross the horizon, reach near-bottom and near-top views, and orbit a full
  horizontal revolution. Test damping after release, wheel zoom, pan, preset navigation and
  continued free orbit after a preset. Check finite positions and stopped idle rendering.
- Optionally repeat underside inspection with a provided real YFT; never modify source assets.
- Run the project's required lint, regression and API/build checks.

## Risks & Considerations

- OrbitControls keeps small numerical safeguards at the two poles; do not remove those or
  replace its stable upright spherical camera with unrestricted roll.
- Browser observation may instrument the development module in the test response only; no
  test globals or new camera APIs should enter application source or production bundles.
- This is a camera-only change. No vehicle, UV, material or export data needs changing.

## Open Questions

None required for the requested underside inspection. No extra approval gates are needed.
Extension hooks were checked in `.specify/extensions.yml`; `hooks` is empty.
