# Feature Specification: Emergency Lights

**Feature Branch**: `002-emergency-lights` (workspace without Git)
**Created**: 2026-10-24
**Status**: Specified
**Input**: Add an Emergency Lights button, automatic discovery, direct 3D selection,
bulk color editing, live preview, and genuine vehicle-file export with unsupported cases reported.

## User Scenarios & Testing

### User Story 1 - Discover the vehicle's lights (Priority: P1)

Import original vehicle models, dictionaries and available metadata. Open Emergency Lights
to see confirmed native lights, siren entries, and clearly identified emissive candidates.

**Independent Test**: Import a native vehicle and inspect the list without editing anything.
**Acceptance Scenarios**:
1. Imported models are scanned automatically; each result identifies its file, mechanism,
   binding evidence, affected parts, and editability.
2. Missing carcols/carvariations, dictionaries or external ELS/script configuration are
   explained. An extra name or an emissive shader alone does not confirm an emergency light.
3. A new scene or another vehicle discards stale scan results and edits; cancelled/late
   scans cannot replace current results.

### User Story 2 - Select and recolor (Priority: P1)

Select lights from the list or their actual 3D meshes; use named color presets or a color
picker to apply one color to the selected supported bindings, with immediate color preview.

**Independent Test**: Select two supported lights, recolor them, reset, and verify restoration.
**Acceptance Scenarios**:
1. 3D picking selects matching light entries; additive selection and list checkboxes support
   multiple lights. Unmapped configuration entries remain selectable from the list.
2. Color preview and export share the same edits. A shared texture edit lists all affected
   users and cannot silently recolor unrelated or unsupported material users.
3. Unsupported entries explain the reason and do not accept a preview-only saved color.

### User Story 3 - Save genuine files (Priority: P1)

Export a ZIP containing the supplied YFT/YTD/META files and a validation report. Supported
edits modify actual native color bytes, original texture entries, or linked siren color fields.

**Independent Test**: Reopen output files independently and compare colors and unrelated data.
**Acceptance Scenarios**:
1. Existing native YFT light RGB/volume RGB ranges can change only after independent
   address discovery and full-resource validation; every other decompressed byte survives.
2. Only selected, verified emergency emissive texture entries change; their alpha,
   dimensions and unrelated dictionary entries are preserved and independently reopened.
3. Only selected colors in the vehicle's unambiguous linked siren setting change in META;
   timing, IDs, extras, positions, intensity and other metadata remain untouched.
4. Unknown bindings, ambiguous dictionaries/settings, unsupported material/vertex changes,
   stale requests, and incompatible native resources fail explicitly without a substitute ZIP.

### Edge Cases

Shared textures and siren settings; base/hi pairs; lower LOD users; missing or malformed META;
extra-controlled/ELS lights; no lights; normal headlights; mixed editable/unsupported selection;
duplicate/case-colliding filenames; stale imports; unsupported dimensions; unsaved UV drafts;
existing livery edits; native tool not installed; compressed request bombs and invalid manifests.

## Requirements

### Functional Requirements

- **FR-001**: Provide an English Emergency Lights button and compact visual panel using the
  editor's existing resizing, selection and color conventions.
- **FR-002**: Automatically scan original native models and imported relevant META; distinguish
  evidence-backed emergency bindings, native lights and unconfirmed emissive/extra candidates.
- **FR-003**: Show every discovered source mechanism, affected users, missing files and
  unsupported modification reasons without claiming universal detection.
- **FR-004**: Support direct 3D picking, additive/list selection, named colors, a color picker,
  bulk apply and reset with real-time color feedback for supported changes.
- **FR-005**: Preserve light behavior: no changes to flashing sequences, intensity, positions,
  bone/extra bindings, alpha masks, geometry or UVs during color edits.
- **FR-006**: Save and export genuinely modified supported YFT light colors, YTD emissive
  textures and linked siren META colors alongside unchanged supplied companion files.
- **FR-007**: Revalidate from immutable original files on the server; independently reopen
  native output and account for approved byte ranges and all dictionary entries.
- **FR-008**: Reject ambiguous/shared protected bindings and unsupported shader/vertex/ELS
  modifications; disclose shared siren-setting impact before accepting edits.
- **FR-009**: Preserve originals, cancel stale work and reset the lighting session on scene
  replacement; export must not silently discard other unsaved editor changes.
- **FR-010**: Provide focused automated regression, API, native round-trip and browser checks;
  distinguish offline verification from FiveM/OpenIV GUI execution.

### Key Entities

- Original asset: immutable supplied filename and bytes, including relevant META.
- Light binding: stable source identity, type, original color, exact material/bone/setting
  references, affected parts, shared users and support/missing-file diagnostics.
- Color edit: selected binding identity and RGB color, replayed against originals.
- Export report: changed files, approved ranges, preserved assets, limitations and checks run.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Each discovered binding displays an editability result and provenance; no
  unconfirmed candidate is described as a confirmed emergency light.
- **SC-002**: A user can select two lights and apply a named color in three actions after
  opening the panel; the viewport updates without reimporting the vehicle.
- **SC-003**: Reopened supported outputs contain requested colors, with zero changes outside
  approved native ranges/META fields and zero changes to unrelated texture payloads.
- **SC-004**: All unsafe regression fixtures are rejected and all applicable existing checks pass.

## Assumptions

- The first version supports existing PC native light color ranges, safe whole-texture
  emergency emissive tinting, and exactly linked carcols siren colors. Creating lights,
  changing topology, adding materials, editing packed vertex light IDs, and rewriting
  external ELS/script behavior are unsupported and visibly reported.
- Preview demonstrates color. It does not simulate or certify the game's flash sequencer.
- Supplied base/hi companions are retained; missing companions are never fabricated.
- A whole-texture edit requires all native users to be compatible emergency emissive users.
- Siren settings shared by supplied vehicles are disclosed and require explicit shared edit
  acknowledgement. Unknown external consumers cannot be inferred from uploaded files.
