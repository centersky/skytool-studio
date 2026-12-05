# Offline photo rendering verification — 2026-10-26

## Environment and implementation

Authoritative source: Desktop/livefivemstudio. Existing features 004–006 were retained.
Portable official Blender 4.5.15 LTS (5afeabba6097) was SHA256-verified and executed locally;
Cycles selects OptiX on NVIDIA RTX 3050 Ti Laptop. No runtime npm dependency was added.
The setup and source are portable; Blender binaries, jobs and vehicle assets are excluded from ZIP.

The separate button snapshots actual imported mesh buffers, transforms, material groups,
sampler UVs and current lossless texture pixels. Trusted Python constructs them once and
independently reads back vertex/index/UV/material arrays and PNG pixels before rendering.
Blender's internal split-normal quantization was detected during QA; a separate exact
Float32 normal attribute is independently checked and used by surface shaders. Thin native
glass uses source-textured transmission and Fresnel reflection, with no added panes or thickness.
The actual LED tubes provide the garage key light; broad overhead fill was removed from the
garage because it obscured the ceiling reflections. PBR finishes, soft entrance fills,
12 bounces, adaptive sampling up to 256, denoising and AgX are actual rendering operations.

## Automated checks

- `npm run lint`: passed.
- `npm test`: 159 passed, 0 failed. New regressions cover exact mirrored local buffers,
  material groups, separate Float32 UV channels, original normals, unsupported instancing,
  fractional source indices, missing UVs, duplicate identities, checksums, unsafe/unreferenced
  files and non-finite/out-of-range geometry, missing renderer, explicit emitter identity
  and reporting tiny emitter geometry without enlarging it.
- `npm run test:api`: production build and 13 API tests passed. Renderer availability,
  malformed/unsafe data, absent jobs/artifacts and no substituted geometry are checked.
- The existing Vite large-chunk warning remains; the snapshot encoder is a separate lazy chunk.

## Actual assets

| Input | Visible vehicle meshes | Source/transferred triangles | Texture images | Result |
| --- | ---: | ---: | ---: | --- |
| RAV4 YFT/YTD | 139 | 458021 | 26 | Exact reconstructed arrays/UVs/material indices and decoded pixels pass |
| AMG YFT/YTD | 183 | 271114 | 10 | Exact reconstructed arrays/UVs/material indices and decoded pixels pass |

Both scripts compare original source-file SHA256 hashes and browser geometry fingerprints
before/after snapshot. Stage geometry is independently accounted for: 326 mesh instances,
including 12 wall-diamond bars (three fixtures). Stage-only instancing is expanded; vehicle
instances/skinning/morph conversions are rejected. There are no added car components.

Local evidence: `.local/offline-photo-verification/{rav4pz,g65amg}/` contains binary
snapshots, source summaries, independent transfer reports and UI captures. The first test
harness hit DevTools/Node limits when serializing ZIP bytes as numbers, then an inspector
response-cache eviction with a large upload. Binary transport and a Node HTTP proxy fixed
the harness; production uses direct binary upload, not either problematic test transport.

## Render and lifecycle checks

An initial real GPU render was deliberately cancelled after visual review of the CPU
preview revealed overfilled lighting and diffuse-looking glass. Cancellation stopped the
child and returned `cancelled`; downloading its incomplete image correctly returned 409.
Evidence: `rav4pz/cancellation.json`. No partial preview was served as final offline output.

Refined 960×540 CPU previews were visually compared to the supplied reference. The actual
UI button completed a 3840×2160 render in job `824a819c-0768-4d98-9399-6d13cf1786a4`
(343.33 seconds). Its PNG was independently decoded: exact dimensions, all alpha 255,
and SHA256 matching the renderer report. It was visually reviewed.

Emergency radiance was then calibrated only for explicit live-controller material bindings,
without name/bone guesses, tint/pixel edits or new geometry. The final UI test confirmed
Beacons on and nine actual active material bindings in job
`7b6e7aba-7013-454e-b99a-2b6072f1e088`. It completed a second opaque 3840×2160 PNG in
335.86 seconds on OptiX, with identical vehicle mesh/triangle counts and all independent
mesh/texture checks passing. Source-file hashes and browser buffer fingerprints remained
unchanged. The final PNG and validation report are copied to Desktop/Skytool-4K-fotky
as `RAV4-Cycles-Ultra-4K.png` and `RAV4-Cycles-validation.json`.

Read-only geometry inspection explains the remaining light visibility limit: the nine
bound RAV4 emitter meshes are only about 0.1–3.7 mm across in the imported source pose,
less than 0.2% of the vehicle extent. The full roof appearance also references the missing
`sheriff_lights` texture. Raising radiance cannot reproduce GTA's larger shader-driven
effects on this microscopic geometry. The bridge reports this condition and keeps the
original sizes; it never adds sprites/point proxies or enlarges components. Independent
evidence and the same warning are in `RAV4-emergency-source-limit.json` on the Desktop.

## Explicit limitations

- This validates transfer of the current imported visible scene, not completeness of the
  upstream native fragment/LOD decoder. Original YFT/YTD files are never rewritten here.
- Supported current preview PBR bindings translate to Cycles; full RAGE multi-layer shader,
  game lighting/ELS behavior and game pixel identity are not supported or claimed.
- RAV4 source inspection reports unavailable external `sheriff_lights`, `carplate` and
  `vehicle_generic_tyrewallblack` diffuse maps. AMG likewise has external missing diffuse
  references, listed individually in its report. Existing materials remain; no invented
  texture or vehicle geometry fills these gaps. Source quality limits final realism.
- Hardware polygon offset is not reproduced in Cycles; original overlay geometry is retained.
  Unsupported material extensions, tangent-map transforms, skinned/morph/instanced vehicle
  meshes, absent sampler UVs and incomplete buffers fail explicitly.
- No OpenIV/CodeWalker GUI or FiveM runtime verification was performed for this photo feature.

## Portable setup

`SETUP-PHOTO-RENDER.cmd` and its pinned PowerShell setup were executed successfully.
Renderer discovery/version and missing-renderer rejection are verified. The trusted renderer
script is included in the project source archive; the 380 MiB Blender ZIP/executable, actual
vehicles, generated .blend files, image outputs, local logs and credentials stay excluded.

The final read-only Spec Kit convergence audit covered 8 functional requirements,
4 success criteria, 6 acceptance scenarios, all 10 tasks and the 5 constitution principles.
It found no remaining gaps; tasks.md remained byte-for-byte unchanged during the audit.
The source ZIP was generated and reopened with every archive/manifest SHA256 verified.
