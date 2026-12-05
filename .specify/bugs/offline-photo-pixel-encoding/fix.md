# Bug Fix: Exact offline RGBA encoding

- **Slug**: offline-photo-pixel-encoding (assessment context)
- **Fixed**: 2026-10-29
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

Offline PNGs now encode the same copied RGBA bytes that the independent Blender audit hashes. Browser canvas PNG conversion no longer introduces a second rounding boundary. RGBA8 DataTextures bypass premultiplied canvas storage, preserving fractional/zero alpha and hidden RGB.

## Changes

- src/utils/pngEncoding.ts: byte encoder; existing import data URL remains a byte-identical base64 wrapper. No browser APIs in byte path.
- src/three/offlinePhotoSnapshot.ts: copy raw DataTexture bytes or synchronous browser image pixels once; release temporary canvas; encode copied pixels with no base64 overhead. Original textures untouched.
- src/utils/pngEncoding.test.ts, src/three/offlinePhotoSnapshot.test.ts: independent Node zlib PNG byte round trips, hidden RGB, fractional alpha and exact snapshot hashes without DOM.

## Local Verification

Lint passed; 182 unit tests and 14 build/API tests passed. Texture objects/bytes and mesh buffers unchanged. Blender pixel/geometry audit remains unchanged; repeated actual-vehicle render results belong in test.md.

## Deviations / follow-ups

No production deviations. A prior API attempt was correctly blocked by another running render and was not claimed as the matched rear verification. The subsequent own rear job exposed the mismatch and stopped without substituting an image. Failed job artifacts remain local evidence.
