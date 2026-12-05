# Research

- Decision: native light addresses come from CodeWalker `LightAttributes.FilePosition`.
  `Drawable.cs` defines 168-byte records: RGB +0x18, volume RGB +0x54. Flashiness, flags,
  bone IDs, positions and intensity never change. BonesMap uses bone tags, not indices.
- Decision: META resolves carvariations modelName -> sirenSettings -> carcols Sirens/Item/id
  -> sirens/Item/color. Preserve alpha and replace only selected value tokens. A bounded
  offset-preserving XML reader rejects DTD/entity declarations and malformed documents.
- Decision: independently enumerate emissive shader references and all LOD/fragment users.
  Whole-texture tint requires compatible emergency emissive diffuse users and exact dictionary
  ownership. Shader constants, vertex light IDs and ELS behavior remain explicitly unsupported.
- Decision: tint each pixel's maximum RGB channel to the chosen RGB, retaining alpha and
  dimensions. For native compressed textures, tint RGB565 endpoints directly and keep every
  alpha block and color index byte; decode those exact modified blocks for preview. Raw BGRA
  changes only RGB lanes. Preserve and report incomplete legacy sub-block mip tails; reject
  incompatible full mip layouts. Unrelated dictionary payloads/mips survive reopening.
  No synthetic missing dictionaries or companions.
- UX: targeted ui-ux-pro-max results Bulk Actions and Color Only support list checkboxes,
  text status, named swatches and bulk actions in the compact existing desktop editor.
- Actual-model evidence: AMG siren meshes can be enclosed by authored opaque housings.
  Add pickable color markers at exact bound mesh centers; keep ordinary mesh picking
  occlusion-aware. These helpers are removable diagnostics and excluded from geometry exports.
- Alternatives rejected: YftFile.Save, texture-name guessing, treating extras/headlights as
  automatically confirmed emergency lights, and saving visual-only modifications.
- Sources: pinned local CodeWalker source commit 485d56bec00262ed7fa472261cce7bbc6202b96e;
  [official FiveM file table](https://docs.fivem.net/docs/game-references/data-files/) distinguishes
  CARCOLS_FILE, VEHICLE_VARIATION_FILE and VEHICLE_METADATA_FILE. Keep manifests unchanged.
