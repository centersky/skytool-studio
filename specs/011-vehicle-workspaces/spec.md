# Feature Specification: Vehicle Workspaces
**Created**: 2026-10-30
**Status**: Specified
**Input**: Redesign Skytool into a professional Blender-inspired vehicle workspace without rebuilding the app.

## User Scenarios & Testing
### User Story 1 - Focused workspaces (Priority: P1)
Use Model, Livery, UV Editor, Materials, Lights and Photoshoot navigation to access relevant tools with the 3D viewport prominent.
**Independent Test**: Visit all six workspaces and verify contextual panels, usable viewport and unchanged exported model/UV data.
**Acceptance Scenarios**:
1. Switching workspaces preserves selection, authored model/material/texture data, history and unfinished UV edits.
2. Returning restores each workspace's interaction/property context without resetting project data or camera.
3. Lights and Photoshoot tools share the right dock with the Scene Outliner; unrelated tool palettes are concealed.

### User Story 2 - Clear application actions (Priority: P1)
Import through File; access Studio Credits in the top-right account area; export through a bottom-right action.
**Independent Test**: Import a real fixture, export its actual geometry and use the credits dialog through the new placements.
**Acceptance Scenarios**:
1. Existing import formats and all export formats remain reachable.
2. Existing shortcuts, import cancellation, export dialogs, account and payment behavior remain functional.

### User Story 3 - Adaptable layout (Priority: P2)
Resize the combined right dock and use a split 3D/UV view, retaining layout preferences.
**Independent Test**: Resize splitters by pointer/keyboard; switch workspace and return; test desktop and narrower layouts.
**Acceptance Scenarios**:
1. Split view keeps the same mounted viewport and accurate renderer dimensions.
2. Resizing affects no model, texture or UV data; existing stored layout keys remain compatible.

### Edge Cases
Unsaved UV drafts, active lighting changes, photo capture in progress, offline rendering while concealed, hidden dock, no selected model, import in progress, narrow navigation, tab keyboard traversal and open menus.

## Requirements
### Functional Requirements
- **FR-001**: Show exactly six named top workspace tabs with an accessible selected state and arrow/Home/End navigation.
- **FR-002**: Keep one mounted 3D viewport and preserve project state/history/selection when switching.
- **FR-003**: Show contextual tools in a compact left toolbar and a combined Scene Outliner/Properties dock. Retain all existing property functionality in relevant workspaces.
- **FR-004**: Move Studio Credits to top-right account, model import to File, and all export actions to a dedicated bottom-right menu/action.
- **FR-005**: Support persistent resizable panels and split 3D/UV without changing asset data or existing storage keys.
- **FR-006**: Preserve keyboard shortcuts, import/export validation, native UV drafts, lighting configuration and photoshoot settings/jobs.
- **FR-007**: Keep existing Skytool branding, colors, architecture and backend behavior. No parser, material, payment or native writer rewrite.

### Key Entities
Workspace identity; per-workspace view preferences; shared project state; existing panel layout preferences.

## Success Criteria
- **SC-001**: All six workspace round trips preserve exported fixture topology and UV bytes, selected object, material edits and unfinished drafts.
- **SC-002**: UI verification reaches File import, bottom-right export, top-right credits, relevant tools, keyboard shortcuts and resizable split view.
- **SC-003**: Lint, existing unit/API checks and relevant browser/layout checks pass with explicit recorded limits.

## Assumptions
UI labels stay English. Legacy internal workspace identifiers and stored layout keys stay compatible. Workspace switching changes view preferences only. Browser-only tools remain free under Studio Credits. A very short in-progress screenshot capture may temporarily prevent leaving Photoshoot; long offline jobs keep their mounted controls and continue when hidden. File may retain legacy export aliases for compatibility, while the primary export action is bottom-right.
