# Bug Fix: Runtime Slovak registrations and authored lamp colors

> Historical implementation. The user rejected the approximate registration appearance;
> generation and registration renderer masks were subsequently removed. The lamp fix remains.
> See [removal](../remove-generated-registration/assessment.md).

- **Slug**: vehicle-plate-and-light-preview (from assessment context)
- **Fixed**: 2026-10-26
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Recognized Slovak plates now receive one temporary AA123AA-style number per loaded vehicle.
Source plate artwork, native images, geometry, UVs and YTD entries remain unchanged.
Imported lamps sample their original atlas using neutral emission instead of the shared red demo color.

## Changes

| File | Change |
| --- | --- |
| src/utils/slovakPlate.ts | Conservative EU stars + SK glyph + Slovak shield recognition; random display registration |
| src/three/platePreview.ts | Actual UV topology, nearby artwork sample projection, font/paper composition, stable lifecycle and model-export restoration |
| src/three/textureMaterials.ts | Neutral emission modulated by the exact authored lamp atlas; source/custom/demo/emergency data preserved |
| src/components/Viewport3D.tsx | Apply/dispose preview fonts with current nodes and shading; strip from GLB export |
| src/three/offlinePhotoSnapshot.ts / src/utils/offlinePhoto.ts | Explicit runtime registration metadata and validation for final photography |
| tools/photo-render/render.py | Bound shader-layer priority using actual glyph triangles, without moving/adding vertices |
| scripts/verify-plate-lights.ts | Actual RAV4/AMG, front/rear, photo, new-import lifecycle and native-buffer checks |
| Focused tests, symbol-only fixture and workflow docs | Country negatives, resource ownership, source pixel preservation, export and lighting regressions |

## Deviations and discoveries

The initial transparent-ink font exposed the original dark placeholder field, so the temporary
composed font also samples the original nearby paper color. The rear body decal could cover
the glyphs: the registration pass now writes depth with a bounded bias in WebGL. Cycles
emulates its layer order using the exact original glyph triangles and near-coplanar shader
coverage; no vehicle vertices, normals, UVs or image bytes are altered. This required expanding
the assessment's offline touchpoint to the trusted renderer Python script.

The first browser harness checked the status filename while YTD was still importing. It now
waits for import, emergency inspection and dictionary decoding before assertions; production
import/worker behavior was unchanged.

## Verification performed during implementation

Focused tests passed; actual front/rear previews were visually reviewed. Front 4K Cycles
job ea8d21d7-8b0c-4210-8d65-38628e393e45 completed with registration RL814KC and neutral
headlights. Current Cycles registration-layer logic independently reconstructed the same actual
buffers and textures, then rendered a rear preview with readable matching registration.
Final automated check results and limitations are recorded in test.md.
