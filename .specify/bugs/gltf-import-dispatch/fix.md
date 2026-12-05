# Bug Fix: Validate glTF before scene replacement

- Slug: gltf-import-dispatch (continued from assessment)
- Fixed: 2026-10-25
- Assessment: ./assessment.md
- Status: applied

## Summary

App dispatches ordinary GLB/glTF to its actual lazy Three.js reader instead of the native
YFT parser. Validation completes before clearing the current scene; a WeakMap shares the
parsed result with the viewport to avoid reading/parsing it twice.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `src/three/gltfImport.ts` | Added | Cached, lazy static glTF reader; reject empty/animated/skinned/instanced input, invalid positions, transforms, indices and UVs before replacement. |
| `src/App.tsx` | Modified | Use validated geometry counts, cancellation check, standard scene reset and actual imported data. Remove unreachable extraction of native YTD textures from glTF. |
| `src/components/Viewport3D.tsx` | Modified | Reuse parsed scene, guard stale callbacks, apply world transforms once, preserve source UVs/normals, release replaced placeholder geometry. GLTFExporter is loaded only on export. |
| `scripts/verify-studio-shell.ts`, `package.json` | Added / modified | Isolated production browser checks: startup network, real 12-triangle cube GLB, explicit ordinary 1-triangle glTF fixture import/export, rejection preserving scene, panels/XML. |

## Tests Added or Updated

Production browser regression exercises the actual lazy chunks and downloads, not a
mock parser. The triangle fixture is explicitly ordinary glTF test data, never a GTA
vehicle/template. Existing native, UV, wheel, texture and export tests remain unchanged.

## Local Verification

Type-check, 136 tests and 12 API/build tests passed. Production browser verifies deferred
loading, successful export/import and rejected input preservation with no page errors.
Complete evidence is in test.md.

## Deviations from Assessment

Static glTF uses the existing normalized paint-preview path, with actual source UVs and
transforms. It does not promise full glTF material/animation import or native RAGE files.
The native parser, uploaded YFT/YTD workers and all native writers are unchanged.

## Follow-ups

Full glTF materials, skeletons, animation and instancing remain separate unsupported work.
This maintenance does not enable their export as native vehicle data.
