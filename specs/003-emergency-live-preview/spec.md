# Feature Specification: Emergency Lights Live Preview

**Created**: 2026-10-25
**Status**: Implemented and verified (studio preview scope)
**Input**: Add a switch beneath emergency-light editing to turn the vehicle's lights on and inspect them in 3D. Use the updated desktop project and stop the old server.

## User Scenarios & Testing

### US1 — Inspect active lights (P1)
After importing a vehicle, a creator opens Emergency Lights and turns on Live 3D preview.
The actual bound emitter surfaces illuminate and blink with the current colors. They can
switch to steady illumination, orbit the vehicle and turn the lights off to restore its appearance.

Acceptance: Off is the default; no selected color edit is required. The switch is below
color controls. Only confirmed, exactly bound emissive surfaces are activated. The preview
uses supplied META bitmasks/BPM when usable and labels fallback studio alternation clearly.
Steady mode permits inspecting lights without waiting for a flash. Missing bindings explain
why activation is unavailable. The preview does not claim full FiveM/ELS shader fidelity.

### US2 — Preserve edits and assets (P1)
Changing a color or shading while lights run updates the preview. Stopping, closing the
panel, importing another vehicle or resetting the scene removes playback effects. Export
contains original/persisted assets and never transient glow geometry or animated materials.

## Requirements
- FR-001: Provide one explicit on/off switch and Flashing/Steady choices beneath light color controls.
- FR-002: Animate real confirmed emitter bindings, respecting visibility and original surface UVs/alpha.
- FR-003: Use current light-color drafts, leaving non-emitter lenses/body materials untouched.
- FR-004: Retain valid META sequencer/BPM for a documented studio timing interpretation; disclose fallback and unsupported controller effects.
- FR-005: Restore materials and dispose preview GPU resources on stop/close/import/rebuild; keep preview effects out of export.
- FR-006: Request GPU frames only for actual playback transitions or existing camera/rig motion; return to idle when stopped.
- FR-007: Serve the desktop project on port 3000 after stopping the old project server.

## Success Criteria
- SC-001: A real imported vehicle shows changing light states when on and stable illumination in steady mode.
- SC-002: Stop restores exact material objects, UV/geometry buffers and original archives.
- SC-003: Focused timing/lifecycle tests, browser verification, lint, regression and API checks pass.

## Assumptions and Limits
This is a visual studio preview, with no sound or rewrite of native flashing/controller data.
META bit order uses a documented LSB-first studio clock; rotations, ELS scripts, packed vertex
light IDs and in-game photometry are not emulated. Unknown colors use the actual emitter texture.
