# Tasks: Advanced UV Template Editing

## Foundation and native proof

- [x] T001 Audit existing import, template, native export and pinned CodeWalker structures; record research.md.
- [x] T002 Define shared validated operation/inspection types in src/utils/advancedUv.ts.
- [x] T003 Add read-only component/buffer/material descriptors in tools/AssetExportCli/NativeModelLayout.cs.
- [x] T004 Implement native UV/material patch and independent reopening in server/nativeUv.ts.
- [x] T005 Prove actual AMG bumper remap without changing unrelated resource bytes; keep local proof report.

## US1 — existing surface editing

- [x] T006 Add bounded inspect/apply endpoint in server/advancedUvApi.ts and server.ts.
- [x] T007 Add VisualUvEditor.tsx and advancedUvClient.ts with visual selection, exact affected parts and unsupported reasons (supersedes numeric component/coordinate dialog).
- [x] T008 Integrate opt-in action, original session, modified-YFT preview and revert in App.tsx/UvMapStudio.tsx.

## US2 — modified package export

- [x] T009 Replay operations authoritatively in server/readyToPaintExport.ts, preserving full original YTD inventory.
- [x] T010 Label constrained native-edit mode truthfully in ReadyToPaintExportDialog.tsx and preserve legacy mode A.
- [x] T011 Coordinate native inspector setup/version checks and update domain documentation.

## Validation and delivery

- [x] T012 Add operation/occupancy/unsupported-edit regressions and multiple actual model round trips.
- [x] T013 Verify browser apply/template/3D/revert/export and original asset preservation.
- [x] T014 Run lint, regression/API/build checks, update validation/convergence evidence and project ZIP.

Dependencies: T001–T005 precede enabled UI/export. T006 precedes T007–T008. T009–T011 precede complete export verification.
Independent reads and test commands may be batched; no additional agents or agent CLI dispatch is needed.

## Visual editing revision

- [x] T015 Carry exact native triangle/vertex provenance through parser filtering, winding correction, bone splits and merges (FR-011).
- [x] T016 Add 3D/2D selection, exact island highlighting and mouse move/rotate/scale with direct GPU UV preview/cancel (FR-010).
- [x] T017 Patch only selected native island vertices; reject shared-vertex seam splits and unsupported tangent changes (FR-011).
- [x] T018 Verify visual selection/drag/cancel/save/export in the browser and update delivery evidence.
