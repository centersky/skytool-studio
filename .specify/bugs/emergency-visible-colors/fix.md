# Bug Fix: Save actual emergency appearance colors

- **Slug**: emergency-visible-colors (from the current assessment/context)
- **Fixed**: 2026-10-24
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Separate META corona settings from visible YTD appearance. Detect exact diffuse texture
ownership for bounded emergency assemblies, expose original color families, and replay
selective RGB changes into original native payloads with independent reopening.

## Changes

| File | Change | Notes |
| --- | --- | --- |
| `server/emergencyLights.ts` | Detection/export | Exact indexed Float3 bounds; complete ownership; per-family appearance rows; immutable replay; independent payload hashes and residual-color reports. |
| `server/emergencyAppearance.ts` | Scope helper | Supported localized diffuse lens/housing users only; rejects paint, ordinary lamps, distant users and unsupported references. General Surface protection stays unchanged. |
| `src/utils/emergencyLights.ts` | Color helpers | Source-family tint, disjoint range merging, decoded family counts; native quarter-stride mip tails preserved; no large argument spreads. |
| `src/three/emergencyLights.ts` | Honest preview | META/native markers cannot recolor authored materials. Texture edits compose once per original texture; preserve alpha, emission, map channel and transforms. |
| `src/components/EmergencyLightsPanel.tsx` | Source clarity | Appearance versus Corona guidance; one action selects original red sources. Shared scopes still require acknowledgement. |
| `src/App.tsx` | Independent sources | Allow corona and texture-family edits together; server validates their separate disjoint ranges. |
| `scripts/verify-emergency-appearance.ts` | Actual asset regression | Genuine native export and RGB decoding, independent inventory, YFT/unrelated payload/alpha/index preservation. |
| Existing emergency scripts/tests/docs | Regression coverage | Family IDs, real lens UI preview/download, source material honesty, color composition, sampled preview and limits. |

## Tests Added or Updated

- META-only preview leaves actual source materials intact.
- Red edits preserve blue/white/alpha and original buffers; BC3 changes only matching endpoints.
- Multiple source-family operations cannot cascade onto newly recolored pixels.
- Scope rejects protected shaders, distant users and non-diffuse samplers.
- Rectangular native mips follow the independent reader's quarter-length stride.
- Large BGRA regions avoid spread-argument stack overflow.
- Actual Three.js preview composes families while preserving lens opacity/depth/emission,
  sampler channel/transform and cleanup.
- Preview uses a straight RGBA DataTexture. Canvas premultiplication/unpremultiplication
  had quantized low-alpha neutral pixels into apparent colored fringes; a low-alpha byte
  regression now requires exact preservation without any browser Canvas intermediary.
- Fresh marker world matrices are updated immediately, so raycasting between selection
  and the next demand-rendered GPU frame cannot accidentally hit a housing instead.
  A raycast regression checks this without rendering or calling getWorldPosition first.
- Real RAV4 lens preview and ZIP download exercise the beginner red-selection action.

## Local Verification

Lint, unit/API checks, actual RAV4 and AMG round-trips and browser verification are recorded
with final results in `test.md`. RAV4 decoded `elektra_lsn` red pixels decrease from 225401
to zero. Original source model pair remains byte-identical. No FiveM runtime is claimed.

## Deviations from Assessment

Independent decoding found six residual red interpolation pixels on `modules` (60 before),
while the reported main lens and actual emissive textures have zero residual red pixels.
Changing non-red endpoints or indices to erase these edges would violate preservation.
They are deliberately preserved and reported as unsupported mixed-color edges. Complete
per-pixel recoloring of arbitrary compressed mixed blocks remains unsupported.

## Follow-ups

The user must verify the corrected resource in FiveM. Embedded/shared missing dictionaries,
custom scripts, shader constants and vertex light colors remain explicitly unsupported.
No hooks are registered in `.specify/extensions.yml`.

Browser fixture corrections: raycast actual marker geometry, exclude DOM-obstructed
projections, recalculate projections after selection and address checked controls by stable
labels rather than indices into a shrinking checked-only list. Software-GPU screenshot
readback is omitted from the regression; actual DataTexture pixels and exported bytes
are compared directly. The independently decoded native lens PNG was visually inspected.
