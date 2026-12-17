# Validation

- TypeScript check, production build, 252 regression tests and 22 API tests passed.
- Camera fitting was exercised against the six manually paired Hyundai reference views. Given the paired landmarks, it recovered the correct viewing side with median reprojection errors of roughly 6–11 guide pixels.
- Native reconstruction on the original Hyundai i30 used four supplied photo crops and a controlled opposite-side window view. Landmark responses and graphic masks were supplied by a test fixture. It produced a body atlas and two independently mapped glass decals. CodeWalker.Core independently reopened the YFT and YTD.
- A second native reconstruction on the supplied Škoda Kodiaq base and high-detail pair validated the body atlas and kept both YFTs in the resulting archive. That test used a controlled stripe photograph and controlled correspondences.
- The browser exercised the normal import, photo upload, result report, 3D load, source reload and ZIP download against the verified native Hyundai fixture. This check does not measure live landmark recognition or FiveM behavior.
- The live local endpoint submitted the six original Hyundai photos after decoding the actual model. Gemini rejected the request for quota and the app returned HTTP 429. Live recognition accuracy remains unverified.
- Fixtures are local and excluded from product builds. Source assets and preexisting project exports remain available.
