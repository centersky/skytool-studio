# Tasks: Emergency pattern controls

## Phase 1: Setup
- [x] T001 Record scoped spec/design/contracts and constitution gates in specs/008-emergency-pattern-controls/.

## Phase 2: Foundation
- [x] T002 Add strict controls/saved JSON validation and phase/effective-setting helpers in src/utils/emergencyConfiguration.ts; cover unsigned masks, limits and atomic rejection in src/utils/emergencyConfiguration.test.ts.

## Phase 3: US1 — Actual detection and capability
Independent test: original META identifies groups and unsupported controllers without changing originals.
- [x] T003 [US1] Add original groups, timing support reasons and complete-field validation in src/utils/emergencyMeta.ts and src/utils/emergencyLights.ts; regress in src/utils/emergencyMeta.test.ts.
- [x] T004 [US1] Expose group selection, capability reasons and missing/shared geometry warnings in src/components/EmergencyLightsPanel.tsx.

## Phase 4: US2 — Flash controls
Independent test: phase, brightness and disabling change real emitter materials; stopped/steady settles.
- [x] T005 [US2] Integrate effective controls into src/utils/emergencyPlayback.ts and src/three/emergencyPlayback.ts; regress mute/phase/brightness in their tests.
- [x] T006 [US2] Add simple pattern/custom 32-step/phase/group mute/tempo controls in src/components/EmergencyPatternControls.tsx and EmergencyLightsPanel.tsx.
- [x] T007 [US2] Coordinate controls/reset/import lifecycle and preview props in src/App.tsx and src/components/Viewport3D.tsx without rebuilding geometry.

## Phase 5: US3 — Persistence and native export
Independent test: saved config restores exact drafts; settings-only export changes only original approved META tokens.
- [x] T008 [US3] Patch/audit/reparse bounded existing META attributes and reject unsupported/shared changes in src/utils/emergencyMeta.ts; add preservation/rejection regressions.
- [x] T009 [US3] Validate controls and support settings-only exports/report through src/utils/emergencyLightsClient.ts and server/emergencyLights.ts; independently inspect META in tools/AssetExportCli/Program.cs with coordinated scripts/setup-asset-export.ps1 and scripts/start-local.ps1 marker; cover malformed API controls in tests/server.test.ts.
- [x] T010 [US3] Add bounded asset-bound save/load and export guards in src/App.tsx; keep acknowledgement session-only.

## Phase 6: Validation and polish
- [x] T011 Add and execute actual RAV4 original META/native reopen and browser controls/save/load/mute/export checks in scripts/verify-emergency-patterns.ts and scripts/verify-emergency-patterns-browser.ts.
- [x] T012 Run lint/unit/API, existing playback and layout checks; document actual evidence and support limits in docs/EMERGENCY-LIGHTS.md, docs/PROJECT.md and specs/008-emergency-pattern-controls/validation.md.
- [x] T013 Assess final code against spec/plan/tasks with speckit-converge and finish remaining work in specs/008-emergency-pattern-controls/tasks.md.

## Dependencies and execution
T001 → T002 → T003 → T004/T005 → T006/T007 → T008/T009/T010 → T011 → T012 → T013.
Independent work opportunities after contracts: pure timing tests vs UI controls; META preservation tests vs browser fixtures. Execute within this session; no sub-agents required. MVP is US1; continue all authorized stories before completion.
