# Validation guide

Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-photo-render.ps1` or configure BLENDER_PATH to Blender 4.5 LTS. Start npm dev, import an actual YFT/YTD pair, enter Photoshooting with Landscape, frame the camera, optionally enable beacons, and press Ultra Realistic 4K Render. Wait/cancel using the panel. Download completed PNG and report; original interactive Capture PNG remains available.

Run lint, npm test, npm run test:api. Use `npm run verify:offline-photo -- <actual.yft> <actual.ytd>` for browser snapshot, independent Blender reconstruction and actual render evidence. Compare array/pixel hashes, counts, originals and report; visually inspect delivered PNG. Engine/driver support and source GTA shader limitations must stay visible in docs/report.
