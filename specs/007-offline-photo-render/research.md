# Research

- Existing `photoStage.ts` already has required architecture, beveled cabinets and patterned PBR maps. Reuse actual stage meshes, expand stage LED instances and refine only offline lighting; do not rebuild/duplicate vehicle components.
- Existing OBJ exporter loses richer UV/map semantics; GLB extension support varies. Choose explicit bounded buffers and an independently audited Blender builder instead.
- Official Blender 4.5 LTS portable Windows archive/checksums: https://download.blender.org/release/Blender4.5/ . Pinned 4.5.15, released 2026-10-22. No Blender installation detected initially; optional local portable setup required.
- Blender Python mesh `from_pydata`, custom split normals, UV layers and shader nodes preserve arrays without remeshing. Validate with installed Blender runtime introspection and independent reconstruction. Official API/manual fetch via web was unavailable; runtime API is the definitive check.
- RTX 3050 Ti Laptop has 4 GiB VRAM. Adaptive Cycles, denoising and serialized jobs are needed. Device errors are explicit; never return preview captures as offline output.
- Cycles PBR translation is not GTA shader emulation. Report all actual source shader identities and missing original maps/unsupported custom effects. Preserve source assets and never claim game/OpenIV verification.
