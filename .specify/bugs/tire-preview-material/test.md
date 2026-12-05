# Bug Verification: Imported tire materials and wheel display

- Slug: tire-preview-material (from assessment/fix context)
- Tested: 2026-10-25
- Assessment: ./assessment.md
- Fix: ./fix.md
- Result: verified

## Summary

The actual RAV4 no longer renders white alloy-colored tires. Separate source wheel
materials/texture targets survive import on RAV4 and AMG. Normal/Hidden hides and
restores whole wheel assemblies without touching body meshes or original vehicle files.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Type-check | `npm run lint` | pass | Includes final browser script and controls. |
| Focused / regression tests | `npm test` | pass | 136 passed, 0 failed. Separate bindings, indexed mirrored winding, UV0/UV1, flags/provenance, missing/supplied tire texture behavior, hide/restore and steering wheel. |
| API / production build | `npm run test:api` | pass | 12 passed; existing bundle-size advisory only. |
| Source geometry / wheel audit | `VERIFY_OUTPUT_DIR=.local/tire-preview/models`, `verify:models` on current RAV4 and AMG | pass | RAV4: 416,006 source triangles, 139 parts. AMG: 253,810 source triangles, 183 parts. Each has 8 independently checked wheel instances retaining exact UVs, references, provenance and correct mirrored indices. Scene triangle totals unchanged. |
| Independent source references | Original RAV4 reopened by separate CodeWalker.Core inspector | pass | Confirms vehicle_tire DiffuseSampler vehicle_generic_tyrewallblack; repaired parser and wheel instances retain it. No YFT Save call. |
| RAV4 browser | `npm run verify:wheels -- <rav4pz/stream/rav4pz.yft> <rav4pz/stream/rav4pz.ytd>` | pass | Headless Edge/D3D11; missing external texture uses #1C1C1C rubber, roughness .84. Normal/Hidden restores exact mesh/material state. |
| AMG browser | `npm run verify:wheels -- <testamg/g65amg.yft> <testamg/g65amg.ytd>` | pass | Exact distinct authored textures retained, untinted diffuse pixels; hide/restore and unchanged body. |
| Visual inspection | Normal/Hidden screenshots for actual RAV4; Normal for AMG | pass | Dark tires, source wheel shapes and separate AMG tread/rim appearance. |
| Input preservation | Browser SHA-256 before/after workflows | pass | Actual supplied YFT/YTD unchanged. No page errors. |
| OpenIV GUI / CodeWalker GUI / FiveM runtime | External applications | not-run | Offline reader and browser checks are not game verification. |

## Output Excerpts

`tests 136; pass 136; fail 0`. API: `tests 12; pass 12; fail 0`.
Both real-asset browser reports: `completed: true`, `hiddenRestored: true`,
`bodyUnchanged: true`, `originalFilesUnchanged: true`, `browserErrors: []`.
Artifacts: `.local/wheel-preview/{rav4pz,g65amg}/{normal.png,hidden.png,report.json}`;
native inspection `.local/tire-preview/inspect-report.json` and model audit under
`.local/tire-preview/models/`. Local vehicle files/artifacts are excluded from source ZIP.

## Residual Risks

- The existing local-wheel four-corner placement is retained; this repair does not certify
  arbitrary multi-axle placement or complete GTA tire shader/vertex-color behavior.
- When the game's external tire dictionary is not supplied, the existing plain rubber
  fallback is used. No generic replacement texture/geometry is invented.
- Hidden means complete detected assemblies, including rims/inseparable source meshes.
  Native export preserves original wheels. Visible-scene GLB/OBJ follows viewport visibility.

## Recommendation

Close this material/preview bug. Keep wheel-instance assertions in model verification,
and test original source references whenever import consolidation changes.
