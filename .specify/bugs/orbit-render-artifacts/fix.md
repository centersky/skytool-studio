# Bug Fix: Stable native glass, light masks and GPU startup

- Slug: orbit-render-artifacts (continued from assessment)
- Fixed: 2026-10-25
- Assessment: ./assessment.md
- Status: applied

## Summary

Remove the premature shader compile that queried deleted PMREM/environment programs on
ANGLE/D3D11. Imported native thin glass now uses one alpha pass with its actual texture,
instead of physical-volume refraction, and no opaque shadow silhouette. Explicit light/
housing shader masks discard invisible texels without rewriting source texture pixels.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `src/components/Viewport3D.tsx` | Modified | Remove helper-only eager compile after PMREM disposal. Preserve native thin-glass binding with UV seam display; reset shadow flags in diagnostic shading. |
| `src/three/textureMaterials.ts` | Modified | Native glass single pass/transmission=0, no glass/decal opaque shadows, exact supplied texture, tiny alpha cutoff for supported non-paint shaders. Preserve default .65 tint at .78 studio transmission; existing control spans opacity 1..0. Keep glass roughness control and explicit custom physical glass. |
| `src/three/vehicleBuilder.ts` | Modified | Solid resets depthWrite; UV checker avoids refractive target and uses one glass pass. |
| `src/utils/rsc7BinaryParser.ts` | Modified | Keep actual explicit vehglass/vehglass_inner diffuse1 references, including utility names, as already done for tires. No segment/layout/UV/geometry changes. |
| `src/three/textureMaterials.test.ts` | Modified | Four material regressions: thin glass/data preservation, masks/paint-alpha exclusion, diagnostic depth, mode/material resets and custom glass. |
| `scripts/verify-orbit-render.ts`, `package.json` | Added / modified | Real asset regression with actual MSAA/shadows, 84 orbit positions, exact return-to-pose pixels, light preview, material resets and geometry/UV/image/file fingerprints. |

## Tests Added or Updated

140 unit/regression tests pass; 12 API/build tests pass. Source model audit retains
416,006 RAV4 and 253,810 AMG source triangles. Dedicated browser tests exercise interactive
quality (the older browser path disabled shadows/MSAA). Results are in test.md.

## Local Verification

Isolated startup variants established the GPU cause before removing the compile call:
default Cube: twelve invalid-program messages, GL_INVALID_VALUE=1281. Removing only that
call: GL_NO_ERROR=0, no invalid-program messages. Shader diagnostics remain enabled.
No fallback to disabled antialiasing/shadows, geometry deletion, UV edits or fake textures.

## Deviations from Assessment

GPU startup lifetime issue was discovered during the full-quality regression and added
to the assessment with measured variants. Visible back-face culling was deliberately
left unchanged; coincident source faces/bindings were retained. The glass roughness/tint
controls remain meaningful, rather than making glass disappear to hide artifacts.

## Follow-ups

Stock ANGLE shader precision warnings are recorded separately from render errors. Browser
coverage is not a guarantee for every graphics driver or GTA/FiveM runtime. Native files,
texture payloads and writers remain untouched.
