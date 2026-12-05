# Luxury Photo Rendering validation — 2026-10-25

## Audit and target
Inspected the supplied luxury police-SUV PNG from Downloads and compared it with the existing real-vehicle captures. Reused completed import, UV, photo controls, PMREM and exact 4K workflow. Added exactly three connected wall diamonds, one framed honeycomb ceiling panel, cabinet bevels/handles/underlighting, polished grating floor and a lower fitted photographic composition. The reference itself is not served as a background or used to substitute its pictured vehicle.

## Actual rendering changes
The floor captures the actual visible vehicle/room through a clipped mirrored camera. Its own surface is hidden while capturing, avoiding render-target feedback. Linear HDR radiance enters floor PBR indirect specular lighting with Fresnel and roughness filtering. Reflections are perspective-dependent and capped at 2048px long edge.

GTAO uses actual scene normals/depth at up to 1600px, denoises the result, and applies it to indirect PBR lighting plus a modest diffuse term approximating area-light occlusion. Transparent glass, alpha cutouts, sprites and emissive/basic fixture surfaces are excluded as opaque blockers. The old radial editor shadow is excluded from photographs. Selective fixture/emitter bloom is optical only; first excessive glow was reduced after visual review to retain distinct LED tubes. Native thin glass keeps its original map/alpha coverage and gains finer environment highlights, not volume-refraction feedback. Photo exposure restores after each draw.

All actual emitter meshes/glows remain. Secondary emergency point-fill lamps are limited to the two strongest nearby sources inside the draw scope to bound physical-light shader complexity; source visibility/intensity is restored even after failure. No native light file, texture or flash sequence changes.

## Automated checks
- `npm run lint`: passed.
- `npm test`: 154 passed, including 14 focused photo/capture/state/ownership tests.
- `npm run test:api`: production build and 12 API tests passed.
- `verify:studio-shell`: production branding, optional panels, lazy GLTF, exact geometry/UV import/export and rejected-input preservation passed.
- Full extended `verify:photoshooting` passed on actual `rav4pz` and `g65amg`/testamg, including HD/4K, rear/detail/beacons, portrait/square, active UV draft, original environment/exposure/camera/layout restoration, GPU-limit error recovery, idle settling and repeated geometry/texture counts.

Effect-on/off images measure a real contribution. Mean absolute RGB differences on 1920×1080 images (0..255 scale):

| Vehicle | Floor reflection | Geometry AO |
| --- | ---: | ---: |
| RAV4 | 1.3301 | 0.0642 |
| AMG | 1.1324 | 0.0748 |

Renderer instrumentation observes actual reflection/AO draws and verifies the floor is hidden in its reflection capture. Stage-only environment probes contain zero imported vehicle meshes. Source archive/file hashes, material specs, geometry/normals/indices/UVs and dictionary/image pixels remain unchanged. Tests force exceptions inside participant/material/light scopes and verify exact restoration and owned disposal.

Browser evidence uses Edge/ANGLE D3D11 with the interactive MSAA/shadow path enabled through test-only response instrumentation. No production inspection API is introduced. Full reports have no page errors, GL_INVALID, context loss or feedback-loop errors. Existing non-fatal ANGLE X4122 precision warnings and the Vite bundle-size warning remain.

## Delivered photographs and limits
Final 3840×2160 examples are captured separately with original UVs, without seeding an editing draft. Both ordinary Garage and actual beacons are captured; source/image/geometry fingerprints and editor state are compared before/after. Local evidence is `.local/photoshooting-verification/` and `.local/final-luxury-photos/`; Desktop examples are in `Skytool-4K-fotky`.

This is a real-time PBR approximation with planar reflection, screen-space geometric occlusion and a stage environment probe. It does not provide full multi-bounce path tracing, surveyed architectural identity, new vehicle geometry, fabricated normal/spec maps or higher-resolution artwork absent from the source. The imported model/livery/details stay exact; the supplied reference can contain vehicle details or lighting configurations absent from that model. No OpenIV/CodeWalker GUI/FiveM runtime photometry or new native modification is claimed.

Portable source/setup/docs/spec archive is generated, reopened and hash-verified with `npm run package:project`, with a verified Desktop copy/checksum. Native cars, private references, generated photos, local dependencies and credentials are excluded.
