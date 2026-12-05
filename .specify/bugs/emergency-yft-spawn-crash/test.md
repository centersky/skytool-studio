# Bug Verification: Fresh AMG resource package

- **Slug**: emergency-yft-spawn-crash (continued from fix context)
- **Tested**: 2026-10-26
- **Assessment**: ./assessment.md; ./dump-findings.md
- **Fix**: ./fix.md
- **Result**: partial — package checks pass; server cache state and new spawn not verified remotely

| Check | Result |
|---|---|
| Saved minidump exception context and captured code | Identifies null FragType DrawablePointer while loading g65amg_hi.yft |
| Loader map vs actual RSC7 | Single runtime mapping is 7,738,854 bytes (compressed disk length); exported header declares 15,466,496 + 131,072 bytes |
| Strict decode of all packaged native files | pass, complete raw DEFLATE stream and header version/page-flag agreement |
| Both YFT main drawables | pass, non-null original pointer inside the system segment |
| Fresh resource structure and manifest | pass, one native pair/YTD in stream, exact three META paths, no stale sidecars or caches |
| Native byte preservation vs verified blue export | pass; only resource directory/manifest/support documents change |
| CodeWalker.Core reopen of delivered native files | pass, both YFT and original YTD inventory |
| ZIP roundtrip | pass, all 10 entries match source hashes |
| Application lint/unit/API | not repeated: no application code change in this packaging repair |
| New FXServer/FiveM spawn | not-run; user must stop old resource, start the new resource and reconnect |

Output: `C:/Users/gajak/Desktop/skytool_g65amg_blue_20261026.zip`, 44,420,373 bytes.
SHA256: `9a39db9a94fa9b29c67441cce7f929d5d485cfd7c1be5765ff16442056b3fcf9`.

The most likely failure is resource registration, but the original live resource/cache was not supplied. The fresh package is a targeted repair/workaround, not proof of which external file or cached entry caused the mismatch. The missing authentic G65AMG handling is disclosed; no replacement physics or fake hi model was created.
