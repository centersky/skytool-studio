# Tasks: Emergency Lights Live Preview

## Setup and foundation
- [x] T001 Audit new desktop project, stop old server and install/start the new local tooling.
- [x] T002 Add validated read-only timing metadata and deterministic clock in src/utils/emergencyPlayback.ts and emergencyMeta.ts.

## US1 — Live visual preview
- [x] T003 [US1] Implement real-emitter playback controller in src/three/emergencyPlayback.ts.
- [x] T004 [US1] Add preview controls and demand-render updates in EmergencyLightsPanel.tsx, Viewport3D.tsx and App.tsx.

## US2 — Preservation and lifecycle
- [x] T005 [US2] Restore materials, clean preview resources, stop across resets and exclude transient effects from GLB export.
- [x] T006 [US2] Add timing and lifecycle regressions plus an actual-vehicle browser verification script.

## Validation and delivery
- [x] T007 Run lint, tests, API/build and browser checks; update domain docs and record validation/convergence.
- [x] T008 Refresh portable source ZIP and verify desktop copy hashes.

Dependencies: T002 before T003; T003 before T004–T006; validation follows implementation.
Independent reads/checks can run together; no additional agents are needed.
