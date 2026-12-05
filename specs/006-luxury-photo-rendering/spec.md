# Feature Specification: Luxury Photo Rendering
**Created**: 2026-10-25
**Status**: Implemented and verified
**Feature Branch**: none (portable checkout)
**Input**: Match the supplied luxury police-SUV garage reference with real 3D/rendering improvements, keeping the imported vehicle exact.

## User Scenarios & Testing
### User Story 1 - Luxury reference composition (Priority: P1)
The existing studio resembles the new reference with exactly three joined diamond wall lights, honeycomb ceiling, dark detailed cabinets and a patterned reflective floor.
**Why this priority**: Existing stage features already work but the appearance remains too flat.
**Independent Test**: Review actual-car 4K images alongside the supplied reference.
**Acceptance Scenarios**:
1. Three glowing diamonds, dark wall/cabinet details and bright ceiling fixtures are present.
2. The floor shows the real vehicle and light fixtures reflected at the correct changing perspective.

### User Story 2 - Natural vehicle shading (Priority: P1)
The actual imported vehicle gains natural environment highlights, contact shading and balanced photographic exposure.
**Why this priority**: The requested result requires geometry-aware rendering, not a color filter.
**Independent Test**: Orbit/capture real RAV4 and AMG, compare AO/reflection contributions and original data.
**Acceptance Scenarios**:
1. Geometry-derived ambient occlusion strengthens wheel/body/furniture contacts while preserving clear glass and luminous fixtures.
2. Lighting/reflections keep the original model, livery, details, alpha coverage and material distinctions; native buffers/pixels remain unchanged.
3. Free camera, beacons, existing HD/4K export, drafts and editor state still restore correctly.

### Edge Cases
Reflection recursion/feedback, AO through transparent glass or cutout emitters, under-floor cameras, capture failures, repeated mode/background changes, source texture/geometry limits, narrow panels and limited GPUs.

## Requirements
### Functional Requirements
- **FR-001**: Match the reference's three connected diamonds, white honeycomb lights, realistic dark cabinets/walls and polished patterned grey floor.
- **FR-002**: Render actual vehicle/fixture planar floor reflections with perspective, roughness and Fresnel response, avoiding self-feedback.
- **FR-003**: Compute ambient occlusion from actual scene depth/normals and apply it to surface lighting rather than a flat image-darkening filter.
- **FR-004**: Improve soft contact shading, optical fixture glow, PBR highlights and exposure while retaining source color/alpha and real vehicle details.
- **FR-005**: Preserve exact imported geometry, indices, UVs, texture pixels, material specs, original files and native export behavior.
- **FR-006**: Preserve existing photo UI, camera, draft/selection/layout restoration, beacons and exact 4K/HD output; bound render resources and restore after errors.
- **FR-007**: Dispose owned rendering resources, avoid GL errors/feedback and stop identical idle GPU frames.
- **FR-008**: Validate real RAV4/AMG 4K output and effects, record limits and refresh the verified portable ZIP and Desktop examples.
### Key Entities
Reference observations; owned floor-reflection/AO resources; temporary surface lighting and glow configuration; capture dimensions; immutable source state.

## Success Criteria
- **SC-001**: Actual 4K captures show the requested reference features and view-dependent real floor reflections.
- **SC-002**: AO/reflection contribution is measured on real assets and visual review shows improved contacts/highlights without overlay artifacts.
- **SC-003**: Source/native/image/UV fingerprints and draft/editor restoration pass on both models.
- **SC-004**: Quality checks, GPU failure recovery, lifecycle cleanup, idle settling and portable archive verification pass.

## Assumptions
Reference is a visual target, not permission to replace the vehicle with its pictured counterpart or invent headlights/wheels/detail. Reuse existing stage/UI/4K workflow. Real-time browser rendering remains limited by source assets and hardware; no promise of an exact ray-traced replica. No new native writer/parser changes or external image filters.
