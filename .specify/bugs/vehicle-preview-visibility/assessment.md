# Bug Assessment: Vehicle decal alpha and weak emergency preview

- Slug: vehicle-preview-visibility (chosen for this authorized repair)
- Created: 2026-10-25
- Source: user screenshots 012906 and 013040; actual Desktop/rav4pz/stream vehicle files
- Verdict: valid
- Severity: high

## Evidence and causes
The current vehicle differs from the older standalone RAV4 used in the preceding preview
test. Its remapreflex texture is assigned to actual vehicle_decal.sps meshes above the
paint body. Independent decode finds 15,257,301 partially transparent pixels, of which
15,253,108 are transparent black. normalizeRageTextureAlphaChannel forces those pixels
opaque because texture-name heuristics exclude reflex names. The preview then treats
decal users as ordinary paint and fills their canvas background. The overlay hides the
real paint with black (or would hide it with white after a partial fix).

The blue/white hard circles are depth-disabled SphereGeometry selection markers from
applyEmergencyLightPreview. The user explicitly asks to remove them. Playback without
META has emissive textures but deliberately no glow/light objects, making it much weaker.

## Remediation
- Preserve decoded authored RGBA for all texture formats; handle explicit XRGB as opaque.
- Use actual authored decal shaders, never names, for transparent canvas/material policy.
  Preserve alpha through target switching and exports; allow mixed paint/decal target users.
- Remove visible sphere markers; keep real surface selection and list selection for hidden emitters.
- Strengthen actual emitter emission, add adjustable preview brightness and soft depth-tested
  glows using verified surface texture colors when META colors are absent. Place effects on
  actual connected emitter regions rather than arbitrary empty bounds centers.
- Keep geometry, UVs, archive buffers and unrelated materials unchanged; no global exposure boost.

## Scope and validation
Parser texture decode, shared livery canvas/render policy, textureMaterials, viewport/App
export options, emergency static/playback preview and related focused tests/scripts/docs.
Use the actual current resource YFT/YTD, alpha counts and real browser screenshots with/without
META, pixel/UV/material checks, marker absence, brightness and stop/cleanup tests. Run lint,
unit tests and API/build checks. No GUI/game runtime verification is implied.
