# Bug Assessment: glTF import dispatched to native parser

- Slug: gltf-import-dispatch (chosen during authorized Skytool maintenance)
- Created: 2026-10-25
- Source: production browser import/export regression during performance audit
- Verdict: valid
- Severity: medium

GLB/glTF is advertised in the file picker but App calls parseUploadedVehicleBuffer,
whose native-only fallback rejects ordinary glTF before Viewport3D's GLTFLoader runs.
The production regression exports the real default cube successfully, then confirms
the loader is never requested for an ordinary explicit triangle glTF fixture.

Repair dispatch using the actual lazy Three.js reader; validate before replacing the
scene, share its parsed result to avoid double parsing, check cancellation, and derive
counts from real geometry. Retain static preview intent; reject skinned/animated or
empty input explicitly, preserve source UVs/transforms, clear native archives via normal
new-scene reset only after validation. Native YFT/YTD and writers remain untouched.
Verify lazy loading, real cube GLB export, static fixture import/export, rejected input
preserving the current scene, lint/unit/API and existing panel layout behavior.
