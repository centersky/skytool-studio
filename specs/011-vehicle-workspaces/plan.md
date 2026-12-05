# Implementation Plan: Vehicle Workspaces
**Date**: 2026-10-30 | **Spec**: [spec.md](spec.md)
## Summary
Reorganize existing React panels; keep App ownership, one mounted viewport and all backend/asset logic. Add six public workspaces with per-workspace UI preferences, compatible legacy adapters and context filtering.
## Technical Context
Existing React/TypeScript/Three.js/Tailwind/Lucide. No dependencies. App coordinates scene; existing ResizablePanels owns sizing and stored keys. Existing UV/AI/native/photo components stay mounted when concealed.
## Constitution Check
All five principles pass before/after design: presentation changes only, exact geometry/UV preserved, established styling, focused browser/state/layout validation, bounded docs. No native/parser/payment changes or extra agents.
## Source Structure
src/utils/studioWorkspace.ts: workspace configuration and legacy mapping.
src/components/StudioWorkspaceHeader.tsx: accessible six-tab navigation and account area.
src/App.tsx: presentation state, context visibility, File import, bottom export, existing handlers.
src/components/BlenderToolPanels.tsx: contextual toolbar/properties; reusable right dock with persistent Outliner and custom Lights/Photoshoot content.
src/components/ResizablePanels.tsx: shared sizing defaults/limits remain compatible.
scripts/verify-workspaces.ts and affected UI checks: transitions, state, keyboard, exports and layout.
## Design
Model default; Livery shows existing AI/layer tools with optional UV split; UV Editor shows exact template/draft editor beside 3D; Materials shows shader/texture/world/render properties; Lights/Photoshoot show their existing panels below the shared Outliner. Keep hidden panels mounted to preserve drafts/jobs. Saved per-workspace UI preferences cover interaction mode, gizmo, properties and selected tools, never geometry/history. Preserve the non-photo selection on return; photo selection stays separate. Prevent leaving only during short screenshot capture; offline jobs continue. Keep original legacy internal identifiers for compatible callbacks. Existing shortcuts act on visible workspace; no model mutation on tab selection. New File/menu/account/primary export placements reuse handlers. Retain secondary File export aliases where existing workflows depend on them.
## Validation
Lint, unit/API checks; new browser journey exports fixture before/after all tabs and validates topology, UV bytes and property edits. Verify draft persistence using an available real vehicle if present. Existing layout checks adapted to contextual tabs and workspace transitions; verify credit UI and photo state behavior. No unsupported native runtime claim.
