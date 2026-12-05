# Tasks: Photoshooting
Input: specs/004-photoshooting/{spec,plan,research,data-model}.md and contracts/photo-ui.md.

## Phase 1: Foundation
- [x] T001 Implement typed settings, exact dimensions/aspect fitting and capture bounds checks in src/utils/photoStudio.ts with focused tests in src/utils/photoStudio.test.ts (FR-006/007).

## Phase 2: User Story 1 - Reversible clean mode
- [x] T002 [US1] Add concealed mounted WorkspacePanel and fitted ViewportFrame in src/components/ResizablePanels.tsx; keep sizing/persistence compatible (FR-003/006/012).
- [x] T003 [US1] Replace workspace nav with Photoshooting; add controlled mode/panel, photo-only view props, local steady beacons and edit-shortcut guards in src/App.tsx and src/components/PhotoStudioPanel.tsx (FR-001/002/003/009/012).

## Phase 3: User Story 2 - Stage and framing
- [x] T004 [P] [US2] Build owned local garage/studio geometry and lights with disposal in src/three/photoStudio.ts; focused scene/resource tests in src/three/photoStudio.test.ts (FR-002/004/010).
- [x] T005 [US2] Implement actual visible-mesh bounds camera presets/detail and reversible camera state in src/three/photoStudio.ts and src/components/Viewport3D.tsx (FR-003/005).

## Phase 4: User Story 3 - Export and live beacons
- [x] T006 [US3] Add exact-sized capture with finally restoration, snapshot/PNG serialization and explicit GPU-limit errors in src/three/photoStudio.ts; test success/failure restoration (FR-006/007/010).
- [x] T007 [US3] Integrate view-only stage, diagnostic exclusion, photo capture requests and steady actual lights in src/components/Viewport3D.tsx; ensure bloom resize tracks renderer pixel ratio in src/three/emergencyBloom.ts (FR-008/009/011).

## Phase 5: Validation and delivery
- [x] T008 [US1] Add/run actual-asset photo browser regression in scripts/verify-photoshooting.ts and package.json for open/close/draft/layout/data preservation (FR-003/010/012).
- [x] T009 [US2] Verify garage/studio/presets/detail and actual HD/4K PNG composition, dimensions, lights and diagnostic exclusion on RAV4/AMG; record specs/004-photoshooting/validation.md (FR-004/005/006/007/008/009).
- [x] T010 Run lint/unit/API/layout checks; document docs/PHOTOSHOOTING.md and docs/PROJECT.md; verify portable project ZIP and audit convergence against artifacts (all FR/SC).

## Dependencies and execution
T001 -> T002/T003; T004 can be developed independently after T001; T003/T004 -> T005 -> T006 -> T007 -> T008/T009 -> T010. Independent test criteria are in spec/quickstart. No subagents required; only independent CLI checks may run concurrently. Deliver all three stories, not just the entry-button MVP.
