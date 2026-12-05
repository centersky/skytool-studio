# Advanced UV interfaces

`POST /api/advanced-uv` accepts a bounded ZIP with manifest.json and original model files.
Manifest: version 1, action inspect/apply, models array and explicit edits array for apply.
Inspect returns actual native components, supported target names, unsupported reasons and
suggested free regions. Apply returns modified model files and native-uv-report.json only
after native byte-preservation and independent reopening checks. It does not fabricate YTDs.
HTTP 422 returns a specific unsupported/invalid-edit reason; no fallback vehicle is returned.

An island transform adds `island: {triangles: number[], matrix: [a,b,c,d,tx,ty]}` to the
operation. Native face indices select their actual referenced vertices. Transform:
`u' = a*u + c*v + tx`, `v' = b*u + d*v + ty`. It preserves the material assignment.
Shared vertices referenced by unselected faces, out-of-atlas output, missing channels,
collapsed output and rotations requiring tangent regeneration are rejected atomically.
Limits: 4 MiB manifest, 128 operations, 400,000 combined selected native faces.

`POST /api/vehicle-export` accepts mode advanced_uv, original model/YTD files, nativeUvEdits,
paint PNGs and the preview's fingerprint. Server replays edits, matches the reopened model
fingerprint, runs existing YTD preservation/UV validation and returns the complete package.
Its report explicitly distinguishes modified models and unchanged companions and labels
offline versus external GUI/runtime verification. Existing preserve mode remains unchanged.
