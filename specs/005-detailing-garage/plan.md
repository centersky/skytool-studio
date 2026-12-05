# Implementation Plan: Realistic Detailing Garage
**Feature**: 005-detailing-garage | **Spec**: [spec.md](spec.md)
## Summary
Extend existing Photoshooting: reference-inspired navigable detailing bay, actual environment reflections, reversible photo-only polished paint/glass, studio lighting/shadows and budgeted supersampling for exact 4K output. No native pipeline changes.
## Technical Context
Existing React/TypeScript/Three.js 0.186/Express, Node 22.12+/24, npm; no new dependencies. Reuse stage lifecycle and original room environment on exit. Local generated geometry and deterministic texture maps; reference photos stay local. Owned PMREM 512 environment captured from the stage only, never the vehicle. Photo paint/glass materials are temporary draw-scoped clones; exact texture maps/UVs/pixels/alpha are retained. Existing lights temporarily hidden, dedicated neutral stage area/key lights and 2048 shadow. Supersample only within GPU and 16M pixel budget, output dimensions unchanged.
## Constitution Check
All five principles pass: authored native/UV data unchanged; familiar compact UI; bounded feature; real-asset validation; portable archive without private reference photos. No branch or agents required. No renderer.compile after PMREM disposal.
## Phase 0 Research
See research.md. All technical decisions resolved from installed sources and primary docs.
## Phase 1 Design
See data-model.md, contracts/photo-quality.md, quickstart.md. Stage and look own resources with try/finally restoration. Refresh environment only when stage/lighting changes. No continuous idle reflections.
## Project Structure
src/three/photoStage.ts: stage architecture, tile/wall texture generation, geometry ownership and lighting.
src/three/photoLook.ts: PMREM ownership, reversible surfaces/lights/environment and shadows.
src/three/photoStudio.ts: existing camera/helper/capture orchestration, re-export stage, supersampled PNG.
src/utils/photoStudio.ts: bounded internal render dimensions.
src/components/Viewport3D.tsx: lifecycle integration with existing draw/capture.
scripts/verify-photoshooting.ts: extend actual-asset checks and retain old tests.
Focused tests in src/three/photoStudio.test.ts and src/utils/photoStudio.test.ts. docs/PHOTOSHOOTING.md and feature validation record.
## Complexity Tracking
No constitutional exceptions, server APIs, external assets, native modifications or framework changes.
