# Bug Fix: Resolve and recolor the actual embedded lamp textures

- **Slug**: emergency-embedded-textures (continued from assessment context)
- **Fixed**: 2026-10-26
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The inspector now resolves shader-local embedded dictionaries before external YTD namesakes. Emergency export writes existing RGB endpoints inside the actual original base/hi YFT pixel buffers, independently reopens both, and preserves every other native byte. Playback retains actual texture RGB so blue META cannot conceal a red light surface.

## Changes

| Files | Change |
|---|---|
| `tools/AssetExportCli/{EmbeddedTextureLayout,NativeModelLayout,Program}.cs` | Read-only embedded ownership/address/payload inventory; emergency inspector version 2. No YFT serialization. |
| `server/emergency{Lights,Appearance,TextureOwnership}.ts`, `server/nativeUv.ts` | Exact local ownership, bounded RGB edits, full-resource/geometry/texture reopening audit; reject duplicate names/aliases/geometry overlaps; include actual embedded dictionaries in output report. |
| `scripts/{setup-asset-export,start-local}.ps1` | Coordinate emergency capability version 2. |
| `src/utils/emergencyLights{,Client}.ts` | Embedded storage metadata; stale inspections require restart/rescan. |
| `src/three/emergency{Lights,Playback}.ts` | Show original embedded pixels before edits; identical preview/native RGB operation; neutral emission samples actual maps instead of overriding them with META RGB. |
| `src/components/EmergencyLightsPanel.tsx` | Compact disclosure for missing/unsupported surface bindings. |
| Unit tests and `scripts/verify-emergency-embedded{,-browser}.ts` | Exact ownership/preview/playback regressions plus actual native and UI export audits with authored META. |
| `scripts/verify-emergency-playback-browser.ts` | Assert actual texture/glow changes instead of the old misleading META emissive tint. |
| `docs/PROJECT.md`, `docs/EMERGENCY-LIGHTS.md` | Supported scope, ownership, limits and verification instructions. |

## Deviations from assessment

Specular reuse may belong to a bounded lens shader distinct from the emitter shader. It is accepted only when independent ownership proves that the exact same pixel buffer is also a canonical emergency emitter's diffuse map and every user passes the spatial/material guards. Bump/paint/ordinary lamp uses remain blocked. This is required by the AMG original lens material. Preview component IDs deliberately include diffuse users only; replacing a lens's diffuse map with its different specular texture would be incorrect.

The browser/native byte comparison also exposed a Buffer-specific helper issue: Node Buffer.slice aliases its source and its backing store may have a nonzero offset. Color helpers now copy to standalone Uint8Arrays and use bounded DataViews; a pooled-buffer immutability regression covers this. Existing native request resources already used standalone Uint8Arrays, so this did not cause the user's original mismatch.

## Verification

Native setup rebuilt successfully. Focused/unit and API checks, actual AMG export, RAV4 regression and browser verification are recorded in `test.md`. FiveM gameplay verification is separate. The user's original `newamg` directory is preserved; corrected output is delivered separately.
