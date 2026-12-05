# Feature Specification: Offline automotive photography

**Created**: 2026-10-26
**Status**: Implemented and verified
**Input**: Ultra Realistic 4K Render using actual imported vehicles, physically lit reference garage and an offline renderer; retain interactive preview.

## User Scenarios & Testing

### User Story 1 - Final 4K photo (Priority: P1)

The user frames the existing imported car in Photoshooting, chooses its lights, and requests an Ultra Realistic 4K Render.

**Why this priority**: Final photography needs indirect illumination and true reflections beyond the interactive renderer.
**Independent Test**: Render a real imported YFT/YTD, inspect the PNG and compare all transferred triangles, UVs and texture pixels.

**Acceptance Scenarios**:
1. Given an imported car and supported materials, when rendering, then the final opaque PNG is exactly 3840×2160 and uses the selected camera and current light state.
2. Given the garage, when rendering, then black walls, cabinets, ceiling hexagons, three diamond fixtures and a patterned reflective floor are actual scene geometry with bounced light, reflections and soft shadows.
3. Given an edited livery, when rendering, then its current pixels and corresponding UV channel survive without replacement, remeshing, duplicated parts or altered source archives.

### User Story 2 - Honest, reversible operation (Priority: P1)

The user can monitor/cancel the separate render while keeping their editor data and preview available.

**Independent Test**: Exercise missing renderer, unsupported conversion, cancellation, failure and successful completion; compare editor fingerprints before/after.

**Acceptance Scenarios**:
1. Given unsupported geometry or material data, when rendering, then a specific limitation is shown and no substituted photo is exported.
2. Given a running job, when cancelling or closing the session, then its child process stops and normal preview remains usable.
3. Given a completed photo, when downloading, then a validation report identifies renderer, transfer checks and material limitations separately from game compatibility.

### Edge Cases

Missing Blender, missing sampler UV channel/image, unsupported custom shaders, transparent/emissive surfaces, mirrored transforms, hidden parts, malformed/oversized uploads, queue conflict, renderer failure, stale jobs and camera aspect changes must be explicit. No auto-unwrapping, native YFT writing or generic car fallback.

## Requirements

### Functional Requirements

- **FR-001**: Keep interactive preview and existing PNG capture; add an English Ultra Realistic 4K Render action with availability, progress and cancellation.
- **FR-002**: Render exactly 3840×2160 with offline path tracing, indirect lighting, glossy reflections, soft shadows, denoising and cinematic exposure.
- **FR-003**: Transfer each visible vehicle mesh once, preserving positions, indices, normals, transforms, UV channel identity and material assignments; exclude editor helpers.
- **FR-004**: Preserve source texture pixels, logos, livery and real emergency emitter geometry/state; never invent missing maps, add lamps to the car or replace its geometry.
- **FR-005**: Build the luxury garage from real fixtures and PBR surfaces, matching the supplied architecture and using actual emitted/bounced light.
- **FR-006**: Validate transferred mesh/texture counts and hashes independently in the renderer; fail unsupported transfers and disclose game-shader/PBR limitations.
- **FR-007**: Run bounded local jobs in isolated directories, with safe filenames, cancellation, cleanup, concurrency control and explicit errors; never execute upload scripts or native vehicle files.
- **FR-008**: Preserve editor/source/native export state and package portable setup instructions without renderer binaries or vehicle assets.

### Key Entities

- Render snapshot: immutable visible mesh buffers, UVs, material/map bindings, garage, camera and light state.
- Render job: preparing/running/complete/failed/cancelled state with progress and downloadable image/report.
- Validation report: source/transferred counts and hashes, engine/version/device/settings and unsupported shader limitations.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A real imported vehicle produces an opaque 3840×2160 PNG using the requested view, with no substituted geometry.
- **SC-002**: All transferred vehicle faces and texture payloads match independent renderer checks; source/editor fingerprints remain unchanged.
- **SC-003**: Missing or unsupported inputs produce an actionable error and no misleading output; cancellation ends the job.
- **SC-004**: Available actual RAV4 and AMG assets pass transfer checks; at least one final 4K photo is visually reviewed. Relevant unit/API checks pass.

## Assumptions

- Local desktop server can launch an optional installed/portable Blender; remote deployments require their own renderer configuration.
- Final output is landscape; non-landscape preview must request landscape before submission, without silently cropping.
- GTA shaders have no exact Cycles counterpart. Supported current PBR bindings are transferred with disclosed shader translation; unsupported maps/effects stop export. No claim of GTA/FiveM pixel identity.
- A still captures one current emergency-light phase, not an ELS animation or a game-runtime verification.
