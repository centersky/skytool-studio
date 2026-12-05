# Tasks: Luxury Photo Rendering
## Phase 1: Audit
- [x] T001 Inspect reference/current implementation and source preservation constraints; record spec/design under specs/006-luxury-photo-rendering.
## Phase 2: User Story 1
- [x] T002 [US1] Update src/three/photoStage.ts with three connected wall diamonds, PBR floor maps/coating, bevelled cabinets and under-cabinet light; fit a lower reference composition in src/three/photoStudio.ts (FR-001).
- [x] T003 [US1] Add owned perspective floor reflection and Fresnel/roughness floor shader in src/three/photoFloorReflection.ts; integrate photoLook lifecycle (FR-002/005/007).
## Phase 3: User Story 2
- [x] T004 [US2] Add depth/normal GTAO and reversible indirect-light PBR shading in src/three/photoOcclusion.ts, preserving transparent/emissive geometry (FR-003/005/007).
- [x] T005 [US2] Integrate effects, fixture glow/exposure and natural protected surface rendering in src/three/photoLook.ts, src/three/emergencyBloom.ts and src/components/Viewport3D.tsx (FR-004/005/006).
- [x] T006 [US2] Add focused shader/ownership/state regressions in src/three/photoStudio.test.ts; extend scripts/verify-photoshooting.ts for actual AO/reflection draws, source/exposure restoration and reference captures (FR-002..007).
## Phase 4: Delivery
- [x] T007 Run and visually inspect real RAV4/AMG 4K/rear/detail/beacon workflow; measure effects and source preservation; record specs/006-luxury-photo-rendering/validation.md (FR-008/SC-001..004).
- [x] T008 Run lint/unit/API checks, update docs/PHOTOSHOOTING.md and docs/PROJECT.md, audit convergence and verify/copy portable ZIP and Desktop photos (FR-006..008).
## Dependencies
T001 -> T002 -> T003 -> T004 -> T005 -> T006 -> T007 -> T008. Existing photo UI/capture/import remain unchanged. Independent CLI checks may overlap; no agents. Finish both stories, not just the stage MVP.
