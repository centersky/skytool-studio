# Feature Specification: Photoshooting

**Feature Branch**: none (portable checkout; feature directory authoritative)
**Created**: 2026-10-25
**Status**: Implemented and verified
**Input**: Remove unnecessary upper workspace tabs; add one Photoshooting action for detailed actual vehicle/livery photographs with emergency lights and a well-lit garage/background.

## User Scenarios & Testing

### User Story 1 - Clear header and reversible photo mode (Priority: P1)

The user opens one Photoshooting action and returns to the previous editor without losing work.
**Why this priority**: Requested clean navigation and reliable entry point.
**Independent Test**: Import a car, open/close photo mode and compare camera, selection, panel state, UV draft and source data.
**Acceptance Scenarios**:
1. Old workspace-tab strip is absent; dedicated working UV/AI/material/rig controls remain.
2. Opening hides editing panels without unmounting/discarding drafts; closing restores them.
3. Edit shortcuts/gizmos are inactive in photo mode; orbit, zoom and detail selection still work.

### User Story 2 - Lit garage and detailed framing (Priority: P1)

The user chooses Garage or Dark studio, adjusts light and frames the car or an actual selected part.
**Why this priority**: Real, attractive vehicle/livery showcase.
**Independent Test**: Backgrounds visibly differ; presets fit actual visible geometry; Detail focuses the selected real mesh bounds.
**Acceptance Scenarios**:
1. Garage is the default with floor, architectural detail and neutral studio lights.
2. Full-car presets fit imported dimensions; detail targets the real selected part.
3. Photo environment changes never modify asset data/material specs.

### User Story 3 - Exact PNG composition with emergency lights (Priority: P1)

The user chooses aspect and HD/4K output, enables real steady beacons and downloads the photograph.
**Why this priority**: Exported photos are the useful output.
**Independent Test**: Decode actual PNG dimensions/content, test lights and repeated capture, and compare preserved data.
**Acceptance Scenarios**:
1. PNG dimensions match the UI and framing matches preview, without editor diagnostics.
2. Real detected emitters/colors/bloom are reused; closing restores editor playback state.
3. Capture failure/GPU limits show a short error and restore renderer/camera; no silent downscaling.

### Edge Cases

- Default Cube is a real scene; never synthesize a vehicle.
- No detected emitters disables the photo light control.
- Missing textures retain exact-reference/fallback rules.
- Unsaved UV drafts, hidden wheels and rig poses survive entry/capture/exit.
- Narrow screens retain usable space and splitter persistence.
- Capture excludes axes, selection, UV/rig overlays, gizmos and HTML UI.
- Concurrent captures are serialized; failure never leaves export-sized canvas in the editor.

## Requirements

### Functional Requirements

- **FR-001**: Replace upper workspace-tab strip with one Photoshooting button; retain dedicated working actions.
- **FR-002**: Use the actual current scene/UV/texture preview, never fake cars/templates or asset edits.
- **FR-003**: Preserve editor panels/drafts, camera, rig settings, selection and layout on entry/exit.
- **FR-004**: Provide Garage (default), Dark studio and neutral light strength; release photo resources.
- **FR-005**: Provide fitted car presets and selected-part detail focus; retain free camera controls.
- **FR-006**: Provide landscape, square and portrait framing matching the export composition.
- **FR-007**: Export PNG at displayed HD/4K-long-edge dimensions; check GPU limits and restore renderer on success/failure.
- **FR-008**: Capture only actual vehicle and environment, excluding all editor diagnostics.
- **FR-009**: Temporary beacons reuse actual emitter mapping/colors/bloom in steady mode; no fake lights or flash-file changes.
- **FR-010**: Preserve files, geometry, indices, UVs, texture pixels, material specs and native export behavior.
- **FR-011**: Preserve idle rendering without unconditional identical GPU frames.
- **FR-012**: Use existing compact splitters/style, English labels and accessible progress/error controls.

### Key Entities

Photo settings (background/light/aspect/resolution/beacons), camera action (identifier/preset/detail), capture request/result (identifier/dimensions/name/error), temporary stage/resources and saved editor camera/render state.

## Success Criteria

### Measurable Outcomes

- **SC-001**: One photo entry replaces the old strip; closing preserves drafts/layout and editor workflow.
- **SC-002**: Actual PNG dimensions, composition, vehicle texture, environment and lights match the selected preview.
- **SC-003**: Actual RAV4/AMG checks preserve file/geometry/UV/image fingerprints; captures omit diagnostics.
- **SC-004**: Repeated open/capture/close and capture failures restore renderer/camera/resources.
- **SC-005**: Relevant lint/unit/API/photo-browser/layout checks pass; external runtime claims are not fabricated.

## Assumptions

- First release exports opaque PNG photographs; transparent cutouts/video/path tracing are not requested.
- HD/4K mean 1920/3840px long edge; exact aspect-dependent dimensions are displayed.
- Locally generated real 3D stage; no remote assets or AI replacement imagery.
- Photo mode is read-only for vehicle assets; editor modes remain accessible through dedicated controls.
- Photo emergency lights use steady showcase timing; authored native data is unchanged.
