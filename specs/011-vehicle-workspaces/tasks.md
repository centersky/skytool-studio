# Tasks: Vehicle Workspaces
## Phase 1: Setup
- [x] T001 Add workspace registry/legacy mapping in src/utils/studioWorkspace.ts and accessible navigation in src/components/StudioWorkspaceHeader.tsx (FR-001, FR-007).
## Phase 2: US1 - Workspace context and persistence
- [x] T002 [US1] Add UI-only workspace snapshots and mounted panel concealment in src/App.tsx (FR-002, FR-006).
- [x] T003 [US1] Contextualize left toolbar and combine persistent Outliner/Properties with Lights/Photoshoot in src/components/BlenderToolPanels.tsx (FR-003).
- [x] T004 [US1] Gate UV interactions, lighting previews and photo selection to visible workspace without clearing drafts/configuration in src/App.tsx (FR-002, FR-006).
## Phase 3: US2 - Application actions
- [x] T005 [US2] Place File import, top-right credits/account and bottom-right export in src/App.tsx and existing StudioCreditsButton (FR-004).
- [x] T006 [US2] Preserve menus/shortcuts and existing export/billing handlers; adapt affected scripts to navigation semantics (FR-004, FR-006).
## Phase 4: US3 - Layout
- [x] T007 [US3] Use existing ResizablePanels sizing/persistence and split UV view in src/App.tsx; keep narrow viewport usable (FR-005).
## Phase 5: Verification
- [x] T008 Add scripts/verify-workspaces.ts with state/export/keyboard/context/draft checks; update scripts/verify-panel-layout.ts and verify-studio-shell.ts (SC-001, SC-002).
- [x] T009 Run lint, unit/API, workspace/layout/credits browser checks; record specs/011-vehicle-workspaces/validation.md (SC-003).
- [x] T010 Update docs/PROJECT.md and docs/PANEL-LAYOUT.md; converge against requirements (FR-007).
## Dependencies
T001 -> T002 -> T003/T004 -> T005/T006/T007 -> T008/T009 -> T010. Independent reads/verification may run concurrently; implement within this session without other agents. No approvals/hooks registered.
