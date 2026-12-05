# Tasks: Realistic Detailing Garage
Input: spec.md, plan.md, research.md, data-model.md and contracts/photo-quality.md.
## Phase 1: Setup
- [x] T001 Inspect all three references and current photo/render pipeline; record bounded spec/design under specs/005-detailing-garage.
## Phase 2: User Story 1 - Detailing bay
- [x] T002 [US1] Build shared/instanced honeycomb and diamond fixtures, room architecture, floor/masonry textures and workshop furniture with owned disposal in src/three/photoStage.ts; re-export from src/three/photoStudio.ts (FR-001/007).
- [x] T003 [US1] Add focused stage/resource/reference-feature tests in src/three/photoStudio.test.ts (FR-001/007).
## Phase 3: User Story 2 - Vehicle rendering and output
- [x] T004 [US2] Implement stage-only PMREM, temporary eligible paint/glass clones and neutral dedicated photo lights/shadows in src/three/photoLook.ts; integrate try/finally draw and stage lifecycle in src/components/Viewport3D.tsx (FR-002/003/005/006/007).
- [x] T005 [US2] Add GPU/budget-bounded internal render dimensions and exact high-quality downsample in src/utils/photoStudio.ts and src/three/photoStudio.ts; focused capture/surface restoration tests in their existing test files (FR-003/004/005/007).
## Phase 4: Validation and delivery
- [x] T006 Extend/run scripts/verify-photoshooting.ts on actual RAV4/AMG: reflect actual fixtures, real 4K/detail/beacons, source/material/environment fingerprints, failure restoration, idle and resource cleanup (FR-002..008).
- [x] T007 Visually compare real captures to references; tune stage/look without changing source data; record specs/005-detailing-garage/validation.md (SC-001..004).
- [x] T008 Run lint/unit/API checks, preserve existing workflows, update docs/PHOTOSHOOTING.md and docs/PROJECT.md, audit convergence and hash-verify/copy project ZIP (FR-005..008).
## Dependencies and strategy
T001 -> T002 -> T003 -> T004 -> T005 -> T006/T007 -> T008. Stage gives independently reviewable US1; complete US2 in this session. Independent CLI checks may run concurrently; no agents. No feature scope is deferred as an MVP.
