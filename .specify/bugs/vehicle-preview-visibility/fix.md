# Bug Fix: Decal transparency and circle-free emergency lights

- **Slug**: vehicle-preview-visibility (continued from assessment)
- **Fixed**: 2026-10-25
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Preserve authored decoded alpha and render actual vehicle_decal users as transparent
overlays. Remove hard sphere markers and strengthen real emitter surfaces with adjustable,
source-colored glow and selective bloom, without altering native files or body exposure.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `src/utils/rsc7BinaryParser.ts` | Modified | Remove name-based alpha rewriting; preserve BC3/BGRA zero alpha, BC1 transparent palette; explicit XRGB remains opaque. |
| `src/utils/vehicleTextureAlpha.ts` | Added | Authored shader/target policy, including mixed paint/decal users. |
| `src/three/proceduralTextures.ts`, `src/three/textureMaterials.ts` | Modified | Transparent canvas and decal blend/depth/offset policy. |
| `src/components/Viewport3D.tsx` | Modified | Per-material decal texture variants, PNG/DDS alpha, no marker raycasts, bloom lifecycle. |
| `src/utils/liveryUvMapper.ts`, `src/utils/readyToPaintClient.ts`, `src/App.tsx` | Modified | Carry decal alpha through native target analysis and export snapshots; preview brightness state. |
| `src/three/emergencyLights.ts` | Modified | Remove sphere marker geometry; retain real selection/material restore. |
| `src/three/emergencyEmitterRegions.ts` | Added | Actual connected emitter regions and UV texture color sampling, bounded for large meshes. |
| `src/three/emergencyPlayback.ts`, `src/three/emergencyBloom.ts` | Modified / added | Stronger emission, soft depth-tested region glows and emitter-only bloom; restore/dispose on stop. |
| `src/components/EmergencyLightsPanel.tsx` | Modified | Preview brightness slider; hidden emitters selected in existing list. |
| `scripts/verify-vehicle-preview-visibility.ts`, `package.json` | Added / modified | Real asset browser regression, transparent PNG, switching, brightness, flashing, bloom cleanup/recreation. |
| Existing emergency browser scripts | Modified | Hardware GPU option and honest list fallback when actual emitters are occluded; no synthetic marker selection. |
| `docs/PROJECT.md`, `docs/EMERGENCY-LIGHTS.md` | Modified | Current alpha/lighting behavior and limitations. |

## Tests Added or Updated

- `src/utils/vehicleTextureAlpha.test.ts`: exact decoded alpha, unchanged input,
  transparent/opaque canvas variants and mixed shader target policy.
- `src/three/textureMaterials.test.ts`: decal blending, depth and offset, reset to paint.
- `src/three/emergencyPlayback.test.ts`: disconnected physical emitter regions,
  actual mapped colors, gain and cleanup.
- `src/three/emergencyLights.test.ts`: no synthetic circle geometry, original data preserved.
- `verify:vehicle-preview`: actual current RAV4 files, no META, actual PNG download.

## Local Verification

Initial checks passed 133 tests, type-check and 12 API/build checks. Actual model audit
retained 416,006 RAV4 and 253,810 AMG source triangles. Browser reproduction restored
15,257,301 nonopaque overlay pixels, exported the same transparent pixel count and
found zero opaque black overlay pixels or marker circles. Final reruns are recorded
in test.md.

## Deviations from Assessment

Independent decode exposed additional `alpha || 255` fallbacks in BC3/BGRA and the
incorrect BC1 three-color transparent entry; these were fixed in the assessed parser.
PNG/DDS export had a separate flattening path, also covered by the final alpha policy.
Selective bloom was added after visual inspection showed emission/coronas alone were
too subtle. It uses installed Three.js addons, no dependency, source geometry and depth
occlusion; fog/line overlays are excluded only during the temporary bloom mask pass.

## Follow-ups

No native geometry/material references or original archives were rewritten. Real GTA,
OpenIV GUI, CodeWalker GUI and FiveM/ELS runtime photometry remain outside these checks.
