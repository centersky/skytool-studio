# Plan: Luxury Photo Rendering
## Summary
Extend existing photoStage/photoLook without rebuilding UI or completed imports/capture. Add actual planar reflection to floor PBR, depth/normal GTAO applied to PBR indirect lighting, fixture-only optical bloom, detailed stage surfaces/cabinet bevels and exactly three wall diamonds.
## Technical Context
Existing React/TypeScript/Three.js 0.186 and Express, no new dependency. Installed Reflector addon performs mirrored-camera/clipped plane capture; shader integrates its linear HDR texture with floor roughness/Fresnel. GTAOPass supplies denoised AO from real opaque geometry at a capped size; shader multiplies indirect lighting, not whole image. Native glass/emitter/decal alpha semantics and actual texture maps stay intact. Floor hidden during mirror capture; material swaps and renderer state restore in finally. Keep stage-only PMREM and existing exact-size supersampled PNG.
## Constitution Check
All five principles pass: source assets/UVs unchanged; existing architecture/compact UI; measured real-asset validation; bounded artifacts and portable archive. No new native writes, replacement car, agents, remote assets or renderer.compile. PBR/light changes are photo-only and reversible.
## Research and Design
See research.md/data-model.md/contracts/rendering.md/quickstart.md. Own AO/reflection/cloned materials. Reflection long edge <=2048, AO <=1600; existing 16M main capture budget. Skip AO geometry for transparent/cutout/glow objects. Keep luminous material identities for emergency bloom. Refresh reflections/AO only during requested frames; dispose on stage change/exit.
## Files and Execution
src/three/photoStage.ts: three LEDs, cabinets/floor materials.
src/three/photoFloorReflection.ts: projected mirror capture and floor PBR injection.
src/three/photoOcclusion.ts: GTAO prepass and draw-scoped PBR AO.
src/three/photoLook.ts: reversible integration, exposure and environment.
src/three/emergencyBloom.ts and src/components/Viewport3D.tsx: fixture glow reuse, no radial editor shadow in photos.
src/three/photoStudio.test.ts and scripts/verify-photoshooting.ts: real scene/asset/effect/resource regressions.
Stage -> floor -> AO -> glow/look -> real captures/tune -> checks/docs/archive -> convergence.
