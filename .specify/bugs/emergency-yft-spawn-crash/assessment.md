# Bug Assessment: FiveM crashes when spawning the embedded-color AMG export

- **Slug**: emergency-yft-spawn-crash (chosen from report context)
- **Created**: 2026-10-26
- **Source**: user screenshot `Downloads/Snimka_obrazovky_2026-10-26_223541.png` and confirmation that the latest delivered ZIP was uploaded
- **Verdict**: likely valid, needs runtime reproduction
- **Severity**: high — spawn crashes the client

## Symptom

The latest `newamg_blue_fixed_2026-10-26.zip` passes offline reopening and browser checks, but the user reports a spawn crash: `GTA5_b3258.exe+11EFBAF`, legacy hash `salami-sweet-sierra`. The screenshot stack ends in `gta-streaming-five.dll`; it does not identify the current streaming asset.

## Evidence

- Both exported YFTs are 7,738,854 bytes; original user-supplied YFTs are 7,546,344 bytes. Both decompress with independent Node zlib raw inflater to 15,597,568 bytes.
- Headers match exactly; original system segment size is 15,466,496 bytes. Every system byte is unchanged. Exactly 18,061 graphics bytes differ, inside the three independently identified embedded texture RGB endpoint ranges. No geometry, pointers, alpha or texture index bits differ.
- External YTD and all supplied META bytes match the input. Both supplied original base/hi YFT files are identical to each other; that pairing came from the user's input and was not synthesized by the exporter.
- The local FiveM logs stop at 2026-10-26 21:42; local crash dumps are older still. No dump/log for the reported 22:35 crash is available at the normal local paths or in Desktop/Downloads.
- The actual live server resource (including fxmanifest and required G65AMG handling entry) is not supplied. The exported asset update intentionally does not fabricate these files.
- Official FiveM `ResourceChecks.cpp` WrapStreamingLoad records the streaming name and calls the game loader; the presence of that wrapper alone does not establish compression, pointer, GPU, META or resource-cache corruption. Source: https://github.com/citizenfx/fivem/blob/master/code/components/gta-streaming-five/src/ResourceChecks.cpp

## Suspected paths / hypothesis

`server/emergencyLights.ts` patches original RGB bytes and re-deflates the complete RSC7 resource. The game-specific failure must still be isolated from compression/streaming registration, mismatched live companions/META, or a model-dependent loading issue. The screenshot signature is insufficient to choose among them. Do not label generic compression changes as a confirmed fix without supporting evidence.

## Proposed remediation

1. Obtain the saved crash ZIP or the actual mounted resource path; read crashometry/current streaming name and compare live file hashes to the delivered manifest.
2. Audit the identified asset and failure phase. If compression is implicated, isolate an unchanged-resource recompression and compare native-compatible encodings without altering the decompressed graph. If the live resource differs, correct only the evidenced mismatch.
3. Preserve the original resource and all working source changes. Add a focused regression for the demonstrated failure, then rerun actual native/byte checks, lint/unit/API checks and relevant UI export checks.
4. Deliver a separately named corrected resource and distinguish offline verification from the necessary new FiveM spawn test.

## Open evidence needed

- Saved information ZIP from this crash, requested through the user input tool.
- Actual mounted resource/manifest if present on this computer.
- Full-resource offline validity does not prove successful runtime loading; previous test history remains as history, not a claim that this crash is resolved.
