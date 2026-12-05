# Bug Fix: Fresh, explicit AMG streaming resource

- **Slug**: emergency-yft-spawn-crash (continued from assessment context)
- **Fixed**: 2026-10-26
- **Assessment**: ./assessment.md; additional evidence: ./dump-findings.md
- **Status**: partial — targeted resource packaging repair staged; runtime confirmation pending

## Changes

Created `Desktop/skytool_g65amg_blue_20261026.zip` and the corresponding folder. Native files remain byte-identical to the independently verified blue export. They are placed once under `stream/`, all three supplied META files under `data/`, with a concrete `fxmanifest.lua` whose data_file paths resolve exactly. Fresh resource naming avoids carrying the old resource's streaming registration/cache. Instructions require stopping old `g65amg`, changing its ensure entry, starting the new resource, and reconnecting FiveM.

`stream-registration.json` records actual RSC7 versions, page flags, segment sizes, SHA1 (matching FXServer cache hashing) and SHA256 for comparison. Original inputs, previous blue ZIP and existing source changes remain untouched. No native data or codec change was justified by the dump; no speculative application patch was applied.

## Preserved limitation

The supplied vehicle references G65AMG handling, and the server log confirms it is missing. An original handling file was not supplied. The package discloses the existing ADDER fallback and explains how to include the authentic handling. It does not fabricate physics or claim that this dependency caused the fragment crash.

## Verification

Strict raw-DEFLATE decoding, RSC7 version/flag agreement, full declared segment sizes, non-null in-range main drawable in both YFTs, exact manifest path resolution, ZIP hash roundtrip and independent CodeWalker.Core reopen. See `test.md`. No source-code changes require repeating the application's unrelated test suites.
