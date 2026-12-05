# Implementation Plan: Offline photography

## Technical Context

Keep React/Three/Express and existing preview. Add an explicit versioned ZIP snapshot of actual visible Three mesh buffers, PBR material properties, sampler-selected UVs, lossless PNG textures, camera and stage. Blender 4.5 LTS Python reconstructs each mesh exactly once, independently checks arrays/images and renders Cycles. No GLB exporter material approximation, YFT writer or native conversion fallback. Runtime dependencies unchanged.

## Constitution Check

All five principles pass: immutable native data; exact actual UV/map bindings; same compact panel; focused fidelity/API/real-asset checks; portable source/setup without binaries. The bridge translates supported current preview PBR materials, not all RAGE shaders; report source shaders and this limitation. Fail unsupported buffers/maps instead of substitution. No agents or approval gates.

## Structure and Phases

1. `src/utils/offlinePhoto.ts`: bounded snapshot types/validation; `src/three/offlinePhotoSnapshot.ts`: immutable buffer/material/image extraction and hashes.
2. `server/offlinePhoto.ts`: capabilities, bounded raw ZIP acceptance, single-job process lifecycle, status/cancel/download, safe artifact retention; register in `server.ts`.
3. `tools/photo-render/render.py`: exact array reconstruction, UV/image/face/material verification, Cycles garage lighting/camera, independent report, PNG. Reuse exported actual `photoStage` geometry; stage-only material refinements and physical emitters.
4. `src/components/PhotoStudioPanel.tsx`, `Viewport3D.tsx`, `App.tsx`, `src/utils/offlinePhotoClient.ts`: distinct button, progress/cancel/download; capture a synchronous immutable snapshot before encoding/upload, keep preview/drafts available.
5. `scripts/setup-photo-render.ps1`: optional official checksum-verified portable Blender; `scripts/verify-offline-photo.ts`: actual-asset transfer and render checks; unit/API tests.
6. Docs/report/source package. No dependencies/locks/native files changed.

## Decisions and Limits

Use explicit little-endian Float32/Uint32 buffers and PNG entries, per-resource SHA256 plus independent reconstructed array/pixel checks. Retain mesh local data and world matrix; Blender uses a root rotation from Three Y-up to Blender Z-up. UV sampler matrix and flipY are translated in nodes, not by altering source UVs. Stage instances expand only for actual fixtures; vehicle instancing/skinning/morphs/custom shaders unsupported. Render uses fixed 4K, adaptive sampling up to 256, denoising, 12 bounces and AgX; prefer OptiX/CUDA with CPU available. Shallow DOF must not hide logos: f/8, focused on vehicle. Live light state is frozen in snapshot; real emitter meshes illuminate, diagnostic sprites/point markers excluded.

Jobs validate archive sizes/paths/counts before extraction, never run uploaded Python/blend files, one active child, timeout/cancel and bounded retained artifacts under ignored `.local/photo-renders`. Only fixed trusted render script executes. Error status never serves a partial PNG. Localhost default remains.

## Validation

Node focused malformed archive/buffer/UV/hash/duplicate/path/unsupported cases, mirror transform and restoration tests. API missing renderer/invalid ZIP/status/cancellation contracts. Browser actual RAV4 and AMG snapshots compare originals and independently validate in Blender; final 4K PNG visually reviewed. Run lint, tests, API build, package ZIP. Independently distinguish bridge checks from source YFT completeness and GTA/runtime shader equivalence.
