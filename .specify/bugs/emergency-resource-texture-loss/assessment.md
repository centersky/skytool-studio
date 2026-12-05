# Bug Assessment: Full replacement resource loses ordinary AMG surface textures

- **Slug**: emergency-resource-texture-loss (chosen from user report/context)
- **Created**: 2026-10-26
- **Source**: user runtime feedback after `skytool_g65amg_blue_20261026.zip`
- **Verdict**: valid user-visible regression; exact live texture-loading cause needs original complete resource
- **Severity**: high

## Report

The car now has white interior and white/silver tires. The requested scope was emergency lights only. The prior fresh-resource workaround was assembled from only the supplied assets and required disabling the original resource. That can omit original dependencies/manifest setup and must not be treated as an equivalent complete vehicle resource.

## Evidence

The last packaged `g65amg.ytd` is byte-identical to `Desktop/newamg/g65amg.ytd` (SHA256 `7710cd452f5c97f164ae79f16ce85b0467fdc0d5fa281a3e93c4e20311fe6837`). Comparing its 195 native texture entries with the earlier original inventory `.local/emergency-check/inventory.json` shows 193 unchanged payloads/metadata; only the previously requested livery and external sheriff lamp texture differ. Interior/tire payloads were not recolored by the six embedded edits. Both YFT system segments and all geometry/vertex buffers were previously verified unchanged. Thus do not invent replacement interior or tire pixels or blame broad RGB tinting without evidence.

The dictionary hash-to-texture lookup table also has exactly 195 entries, sorted by correct original lowercase JOAAT name hashes. The full original resource/working dictionary is being requested, because the `hazz` input directory from prior validation is no longer present. Current `gamg` was modified again after delivery and is not an authoritative original.

## Remediation

1. Preserve all existing native edits and backups. Stop presenting the minimal fresh resource as a complete replacement for the original.
2. Export a light update patch containing only assets whose bytes actually changed. For this AMG this means the two supplied YFTs; omit the unchanged 195-entry YTD and all unchanged META, and explicitly instruct users to apply over their complete original resource. No new manifest or resource rename.
3. Add an optional validated API patch flag, use it from the editor, retain legacy full-asset responses for existing callers. Report omitted preserved assets and fail rather than output an empty/fake update. Keep independent full-input reopening before archive filtering.
4. Add focused patch-manifest regressions and verify the actual AMG patch independently against the original geometry/index/material/texture references and allowed embedded RGB ranges. No tire/interior buffers may change.
5. When the original complete resource is available, preserve every unedited file byte-for-byte and apply only the light patch. Do not fabricate missing handling/textures or silently replace current artwork with an older livery.

## Files likely to change / tests

`server/emergencyLights.ts`, a small pure export archive helper, `src/utils/emergencyLightsClient.ts`, compact export explanation in the existing panel, focused unit/API validation tests and a native patch verification script. Update docs and this bug's reports. Run lint/unit/API plus actual native patch checks. Gameplay texture restoration remains a user runtime check; without the original working resource do not claim it has been restored.
