# Detailing garage validation — 2026-10-25

## Reference review
Inspected all three supplied files: images.jpg, IMG_7420.avif and IMG_7429.avif. AVIFs were decoded locally only for inspection. The implementation reconstructs black masonry/ceiling, grey grating tiles, actual honeycomb ceiling geometry, wall diamond LEDs, black cabinets/drawers, worktop, service door and small detailing props. Private photos are not app assets or included in the project ZIP; no photographed car is substituted for imported geometry.

## Result and actual assets
Real RAV4 and testamg AMG are exercised through the existing native worker import. The extended browser workflow captures Garage HD/4K, rear view, detail, Garage with beacons at 3840×2160, Studio, portrait and square images. PNGs are decoded to verify exact opaque output dimensions. Default resolution is 4K.

Visual inspection shows the honeycomb highlights on the actual hood/roof and glass where supported. Initial direct lighting overexposed white paint, so it was reduced before final captures. Wall LEDs use inward-facing diffusers so an outside/cutaway camera does not see floating foreground fixtures. The stage-only PMREM is observed during its six cube renders; the probe contains the ceiling geometry and zero imported vehicle meshes. Actual draw observation verifies polished vehicle surfaces and a photo environment distinct from the editor's generic environment.

Source file hashes, preserved native archive buffers, source geometry/normals/indices/UVs, original texture pixels and dictionary entries remain identical. An actual unsaved React UV editing transaction survives photo sessions and cancels exactly. Editor camera, selection, panels, native material specifications, original environment/strength, shadow-enabled state and emergency controls restore. Unit regressions explicitly force a rendering failure inside temporary surface overrides and verify original material identity/maps/alpha are restored, including protected rubber/emitter classes.

## Automated checks
- `npm run lint`: passed.
- `npm test`: 150 passed; 10 focused photo/capture/stage/surface tests.
- `npm run test:api`: production build and 12 tests passed.
- Extended `verify:photoshooting` on actual RAV4/AMG: captures, source data/drafts, photo environment, real beacons, GPU-limit error recovery, idle settling, repeated geometry/texture cleanup and narrow splitters.

Browser checks exercise the interactive MSAA/shadow path in Edge/ANGLE D3D11 with test-only response instrumentation. The helper observer now inspects the actual scene passed to the renderer, including the separate environment probe, rather than incorrectly counting helpers in an unrelated editor scene. No production debug API is added. Reports/captures remain under ignored `.local/photoshooting-verification/`.

## Resource and quality limits
512px PMREM is generated only on entering/changing the background or lighting. The probe never captures the vehicle, avoiding self-reflection feedback. Owned instancing buffers, environment targets, shadow targets, textures and temporary materials are disposed. No per-frame idle probe refresh or renderer.compile is used.

Budgeted internal image sampling is up to 2× HD or 1.25× 4K per axis, then high-quality downsample to the exact requested PNG. GPU texture/renderbuffer dimensions and a 16-million-pixel internal budget bound it. Source artwork is never resampled or fabricated. This is a reference-inspired real-time 3D studio, not a surveyed architectural replica, ray-traced photograph, geometry upscaler, missing-map generator or GTA/FiveM photometry emulation. Native writer/parser and OpenIV/CodeWalker/FiveM runtime verification are outside this photo-only change.

Portable source/setup/spec/docs archive is created and round-trip hash-verified by `npm run package:project`, with a matching copy and checksum on Desktop. Vehicle assets, captures, private references, dependencies and secrets remain excluded.
