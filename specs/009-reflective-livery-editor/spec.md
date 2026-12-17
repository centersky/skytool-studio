# Reflective Livery Editor
Created: 2026-10-30. Status: implementation.
## User Scenarios & Testing
### US1 (P1): Independent mask
Paint/erase actual livery UVs in 2D or on the visible vehicle. Export a separate grayscale PNG at original texture dimensions. Original livery/UV/native files remain unchanged. Shared/tiled UVs affect every shared user and are disclosed. Reject missing authored UVs and oversized masks.
### US2 (P1): Night inspection
Adjust color and intensity and move headlights in azimuth/elevation/distance. Reflected energy depends on lamp power, distance, surface incidence and source/view alignment. Lamps off gives zero added energy; never constant emission. Restore lights/background/materials on close. No repeated idle frames.
### US3 (P2): Honest export
Inspect original shader/sampler/channel bindings and YTD target presence. Export mask plus capability report. Native reflective material export remains blocked unless an independently round-trip-tested shader/writer profile exists. No such profile currently exists; no ordinary specular map is assumed to be retroreflective and no fake YFT/YTD is generated.
## Requirements
FR1 mask drawing/erasing on 3D and UV. FR2 independent grayscale export and color/intensity. FR3 movable headlight-dependent night preview. FR4 actual shader/UV/texture evidence and explicit unsupported warning. FR5 original data preservation/reset/stale-target protection. FR6 existing compact resizable layout and focused regressions.
## Success Criteria
SC1 lamp-off response zero and distance/view changes measurable. SC2 grayscale mask round trip and untouched source buffers. SC3 actual vehicle browser paint and export verified; required lint/unit/API pass. SC4 unsupported native export never produces native files.
## Assumptions and limits
Preview is a bounded analytical retroreflection approximation, not GTA runtime or full shadowed transport. Mask export is useful without a native profile. Never unlock native material allocation based on names alone.
