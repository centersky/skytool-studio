# Implementation Plan: Emergency Lights

**Branch**: `002-emergency-lights` (no Git) | **Date**: 2026-10-24 | **Spec**: [spec.md](spec.md)

## Summary

Add a resizable light editor backed by independent native inspection and a bounded color
writer. Keep original files immutable and replay edits server-side. Preserve the existing
Ready-to-Paint pipeline; lighting has its own validated export and blocks unsafe combinations
with unsaved livery/geometry/UV work.

## Technical Context

TypeScript, React 19, Three.js, Express, fflate, Node 24 and the existing .NET 8
CodeWalker.Core adapter. No new dependencies. Windows-local web editor. Original imports
remain in the worker; native inspection/writes use the separate process. Pure color helpers
are shared between preview and export. No repeating idle frames.

## Constitution Check

Pre-design and post-design: PASS. A separate bounded YFT writer edits verified existing RGB
fields only, checks all decompressed bytes outside approved ranges and independently reopens.
No YftFile.Save, geometry/UV/reference allocation, generic Mode B or fabricated companions.
Preserve original dictionaries and unrelated payloads. Disclose shared edits. Do not claim
FiveM runtime validation. Research stays in this session per AGENTS.md (no template agents).

## Project Structure

- `src/utils/emergencyLights.ts`, `emergencyMeta.ts`, `emergencyLightsClient.ts`: contracts,
  lossless bounded XML analysis, shared color logic, cancellable request client.
- `src/components/EmergencyLightsPanel.tsx`, `src/App.tsx`: resizable UI, automatic scans,
  metadata import, scene lifecycle, bulk edit/reset/export.
- `src/three/emergencyLights.ts`, `src/components/Viewport3D.tsx`: reversible per-mesh preview
  and direct/additive 3D picking.
- `server/emergencyLights.ts`, `server.ts`: bounded unpacking, authoritative inspection,
  native byte allowlist, dictionary ownership and reopened export; shared native-operation lock.
- `tools/AssetExportCli/EmergencyLightLayout.cs`, `Program.cs`: read-only descriptors and
  dictionary inventory; setup/start scripts coordinate emergency inspector marker.
- Focused unit/API tests, `scripts/verify-emergency-lights.ts`, browser/layout verification,
  `docs/EMERGENCY-LIGHTS.md` and `docs/PROJECT.md` limitations.

## Phases

1. Preservation tests, shared contracts and metadata binding.
2. Native descriptor extension, server scanning and bounded native/texture/META writers.
3. Import/session integration, compact UI, 3D selection and matching color preview.
4. Required checks, actual-vehicle round trips, browser/layout checks and convergence.

## Complexity Tracking

No constitution exceptions. No new framework or generic native serialization.
