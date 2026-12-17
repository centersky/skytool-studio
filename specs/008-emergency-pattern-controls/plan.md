# Implementation Plan: Emergency pattern controls

**Date**: 2026-10-29 | **Spec**: [spec.md](spec.md)

## Summary

Extend existing inspection, playback and color export, retaining exact original assets. Add a pure bounded configuration module, offset-preserving META settings patches, existing-panel controls and asset-bound JSON saves. No parser geometry changes or new dependencies.

## Technical Context

- TypeScript, React 19, Three.js, Express, fflate; Node 24 on Windows.
- Storage: immutable original files, React drafts, downloadable configuration JSON.
- Tests: node:test, isolated API server, Playwright Edge/software WebGL, real RAV4 original files.
- Performance: local material changes; steady/off channels settle. Existing splitters unchanged.
- Scope: original nonrotating BPM-synchronized sirens with complete flash/intensity fields. ELS/scripts/rotation remain unsupported and visible.

## Constitution Check

Pass before and after design: originals immutable; no geometry/UV writer expansion; existing UI and splitters; explicit shared-user acknowledgement; independent reopening; bounded regressions and honest limitations. No agent subprocesses, publishing or issues. Ignore rules cover dependencies, SDKs, generated C# artifacts and secrets.

## Project Structure

- src/utils/emergencyConfiguration.ts: types, validation, phase masks, effective settings, persistence.
- src/utils/emergencyMeta.ts: capabilities/groups, existing-attribute patches, text audit/reparse.
- src/utils/emergencyLights.ts: optional configuration metadata and inspection marker.
- src/utils/emergencyPlayback.ts, src/three/emergencyPlayback.ts: timing, mute, brightness.
- src/components/EmergencyPatternControls.tsx, EmergencyLightsPanel.tsx: compact controls and limitations.
- src/App.tsx, src/components/Viewport3D.tsx: lifecycle, preview props, save/load, export guards.
- server/emergencyLights.ts, src/utils/emergencyLightsClient.ts: validated controls, settings-only export.
- tools/AssetExportCli/Program.cs: independent CodeWalker META reader. scripts/setup-asset-export.ps1 and start-local.ps1 coordinate emergency-controls-version marker 1 without changing protocol 2.
- scripts/verify-emergency-patterns.ts plus unit/API/browser regressions.

## Delivery Phases

1. Specification/design and regression contracts.
2. Inspection capabilities and pure settings model.
3. Preview and compact UI.
4. META export and saved configuration integration.
5. Validation, documentation and convergence.

## Validation

Run npm run lint, npm test, npm run test:api, real RAV4 original-META export verification, browser pattern/save/load/mute/idle checks and existing playback regression. Verify layout using existing splitter checks. Record actual evidence in validation.md; no FiveM/OpenIV/CodeWalker GUI claims.
