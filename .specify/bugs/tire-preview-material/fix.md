# Bug Fix: Imported tire materials and wheel display

- Slug: tire-preview-material (continued from assessment)
- Fixed: 2026-10-25
- Assessment: ./assessment.md
- Status: applied

## Summary

Wheel instancing retains each source mesh rather than merging tire and rim buffers into
one alloy material. Explicit tire diffuse references survive utility filtering; missing
external tire textures use existing dark rough rubber. Normal/Hidden controls complete
wheel assemblies in preview without changing native archives or per-part visibility.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `src/utils/yftMeshParser.ts` | Modified | Shared mesh-to-part conversion for wheels/body; retain shader, sampler, UV flags/channels, index buffers and provenance. Mirror winding via copied indices, never detach UVs from positions. Standalone wheels keep metadata too. |
| `src/utils/rsc7BinaryParser.ts` | Modified | Keep actual vehicle_tire diffuse1 sampler even if its exact external texture is categorized as utility. Other utility and livery rules unchanged. |
| `src/three/vehicleBuilder.ts` | Modified | Preview-only wheel visibility passed through kinematics; preserve hidden authored parts, steering wheel and idle behavior. |
| `src/components/Viewport3D.tsx`, `src/App.tsx` | Modified | Compact Wheels Normal/Hidden control; ephemeral display state. |
| `src/utils/vehicleWheels.test.ts`, `src/three/textureMaterials.test.ts` | Added / modified | Indexed UV-safe mirroring, distinct bindings, native provenance, rubber fallback, supplied pixels, hide/restore without part edits. |
| `scripts/verify-vehicle-models.ts` | Modified | Audit all four source wheel instances, materials, indices, UV0/UV1 and provenance in addition to source triangles/body. |
| `scripts/verify-wheel-preview.ts`, `package.json` | Added / modified | Actual asset browser regression and Normal/Hidden screenshots. |
| `docs/PROJECT.md` | Modified | Behavior and existing placement limitations. |

## Tests Added or Updated

Three focused regressions plus actual-asset wheel metadata/index verification. The material
fallback already existed; no arbitrary black tint is added over authored diffuse images.

## Local Verification

Type-check and 136 tests passed. API/build: 12 passed. Actual source model audit passed
RAV4 (416,006 triangles, 8 wheel instances) and AMG (253,810, 8 wheel instances).
CodeWalker independently confirmed RAV4 `vehicle_generic_tyrewallblack` DiffuseSampler;
the repaired parser and all its instances now retain that exact reference.
Browser results and screenshots are recorded in test.md after completion.

## Deviations from Assessment

Kept instancing in its existing helper instead of creating a separate module: its bounds
and placement are unchanged, and the metadata fix is small enough to remain nearby.
No new texture or model data was generated. Wheels sharing a source mesh cannot promise
separate rubber-only hiding, so the control explicitly hides whole detected assemblies.

## Follow-ups

Original four-corner placement and generic fallback photometry are not a general native
wheel shader/game implementation. More-than-four-wheel layouts require separate work.
