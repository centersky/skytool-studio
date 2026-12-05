# Feature Specification: Emergency light pattern controls

**Created**: 2026-10-29
**Status**: Ready for implementation
**Input**: Extend Emergency Lights with actual-asset detection, individual 3D selection, colored flashing, patterns, speed, brightness, synchronization, individual/group switching, saved configurations and compatible FiveM exports.

## User Scenarios & Testing

### User Story 1 - Inspect actual lights (Priority: P1)

Import original YFT/YTD/META and select detected emitters directly in 3D or in the existing compact panel.
**Why this priority**: Accurate bindings protect ordinary lamps and original vehicle functionality.
**Independent Test**: Import a real vehicle with its original metadata; inspect groups and select emitters without changing geometry.
**Acceptance Scenarios**:
1. Given original assets, when imported, then detection runs automatically and exposes original siren groups and control support.
2. Given missing or scripted controllers, when inspected, then missing files and unsupported features are visible; no emergency identity is invented.
3. Given multiple configuration entries sharing a mesh, when selected, then the shared preview limitation is disclosed.

### User Story 2 - Control flash playback (Priority: P1)

Select individual lights or an authored group, choose a flash pattern, speed, brightness and synchronization, and enable or disable selected lights.
**Why this priority**: These are the requested editing functions.
**Independent Test**: Change two sirens between together and opposite phases, mute one, and observe real emitter changes and idle settling.
**Acceptance Scenarios**:
1. Given supported sirens, when changing pattern, phase or brightness, then real emitters update immediately and unselected configurations remain unchanged.
2. Given selected lights or a group, when disabled, then those channels stay off, including steady inspection; enabling restores their pattern.
3. Given speed adjustment, then its setting-wide scope is explicit, including shared consumers and head/tail sequencers.
4. Given a mapped red surface and a blue corona, then actual red surface pixels remain red until explicitly recolored through Appearance.

### User Story 3 - Save and export (Priority: P2)

Save and reload an asset-bound configuration, then export validated changes to the supplied original lighting files.
**Why this priority**: Work must survive sessions and be usable in the original FiveM resource.
**Independent Test**: Round-trip a configuration and original META; check allowed values, unchanged content, and native reopening.
**Acceptance Scenarios**:
1. Given drafts, when saved and reloaded against identical assets, then colors, flash controls, speed and preview preferences are restored.
2. Given another asset fingerprint, unknown light IDs, invalid values or excessive files, when loaded, then the configuration is rejected without changing current drafts.
3. Given supported original META, when exporting settings-only or combined changes, then only approved existing attributes change and the output is reparsed and independently read.
4. Given unsupported control types, unsaved vehicle edits or unacknowledged shared users, then export fails clearly; no placeholder native files or new controllers are generated.

### Edge Cases

Missing/duplicate META references; rotators, unsynchronized flashiness, malformed numbers; absent original attributes; shared siren settings; multiple sirens on one mesh; stale imports/exports; config size/version mismatch; bit 31, zero masks, phase wrap; stopped, hidden or steady lights.

## Requirements

### Functional Requirements

- **FR-001**: Preserve automatic actual-asset detection and 3D selection; expose original groups and capability reasons.
- **FR-002**: Offer single, double, triple, steady and custom 32-step patterns, relative phase, setting-wide speed, per-light brightness and individual/group enabled state on supported original flash configurations.
- **FR-003**: Preview actual mapped emitters in real time, preserving original texture colors, geometry, UVs and materials; settle without identical GPU frames when stopped or steady.
- **FR-004**: Save/load bounded, versioned configurations tied to the exact imported asset set; reject invalid/stale data atomically.
- **FR-005**: Export settings-only and combined edits by changing existing validated META attributes; preserve all unrelated content and original native export invariants, independently reopening supplied native files.
- **FR-006**: Clearly report missing META, rotators, ELS/scripts, shared configurations and mesh-level preview limitations. Do not claim full GTA/ELS emulation or FiveM runtime validation.
- **FR-007**: Reuse the existing compact resizable panel, English labels and original scene reset/cancellation lifecycle.
- **FR-008**: Add focused regressions, run lint/unit/API checks, verify available real vehicles and record all limitations.

### Key Entities

- Detected light: original identity, source, geometry binding, color, timing, group and control capability.
- Configuration draft: per-light enable/pattern/phase/brightness overrides, optional setting tempo, color drafts and preview preferences.
- Saved configuration: version and exact asset fingerprint plus validated configuration draft.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Every supported changed META attribute reopens to the requested value; all other text stays identical.
- **SC-002**: Config save/load restores every supported draft and rejects mismatched or malformed configurations without partial application.
- **SC-003**: Disabled emitters remain off; opposite phases differ at matching timestamps; stopped/steady views submit no repeated identical frames.
- **SC-004**: All affected regression and required project checks pass; performed offline/browser checks and unperformed game checks are distinguished.

## Assumptions

- Extend existing native siren settings only; do not invent ELS adapters, lights, textures or resource manifests.
- Export timing for existing non-rotating, BPM-synchronized flashiness with validated attributes; retain unsupported systems and explain their limitations.
- Global BPM affects the original whole siren setting, including any authored head/tail sequences. Preview remains an approximation of the game sequencer.
- Downloadable configuration JSON is the portable save format. Shared-setting acknowledgement is never restored as consent.
