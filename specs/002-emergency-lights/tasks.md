# Tasks: Emergency Lights

**Input**: spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md.
**Tests**: Required by FR-010 and project constitution.

## Phase 1: Setup

- [x] T001 Record bounded specification, research and contracts in specs/002-emergency-lights/.
- [x] T002 Add preservation/binding regressions in src/utils/emergencyLights.test.ts and src/utils/emergencyMeta.test.ts.

## Phase 2: Foundation

- [x] T003 Add shared contracts, exact binding and color helpers in src/utils/emergencyLights.ts and emergencyMeta.ts.
- [x] T004 Extend independent descriptors/inventory in tools/AssetExportCli/EmergencyLightLayout.cs and Program.cs; coordinate markers in setup/start scripts.

## Phase 3: US1 Discovery

- [x] T005 [US1] Implement authoritative bounded inspection in server/emergencyLights.ts and route/locking in server.ts (FR-002,003,007,008).
- [x] T006 [US1] Add META import, automatic cancellable scans and scene reset in src/App.tsx and src/utils/emergencyLightsClient.ts (FR-009).
- [x] T007 [US1] Add compact resizable Emergency Lights panel/button with source/missing-file diagnostics in src/components/EmergencyLightsPanel.tsx and src/App.tsx (FR-001,003).

## Phase 4: US2 Color editing

- [x] T008 [US2] Implement direct/additive 3D light picking and reversible preview in src/components/Viewport3D.tsx and src/three/emergencyLights.ts (FR-004,005).
- [x] T009 [US2] Implement bulk apply/reset, shared acknowledgement and unsupported guards in src/components/EmergencyLightsPanel.tsx (FR-004,008).

## Phase 5: US3 Native save/export

- [x] T010 [US3] Implement server-replayed YFT byte-range colors, safe original YTD tint and lossless META patches with independent reopening in server/emergencyLights.ts (FR-005,006,007).
- [x] T011 [US3] Connect validated download and unsaved-state export guards in src/App.tsx and src/utils/emergencyLightsClient.ts (FR-006,009).
- [x] T012 [US3] Add API rejection regressions in tests/server.test.ts and real-vehicle verification in scripts/verify-emergency-lights.ts (FR-010).

## Phase 6: Validation and polish

- [x] T013 Run lint/unit/API, native round trips, browser and relevant layout checks; record exact results in specs/002-emergency-lights/validation.md.
- [x] T014 Document supported workflow and limits in docs/EMERGENCY-LIGHTS.md and docs/PROJECT.md; perform convergence review (FR-010).

## Dependencies and implementation strategy

T001 -> tests/contracts -> native descriptors -> inspection -> UI/discovery -> editing/export
-> actual-vehicle checks. US1 is independently useful for diagnostics; US2 depends on its
bindings, US3 reuses authoritative inspection. Independent test files can be authored
separately; work runs in this session per AGENTS.md. No publishing/issues/agent dispatch.
