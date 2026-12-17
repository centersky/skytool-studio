# Implementation Plan: Photoshooting
**Feature**: 004-photoshooting | **Date**: 2026-10-25 | **Spec**: [spec.md](spec.md)

## Summary
Replace the workspace strip with a single reversible Photoshooting mode. Reuse the existing real Three.js scene, imported data and emergency controller. Add local garage/studio scenery, compact controls, aspect-fitted viewport and exact high-resolution PNG capture. No native writer/parser changes.

## Technical Context
- TypeScript, React 19, installed Three.js 0.186, Tailwind/Lucide, existing Express/Vite.
- Storage: transient photo state; existing layout keys remain compatible.
- Tests: Node/tsx focused pure logic and scene helpers; Playwright Edge on actual RAV4/AMG; lint/API/layout.
- Platform: existing browser/Windows workflow, Node 22.12+/24.
- Constraints: offline scenery; exact RGBA/native buffers untouched; no warm renderer.compile after PMREM disposal; idle demand rendering.
- Scope: one mode, two scene backgrounds, camera/detail presets, aspect/HD/4K PNG, temporary steady beacons.

## Constitution Check
Asset/source/UV fidelity: PASS, view-only helpers and actual emitter mappings. Existing architecture/UI: PASS, WorkspacePanel/central sizing and mounted hidden panels. Validation: PASS, real asset capture/fingerprint tests required. Bounded workflow: PASS, feature artifacts and no dependency/native writer changes. Rechecked after design: no violations.

## Phase 0 Research
Completed in research.md against current code and installed Three.js sources. No unresolved choices. Research performed locally in this agent as required by project instructions; no delegated processes.

## Phase 1 Design
See data-model.md and contracts/photo-ui.md. Opaque PNG avoids unrequested transparent-bloom compositing changes. Existing RoomEnvironment reflection stays neutral; real garage geometry and extra neutral lights create the stage. Preview frame uses existing ResizeObserver/sizing infrastructure. Capture resizes renderer at pixel ratio 1, draws actual scene with its existing bloom, copies pixels to a dedicated canvas, restores in finally, then encodes PNG.

## Project Structure
- src/utils/photoStudio.ts: settings/dimensions/frame pure logic.
- src/components/PhotoStudioPanel.tsx: compact photo controls.
- src/components/ResizablePanels.tsx: concealed mounted panels and fitted viewport frame.
- src/three/photoStudio.ts: owned stage geometry/lights, view-only state/camera helpers and capture.
- src/components/Viewport3D.tsx: same scene/controller integration and capture requests.
- src/App.tsx: mode, temporary lights, UI/shortcut gating and old-strip removal.
- src/three/emergencyBloom.ts: resize respecting current renderer pixel ratio.
- scripts/verify-photoshooting.ts: actual asset photo/capture/restore checks.

## Implementation Order
Settings/scene helpers -> panel/frame -> app/viewport integration -> unit/browser/layout validation -> docs/archive -> convergence.

## Complexity Tracking
No constitutional exceptions. No new framework, remote assets or server API.
