# Photoshooting verification — 2026-10-25

Implemented in the existing Desktop/livefivemstudio checkout, without replacing the application or native asset pipeline.

## Automated checks

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 147 passed, including 7 focused photo tests |
| `npm run test:api` | Frontend production build and 12 API tests passed |
| `npm run verify:layout` | Passed: pointer/keyboard splitters, neighbor reflow, persistence/reset, desktop/stacked layouts |
| `npm run verify:studio-shell` | Passed: production page/branding, deferred GLTF, real GLB import/export, UV preservation and optional panels |
| `npm run verify:photoshooting -- <RAV4 YFT> <RAV4 YTD>` | Passed on actual `rav4pz` |
| `npm run verify:photoshooting -- <AMG YFT> <AMG YTD>` | Passed on actual `g65amg` from testamg |

The browser checks use Edge/ANGLE D3D11 and test-only response instrumentation to exercise the interactive MSAA/shadow path rather than the reduced headless path. Production exposes no inspection API or graphics switches. Browser reports contain no page errors, GL_INVALID, context-loss or feedback-loop errors. The existing ANGLE X4122 shader precision warning remains non-fatal.

## Actual asset evidence

Both vehicles produced decoded opaque PNGs at 1920×1080, 3840×2160, 1440×1920 and 1920×1920. Captures include garage, dark studio, detail of a ray-picked real part and actual emergency emitters. Pixel energy increases when emitters are enabled; no synthetic circle markers are added. Garage and studio captures visibly differ. All six camera actions and free viewport selection operate on actual mesh bounds.

Garage/studio/detail/beacon PNGs and UI screenshots were visually inspected. Export contains the vehicle/environment without the header, axes, selection outline, UV overlay or editing gizmos. A render observer additionally checks that visible editor helpers never enter photo rendering. Preview aspect and capture camera matrix/target remain consistent, without stretching.

File SHA-256 hashes, native archive buffers, material specifications, original texture entries/pixels, indices, positions, normals and available UV channels remain unchanged. A genuine React UV editing transaction survives hiding the UV panel, detail selection, captures and repeated mode changes; cancelling afterwards restores the original GPU UV buffers exactly. Original editor selection, camera/target, modes, layout and emergency playback settings are restored. Existing emergency playback is enabled before entering photo mode to test independent temporary photo controls.

Capture is tested at desktop pixel ratio 1.5. HD/4K capture restores renderer size, pixel ratio, camera/target and bloom resolution. The Node regressions cover drawing/snapshot exceptions and context loss. A browser-injected GPU limit produces a visible error without a download or persistent size change. A steady photo scene stops submitting repeated GPU frames. Repeated open/close cycles check live geometry and texture counts; a 600px stacked layout retains a visible photo entry and a keyboard-operable splitter.

Artifacts and complete machine reports: ignored `.local/photoshooting-verification/{rav4pz,g65amg}/`.

## Corrective work discovered during verification

An initial repeated-session check found increasing GPU geometry. Existing selection/collision/skeleton overlays were removed from their parent without disposing their generated buffers/materials. The scoped fix disposes only owned helper resources; a regression confirms the real source mesh is never disposed. Subsequent repeated-session checks pass. Stage cleanup also releases bloom's temporary occlusion copies. Bloom resizing uses physical units to avoid a transient old-4K-at-HiDPI allocation when restoring the editor.

## Scope and boundaries

The complete workflow exports photographic PNGs. It does not write YFT/YTD, introduce fake vehicle geometry, repack UVs or change native export support. OpenIV/CodeWalker GUI, FiveM runtime photometry, ELS timing emulation, video, transparency and ray tracing were not tested or claimed. Native writer/parser changes were unnecessary.

The portable project archive is generated and hash-verified by `npm run package:project`. The final delivery includes the source, setup scripts, feature artifacts and documentation; original vehicles, generated captures, dependencies and secrets remain excluded.
