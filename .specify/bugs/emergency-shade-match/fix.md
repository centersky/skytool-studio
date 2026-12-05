# Bug Fix: Match authored emergency color and brightness

- **Slug**: emergency-shade-match (from the current assessment)
- **Fixed**: 2026-10-25
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Add default-on matching of original chromatic shade and brightness in Emergency Lights.
Both selected source and existing target-family RGB normalize to the same validated
reference. The old source-shading mode remains available. Flash alternation is untouched.

## Changes

| Area | Change |
| --- | --- |
| `src/utils/emergencyLights.ts` | Bounded RGB565-keyed histogram with brightness/saturation/hue/support confidence; explicit reference resolution; flat RGB normalization; immutable explicit/implicit family composition; source shade reference metadata. |
| `server/emergencyAppearance.ts` | Cross-texture references require exact compatible layout, model and actual shared canonical siren binding; conflicting RGB candidates are rejected. |
| `server/emergencyLights.ts` | Authoritative full-original palettes, matching replay, exact hash/range reopening, reference/fallback reports and compatibility marker. |
| `src/three/emergencyLights.ts` | Same matching operation/references for exact DataTexture preview. |
| App/Viewport/Panel/client | Default-on checkbox; reversible live preview; request mode; reject matching export against an old server lacking the capability marker. |
| Focused unit/native/browser checks | Shade equality on both sides, alpha/indices/other families, conflicts, ambiguous peers, noise rejection, legacy mode, custom RGB and real resource round-trips. |
| Documentation | Matching scope, flattened colored shading, preserved alpha/flash controls and fallback/codec limits. |

## Local Verification

Results are recorded in test.md. Actual RAV4 main bar regions decode to identical
33/81/222 RGB. Separate red flare obtains the actual blue peer's 0/49/156 RGB. All
authored RAV4 META files, including 0.5 intensity and original alternating sequencers,
remain byte-identical. Original model pair and unrelated dictionary payloads survive.

## Deviations / Discovered Constraints

Tiny dark or cyan-ish reflection pixels are not valid blue references; confidence
criteria exclude them and the report states when requested RGB is used instead.
The internal Purple family swatch was corrected from #8800FF (classified Blue by the
existing HSV bounds) to #CC00FF so matching cannot target the wrong source family.
Histogram allocation is capped by 65536 bins regardless of the number of source pixels.
When different explicit custom colors would demand contradictory normalization of one
existing target family, their explicit mappings survive and the target normalization is
skipped with a report warning. This cannot crash the preview or silently override a choice.

Matching is intentionally uniform RGB within the affected color regions, retaining
alpha, indices and unselected neutral pixels; it does not preserve their old chromatic
shade variation. It never edits META intensity/BPM/flashiness or native shader constants.
RGB565 and mixed-block/tail limitations remain reported. No agent-run game verification
is claimed. The previous working resource/ZIP is preserved before separate delivery.

## Hooks

`.specify/extensions.yml` contains `hooks: {}`; no hooks or additional agents apply.
