# Bug Assessment: Obstructed photo cameras and unbalanced rear lighting

- **Slug**: photoshooting-camera-visibility (generated for this report)
- **Created**: 2026-10-29
- **Source**: user report in chat
- **Verdict**: valid
- **Severity**: high — rear/quarter photographs are obscured by the photo room, with no vehicle data loss.

## Report

The user cannot see the vehicle from roughly half the Photoshooting camera angles because walls intervene. Every angle, especially rear views, should be usable. Improve the existing photographic look toward a more realistic result.

## Reproduction

1. Open Detail garage with a vehicle; choose Rear or Rear ¾, including portrait/square frames.
2. fitPhotoCamera considers only vehicle bounds and can position the camera behind back/side walls and their furniture.
3. Deterministic pre-fix raycast with a 2 × 2 × 5.6 vehicle envelope: Rear intersects tool_pegboard in all three aspects; Rear ¾ intersects cabinet_door/tall_tool_cabinet. Existing tests checked camera frustum containment, not foreground room occlusion.

## Suspected Code Paths

- src/three/photoStage.ts — fixed room with ungrouped solid cabinets, walls, ceiling and fixtures.
- src/three/photoStudio.ts — vehicle-only framing and shared 42-degree editor lens.
- src/three/photoLook.ts — no camera-dependent room visibility; lighting lacks a rear soft fill.
- src/three/offlinePhotoSnapshot.ts — all visible room geometry copied without camera visibility treatment.
- src/components/Viewport3D.tsx — live rendering, photo export and offline snapshot entry points.

## Root Cause

High confidence: single-sided wall planes alone cannot solve occlusion. Attached furniture and the ceiling remain solid foreground obstacles. Narrow frames move the camera farther outside the room. Rear lighting is weaker than front lighting and the strong high-contrast floor competes with the vehicle.

## Proposed Remediation

Explicitly group room walls with their authored fixtures/furniture. Add reversible camera-facing cutaways based on room section planes and the actual photographed subject. Apply consistently to live render, AO/reflection capture, PNG and synchronous offline snapshot collection; restore stage visibility even on failure, preserve a full-room environment probe. Do not alter vehicle geometry, UVs, textures or native assets.

Refine the existing photo look with a narrower photographic lens, balanced rear area light, restrained floor contrast/roughness/reflection and neutral shadows. Expose both side and quarter directions in the existing compact camera grid. Preserve the separate trusted Cycles path; do not call interactive PNG photoreal path tracing or silently substitute it for Cycles.

**Files likely to change**: src/three/photoStage.ts, photoStudio.ts, photoLook.ts, photoFloorReflection.ts, offlinePhotoSnapshot.ts; src/utils/photoStudio.ts; src/components/PhotoStudioPanel.tsx; photoStudio.test.ts, offlinePhotoSnapshot.test.ts; scripts/verify-photo-angles.ts; existing photo verification/docs as necessary. Viewport3D only if needed for consistent fallback/snapshot handling.

**Tests**: before/after foreground raycasts, all presets and landscape/square/portrait framing, both room backgrounds, 360-degree free orbit at low/normal/high elevations, camera threshold continuity, stage transform and visibility restoration on thrown draw; exact vehicle preservation; offline snapshot uses same cutaway without mutating live visibility. Actual imported RAV4 browser images from rear/both sides and PNG capture, idle settling and editor-camera restoration; lint, unit/API and existing Photoshooting regressions.

## Risks & Considerations

- Hide camera-side room construction only, never vehicle parts. A wall cutaway must include its furniture/LED casing, and not leave floating lamps.
- Recompute visibility per camera frame/capture, without persistent scene mutations or extra identical GPU frames. Keep reflection probe complete.
- Photo material polish remains temporary; source maps/alpha and ordinary lamps retain authored colors. No fake registration text or generated model detail.
- Cycles binary is not installed on this PC. Snapshot/reconstruction contracts can be checked, but do not claim a Blender render without running it.
- No dependencies, layout replacement, new controllers or generic redesign. No unresolved user requirements block this scoped correction.
