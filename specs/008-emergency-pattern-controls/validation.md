# Validation — 2026-10-29

## Delivered

Automatic original-file inspection and 3D selection retained. Original META groups, per-light/group switching, Single/Double/Triple/Steady/custom 32-step masks, synchronized/alternating phases, brightness and setting-wide BPM added in the existing resizable panel. Asset-bound JSON save/load and settings-only/combined native updates preserve existing color and native-export guards.

## Checks performed

| Check | Result / evidence |
| --- | --- |
| npm run lint | Passed, including new verification scripts. |
| npm test | 176 passed, 0 failed. Bounds, invalid saves, unsigned masks, phase/tempo, text preservation, unsupported/shared rejection, mute and cleanup covered. `.local/emergency-unit-tests.log` |
| npm run test:api | Build and 14 tests passed; isolated production server, malformed controls, existing endpoints and deterministic fallback. `.local/emergency-api-tests.log` |
| Native adapter | Built with protocol 2 and emergency-controls marker 1. Independent CodeWalker.Core CarCols reader; no YFT serialization. `.local/emergency-exporter-build.log` |
| Actual RAV4 native/META | 20 supported sirens from original carcols/carvariations; supplied real base/hi pair and YTD. Settings-only and combined exports passed independent native/META reopening; input hashes unchanged, YFT/YTD preserved in settings-only export. Unknown binding rejected. `.local/emergency-pattern-verification/rav4pz/report.json` |
| Actual RAV4 browser | Passed in isolated headless Edge/software WebGL. One visible actual emitter selected by real mouse click; occluded emitters remain accessible in list. Groups, preset/phase, intensity, BPM, individual/group mute, steady-disabled idle, splitter, save/load, mismatched-save rejection, settings-only ZIP, geometry/UV preservation and cleanup passed. No page errors. `.local/emergency-patterns-browser/report.json`, `controls.png` |
| Existing playback regression | Passed on original Desktop/rav4pz YFT/YTD with explicitly generated regression META (distinct from original carcols). Flashes, shade switch, appearance color, idle/stop/close and UV preservation. `.local/emergency-playback-original-source/rav4pz/report.json` |
| Authored-blue regression | Passed on separate resource/stream file set. Test selects an actual editable Appearance family instead of assuming red artwork. `.local/emergency-playback-authored-blue/rav4pz/report.json` |
| Layout | Passed pointer/keyboard sizing, reflow, persistence/reset, desktop/stacked panels and WebGL dimensions. Emergency list additionally passed keyboard resize/reset on actual vehicle. `.local/emergency-layout-tests.log` |

The initial playback test's hard-coded red-to-blue assertion failed on an already-blue resource set. The original red/blue reference check passed, and the generalized test subsequently passed on the blue set with an actual Appearance recolor. The first independent reader invocation exposed an invalid null RPF wrapper call; it was replaced with CodeWalker's XML siren object reader and rebuilt before successful native/browser exports.

## Limits

- No FiveM runtime, OpenIV GUI or CodeWalker GUI test was performed. CodeWalker.Core reopening is offline; export retains `not_run` for game/GUI checks.
- Timing preview is a documented studio interpretation, not full GTA/ELS emulation or photometric equivalence. Original rotation/direction and scripts are not rewritten.
- Configuration edits require complete original nonrotating BPM-synchronized siren fields including timeMultiplier. Missing/invalid/unsupported entries are reported; fields are never invented.
- Tempo affects the whole original setting, head/tail sequences and shared consumers; unsupplied resource consumers cannot be discovered.
- Actual pixels determine mapped emitter color; corona-only edits do not repaint lenses. Shared meshes combine channels in preview without fabricated geometry.
- JSON is a studio save for the exact original assets, not a FiveM controller. Apply changed files over the complete original resource.

## Convergence review

Reviewed all 8 functional requirements, 4 success criteria, 11 acceptance scenarios, plan decisions and 5 constitution principles against final code/evidence. All planned work is implemented; no feature gaps or constitution violations found. Hooks empty; no extra agents, publishing or issues started.

Final operational check: localhost:3000 homepage and health returned HTTP 200; native inspection and independent configuration reader both reported available. Automatic command review rejected the combined final server-restart command with `blocked by policy` and no further reason. That command did not execute; the previously running current-project server remains available. Final backend module changes require a subsequent permitted restart; the browser feature and native exports above were verified against the running current-project server.
