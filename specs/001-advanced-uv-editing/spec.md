# Feature Specification: Advanced UV Template Editing

**Feature Branch**: none (feature selection is independent of Git)
**Created**: 2026-10-24
**Status**: Implemented — verified visual editing with bounded native modifications
**Input**: Add missing vehicle surfaces to the template, apply real UV/material changes,
and export validated modified YFT/hi/YTD assets while preserving the rest of the vehicle.

## User Scenarios & Testing

### User Story 1 - Explicitly edit an existing vehicle surface (Priority: P1)

A livery creator keeps the automatic template and opens Edit Template. They click a surface
in the 3D viewport, see its exact UV island highlighted in 2D and drag it with Move, Rotate
or Scale. The real mesh UV buffer updates immediately. Save writes validated native UVs.
Cancel restores the draft exactly. Adding supported existing surfaces is an optional action
with automatic free-region placement; numeric UV coordinates are absent from the main UI.

**Independent Test**: Import an actual vehicle, add a supported existing surface, reopen the
modified model and compare its UVs and material assignment with the edited template.

**Acceptance Scenarios**:
1. Given an imported model, selecting advanced editing leaves the automatic template intact.
2. Given a supported component, applying a UV region changes native UV values and the
   associated paint material mapping; the 3D model and template show those changes.
3. Given an unsafe or unsupported component, applying fails with its exact reason and leaves
   the active model unchanged.
4. Given an editable island, a viewport click selects its exact triangles in 2D and 3D;
   mouse transforms update UVs immediately, and cancel restores the prior UV buffer.
5. Given unsaved edits, export is blocked until save or cancel. Unselected islands and
   material assignments stay intact when an island transform is saved.

### User Story 2 - Export the actual modified vehicle (Priority: P1)

The creator exports a complete package from the edited scene. Supplied base and hi files
are preserved structurally; intended modifications are present in the relevant files.

**Independent Test**: Open the output with an independent reader, compare original/edited
resource data, source mesh counts and skeletons, and verify YTD texture preservation.

**Acceptance Scenarios**:
1. Given edits and original assets, export rebuilds the same edits authoritatively and includes
   real YFT files, corresponding YTD, PNG templates and a report of changed/unchanged models.
2. Given an omitted required companion or invalid edit, export fails instead of substituting
   originals or fabricating a companion.
3. Given unrelated textures, their payloads and metadata remain unchanged.

### Edge Cases

Shared vertex buffers/material assignments, missing UV channels, unsupported declarations,
degenerate projections, occupied atlas regions, missing companions, encrypted resources,
conflicting edits, repeated edits, stale browser operations and uninstalled native tooling.

## Requirements

### Functional Requirements

- **FR-001**: Preserve the automatic original-UV workflow; advanced edits are explicit opt-in.
- **FR-002**: Select actual imported components, never draw substitute/fake part geometry.
- **FR-003**: Apply changes to native UV attributes and texture/material assignment, updating
  the real 3D preview and template from the reopened modified model.
- **FR-004**: Preserve positions, indices, normals, bones, windows, collisions, fragment data,
  extras and unrelated material/texture data; reject changes that cannot preserve them.
- **FR-005**: Preserve original input files and allow reverting the advanced session.
- **FR-006**: Export modified supplied YFT/hi files and YTD, templates and a validation report;
  distinguish unchanged companions and never manufacture a missing file.
- **FR-007**: Independently reopen modified files and verify UVs, material bindings and
  unaffected data before enabling native export.
- **FR-008**: Reject unsupported changes with exact reasons; do not promise general topology
  creation, new native attributes, shader cloning or unrestricted YFT rewriting without validation.
- **FR-009**: Report shared/overlapping/tiled regions, blocked edits and unperformed external
  GUI/runtime checks. Do not label offline validation as FiveM/OpenIV runtime verification.
- **FR-010**: Provide visual selection, mouse move/rotate/scale, frame selected, live real
  mesh UV updates, save and cancel. Remove manual coordinate inputs from the main interface.
- **FR-011**: Carry exact native face/vertex provenance through decoding, winding correction,
  filtering, bone splitting and consolidation. Reject island transforms that would change
  unselected native vertices or require a seam split/tangent regeneration.

### Key Entities

Original vehicle set, native geometry component, paint target, explicit UV operation,
edited vehicle set, validation report and export package.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A supported actual surface added to the template has the same UVs and paint
  assignment when reopened from the exported model by a separate reader.
- **SC-002**: All unrelated resource bytes and texture entries are accounted for as unchanged.
- **SC-003**: Every unsupported edit fails explicitly without changing the model or producing
  a misleading vehicle package.
- **SC-004**: Existing import, template, preview and preserve-mode regression checks pass.

## Assumptions

“Add a part” means add an already-existing imported vehicle surface to its paint layout, not
invent missing 3D geometry. The initial writer is restricted to native edits it can validate;
unsupported modifications are reported. A supplied base/hi pair is edited explicitly per
model/component; unrelated LODs cannot be guessed from bounding boxes or similar names.
