# Tasks: Offline automotive photography

## Phase 1: Setup
- [x] T001 Audit existing photo/export paths and record spec/design in specs/007-offline-photo-render/ (FR-001..008).
- [x] T002 Provide optional checksum-verified Blender setup in scripts/setup-photo-render.ps1 and SETUP-PHOTO-RENDER.cmd and document configuration (FR-002,008).

## Phase 2: Foundation
- [x] T003 Add snapshot validation/fidelity regression tests in src/utils/offlinePhoto.test.ts and src/three/offlinePhotoSnapshot.test.ts (FR-003,004,006,007).
- [x] T004 Implement bounded protocol in src/utils/offlinePhoto.ts and exact browser snapshot in src/three/offlinePhotoSnapshot.ts (FR-003,004,006).

## Phase 3: US1 - Final photo
- [x] T005 [US1] Implement trusted Cycles geometry/material/garage builder and independent audit in tools/photo-render/render.py (FR-002..006).
- [x] T006 [US1] Add isolated local render jobs/capabilities/artifacts in server/offlinePhoto.ts and server.ts (FR-002,006,007).
- [x] T007 [US1] Add separate button, current-camera snapshot and download flow in src/components/PhotoStudioPanel.tsx, src/components/Viewport3D.tsx, src/App.tsx and src/utils/offlinePhotoClient.ts (FR-001,004,008).

## Phase 4: US2 - Reversible operation
- [x] T008 [US2] Test and implement failure/cancel/status/cleanup and explicit unsupported conversion in tests/server.test.ts and render client/server (FR-006..008).
- [x] T009 [US2] Independently verify actual RAV4 and AMG transfers, source preservation and final 4K photo in scripts/verify-offline-photo.ts and specs/007-offline-photo-render/validation.md (SC-001..004).

## Phase 5: Completion
- [x] T010 Run lint/unit/API checks, document renderer/fidelity limits in docs/PHOTOSHOOTING.md and docs/PROJECT.md, audit convergence and refresh portable ZIP (FR-008).

## Dependencies and execution
T001 -> T002/T003 -> T004 -> T005 -> T006 -> T007 -> T008 -> T009 -> T010. Setup and independent test inspection may overlap; no agents. Deliver both stories. Reuse existing stage/preview; do not recreate completed feature 006.
