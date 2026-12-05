# Bug Assessment: Slovak runtime plates and red lamp preview

- **Slug**: vehicle-plate-and-light-preview (auto-generated in autonomous workflow)
- **Created**: 2026-10-26
- **Source**: user screenshot and pasted request; no URL/hook actions
- **Verdict**: valid
- **Severity**: medium

## Report

Show randomly generated registration characters only on the pictured Slovak plates, like
GTA at spawn, without modifying source textures/native assets. Remove the incorrect red
appearance of front headlights, including photographs.

## Reproduction and evidence

Import RAV4 YFT/YTD, inspect front. Two authored vehicle_licenseplate glyph quads have
no external carplate font map, so their shared carbon fallback fills the character fields
dark. Adjacent `spz` artwork supplies EU/SK and the Slovak shield. That name alone must
never determine country. Geometry/UVs have two explicit left/right glyph regions.

Every imported vehicle_lightsemissive material inherits preset secondaryColor #EF4444;
its diffuse vehiclelights128 atlas already has clear white optics and red/amber cells.
Using the same red emission on all atlas regions causes the screenshot's red headlights.

## Suspected code paths

- src/three/textureMaterials.ts: binder copies generic base emission, lacks authored-map emission.
- src/three/vehicleBuilder.ts / src/utils/vehiclePresets.ts: shared demo red emission defaults.
- src/components/Viewport3D.tsx: no runtime plate font composition; native exports use original state.
- src/three/offlinePhotoSnapshot.ts: final photos copy the visible materials and therefore the bug.

## Root cause

High confidence, source data and material values inspected. This is a missing bounded game
preview operation and an imported-material fallback error, not damaged PNG or UV coordinates.

## Preferred remediation

Use neutral emission modulated by the actual diffuse atlas on supported imported lamp
shaders only; retain source RGB/alpha and native/emergency edits. Keep demo/custom materials.

Recognize the supplied Slovak motif by EU stars, SK letter pixels and Slovak shield colors,
independent of vehicle/texture names. Associate the actual nearby UV-mapped symbols with
the authored licenseplate glyph geometry; support two confirmed rectangular island fields.
Generate one AA123AA-style number per loaded vehicle, stable through orbit/material/photo
updates and identical front/rear. A separate temporary font texture/material on those existing
quads leaves original images, YTD entries, native buffers and UVs untouched. Restore source
materials for model exports; photos deliberately include the runtime number.

Files: new src/utils/slovakPlate.ts, src/three/platePreview.ts and focused tests;
textureMaterials.ts, Viewport3D.tsx, scene export stripping; docs/PROJECT.md.
Add a real-asset browser/renderer verification script under scripts/. No dependencies.

## Tests and risks

Assert country false positives (other EU plates, names alone), topology/UV preservation,
stable number lifecycle, source image/native export preservation, proper atlas emission,
rear red/amber optics, emergency behavior, photo consistency and restoration/disposal.
Verify actual RAV4 front/rear and AMG nonmatching plates, lint/unit/API/build and refreshed ZIP.
Unknown motifs or unsupported/shared/tiled glyph layouts stay unchanged. This does not
implement GTA's exact native font shader or change in-game registration generation.
