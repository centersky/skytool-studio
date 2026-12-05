# Feature Specification: Realistic Detailing Garage
**Feature Branch**: none (portable checkout)
**Created**: 2026-10-25
**Status**: Implemented and verified
**Input**: Improve Photoshooting using the three user-supplied garage references: realistic lighting, reflections, vehicle/livery quality and actual 4K output.

## User Scenarios & Testing
### User Story 1 - Reference-inspired detailing studio (Priority: P1)
The user enters the existing Garage and sees a dark professional detailing bay matching the reference design language.
**Why this priority**: The current plain garage does not meet the requested appearance.
**Independent Test**: Compare real vehicle captures against the supplied references.
**Acceptance Scenarios**:
1. Black textured walls, patterned grey modular floor, ceiling honeycomb LED grids and wall diamonds are visible.
2. Cabinets, bench, door and small workshop details provide depth without obstructing vehicle presets or free orbit.

### User Story 2 - Crisp reflective vehicle photography (Priority: P1)
The vehicle reflects the garage lighting, shows legible original artwork, and exports at actual 4K dimensions.
**Why this priority**: The vehicle and livery must improve along with the environment.
**Independent Test**: Inspect RAV4/AMG 4K roof/hood/glass/body detail and verify original data.
**Acceptance Scenarios**:
1. Garage LED shapes appear as view-dependent highlights on supported paint/glass materials.
2. Shadows, surface highlights, texture filtering and antialiasing produce detailed captures without changing source pixels, UVs or geometry.
3. Existing dark studio, beacons, framing and HD/4K downloads remain functional.

### Edge Cases
Missing/low-resolution source maps do not gain invented artwork or geometry. Non-paint equipment, rubber and glass retain their distinct surface types. Photo changes restore on close, failures and repeated switching. Idle scenes settle. Unsaved UV drafts and native exports remain intact.

## Requirements
### Functional Requirements
- **FR-001**: Rebuild the existing Garage with the visible reference features (dark masonry, grey grating tiles, ceiling hex LEDs, wall diamonds and detailing furniture).
- **FR-002**: Reflect the actual photo environment on eligible vehicle materials, rather than only changing the backdrop.
- **FR-003**: Improve photo-only surface lighting, shadows, filtering and antialiasing while preserving material distinctions and livery colors/alpha.
- **FR-004**: Export actual opaque 3840x2160 landscape PNG and preserve existing other frame sizes without silent downscaling.
- **FR-005**: Preserve source files/buffers, all geometry/UVs, texture pixels, material specifications, native writers, drafts and editor settings.
- **FR-006**: Preserve existing photo controls, dark studio, free orbit, detail, beacons and exact capture/restore behavior.
- **FR-007**: Own/dispose temporary reflection, shadow and material resources; avoid reflection feedback, GL errors, resource leaks and continuous identical renders.
- **FR-008**: Validate on actual RAV4 and AMG; retain detailed 4K examples, verification report and updated portable project archive.
### Key Entities
Reference observations, owned detailing stage, photo-only surface/light/environment state, capture request/result and preserved editor snapshot.

## Success Criteria
- **SC-001**: Side-by-side review identifies the five requested architectural/light/floor features in actual captures.
- **SC-002**: Supported paint/glass displays ceiling lighting reflections and original livery remains readable at 4K.
- **SC-003**: Both actual vehicle workflows pass source/draft/layout/camera restoration and native-data fingerprint checks.
- **SC-004**: Exact PNG dimensions, GPU failure recovery, idle settling and repeated resource cleanup pass regression checks.

## Assumptions
References guide a navigable 3D reconstruction, not an exact surveyed replica or a flat photo with a car pasted on. Source texture/geometry limits are retained and explained; no fabricated higher-resolution livery or AI replacement car. No new native modifications, UI framework or external asset downloads. Photo quality changes are temporary and do not alter the regular editor look.
