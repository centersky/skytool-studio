# Bug Assessment: Offline texture pixels differ after browser PNG encoding

- **Slug**: offline-photo-pixel-encoding (generated during photo validation)
- **Created**: 2026-10-29
- **Source**: actual RAV4 rear render validation
- **Verdict**: valid
- **Severity**: high — real Cycles export rejects the snapshot rather than substitute an image.

## Symptom and reproduction

Capture an actual RAV4 YFT/YTD offline snapshot and submit it to the existing trusted Cycles bridge. Job f4b5d240-06f7-4f2d-a80f-da5709631b7b independently rejected images/texture_2.png with `Independent decoded texture pixel mismatch`. Snapshot records RGBA read before canvas.toBlob, but native browser PNG encoding can round premultiplied/color-converted values differently. DataTexture also unnecessarily passes through premultiplied canvas storage.

## Code paths / cause

src/three/offlinePhotoSnapshot.ts captures pixels, then asynchronously encodes a canvas and assumes identical output. src/utils/pngEncoding.ts already provides deterministic lossless RGBA PNG encoding for imports. High confidence in replacing the mismatched encoding boundary; the independent Blender pixel audit must remain unchanged.

## Proposed remediation

Expose byte-output encodeRgbaPng from the existing pure encoder; retain identical import data-URL output through a wrapper. Encode the exact copied snapshot pixels to PNG bytes and hash those same pixels. Copy RGBA8 DataTexture bytes directly, including transparent RGB; retain synchronous canvas read only for browser image sources. Release temporary canvas storage immediately, not source textures. Never change original assets or weaken validation.

Files: src/utils/pngEncoding.ts and its tests; src/three/offlinePhotoSnapshot.ts and tests; actual offline validation and docs. Add raw PNG round-trip regression including fractional/zero alpha, plus DataTexture immutable transfer test independent of browser DOM. Run lint/unit/API; repeat independent actual-vehicle Cycles reconstruction/render.

## Risks

Avoid base64 memory overhead for large maps. Keep CPU encoding bounded by existing snapshot limits. Preserve original import PNG output and all independent pixel/geometry checks. Existing unrelated render was allowed to finish; failed verification request hit the one-job guard before this separate matched rear job was submitted.
