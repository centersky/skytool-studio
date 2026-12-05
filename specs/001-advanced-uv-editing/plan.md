# Implementation Plan: Advanced UV Template Editing

**Date**: 2026-10-24 | **Spec**: spec.md | **Branch**: no Git branch required

## Summary

Implement a constrained real RSC7 writer for existing native UV attributes and existing
compatible paint assignments. Keep every unrelated resource byte and logical pointer intact.
Reopen modified models through CodeWalker before preview or export. Offer explicit native
3D/2D island selection and mouse transforms in an inline Edit Template mode. Replay edits
from originals on the server for authoritative final export; never trust preview-only geometry.

## Technical Context

React/TypeScript + Three.js, Express, fflate, existing .NET 8 CodeWalker reader/YTD writer.
No new npm dependency. Native descriptor extraction is read-only in NativeModelLayout.cs;
the bounded patch writer is server/nativeUv.ts. Existing mode A stays intact. Native bytes
remain in memory during a request and isolated temporary tool jobs are removed afterwards.

## Constitution Check

- Preserve original assets and all unaffected bytes: mandatory pre-export proof.
- Native writer enabled only after independent proof: actual AMG bumper UV/material edit
  reopened successfully, with identical hashes for all bytes outside approved ranges.
- Preserve original template/UI by putting advanced operations behind explicit opt-in.
- General topology creation, new UV attributes and shader cloning remain unsupported and
  must be reported rather than advertised. Missing base/hi files are never fabricated.
- Keep browser/API tests, worker import, cancellation and exact texture targets.
- No automatic unwrap/repacking of existing islands; destination must be free of actual
  authored triangles. User explicitly chooses the new surface projection/placement.

## Project Structure

- `src/utils/advancedUv.ts`: shared operation/inspection contracts and validation.
- `server/nativeAssetTool.ts`: shared isolated CodeWalker process runner.
- `server/nativeUv.ts`: inspect, patch and independently validate native resources.
- `server/advancedUvApi.ts`, `server.ts`: bounded ZIP request endpoint.
- `server/readyToPaintExport.ts`: authoritative edit replay and native export report.
- `tools/AssetExportCli/NativeModelLayout.cs`: actual component/buffer/material addresses.
- `src/components/VisualUvEditor.tsx`, `src/utils/visualUv.ts`, `src/utils/advancedUvClient.ts`: visual opt-in editing, affine transforms, precise native face selection and live GPU preview.
- `rsc7BinaryParser.ts`, `yftMeshParser.ts`: native face/vertex provenance through all mesh transformations.
- `Viewport3D.tsx`: raycast selection, exact selection overlay, direct UV buffer updates and draft restore.
- `src/App.tsx`: immutable original session, preview from modified YFT, restore and export.
- `src/components/UvMapStudio.tsx`, `ReadyToPaintExportDialog.tsx`: entry point and truthful mode.

## Validation

Unit tests for operation validation, native triangle/region occupancy and failed edits.
Actual AMG and RAV4 model patch/reopen, native bytes outside approved ranges unchanged,
CodeWalker UV hashes/material assignment matched, source geometry/skeleton inventories
unchanged. Test complete YTD export and untouched texture preservation, then browser
inspection/apply/template/3D/revert/export flow. Run required lint/test/API/build checks.

## Constraints and Limits

A native component can span several bone parts. UI must list actual users and never promise
independent per-bone edits if splitting is required. Half2 UV quantization is native and
must be reflected by reopening before template/preview. Existing mirrored UVs stay shared.
Use the actual model pair only; external OpenIV/CodeWalker GUI/FiveM checks stay not-run until
performed. No generic fallback is introduced for unsupported formats or declarations.

Visual transforms patch selected existing native vertices, preserving material references.
Shared native vertices with unselected faces require a seam split and are rejected. Rotation
of normal-mapped islands requires unavailable tangent regeneration and is rejected. Multiple
saved operations replay in order, including native quantization. ZIP manifests are bounded
at 4 MiB with 128 operations and a combined 400,000-face selection budget.
