# Bug Assessment: View-dependent glass/emergency surface artifacts

- Slug: orbit-render-artifacts (chosen for authorized repair)
- Created: 2026-10-25
- Source: user reports intermittent black pixels while orbiting; clarification: RAV4 and AMG, glass or emergency lights
- Verdict: valid
- Severity: medium

## Evidence

Existing browser tests disable MSAA and shadows because navigator.webdriver sets isHeadless.
The diagnostic instead exercises the actual interactive path with both enabled and the
actual RAV4 YFT/YTD, comparing identical camera poses. Thin decals cast solid shadow-map
silhouettes; suppressing their shadow casting removes the false occlusion. All imported
surfaces currently cast/receive shadows, including translucent glass.

Imported glass is assigned generic physical transmission .78, DoubleSide and transparent
double-pass rendering. Three's installed renderer adds a separate transmission target/
back-face pass; this is inappropriate for the native thin alpha surfaces and creates
additional depth/sorting/program transitions when orbiting. Native texture binding also
discards explicit vehicle_vehglass utility diffuse names, although the actual supplied
YTD contains vehicle_generic_glasswindows2 (all 1,048,576 pixels have partial alpha).

The actual elektra_lsn emergency texture contains 47,799 zero-alpha and 473,308 partial-
alpha pixels. Its interior2/emissive mesh users currently have alphaTest=0 and opaque
depth writing, so zero-alpha texels can still write dark color/depth. No native geometry
removal is justified. Source audit finds many coincident authored faces, including 2,784
opposite-winding pairs; retain all source bindings instead of deduplicating/repacking.

## Remediation

- Keep explicit native glass diffuse sampler references, including supplied generic game
  texture names. Never choose texture names by substring or replace dictionary pixels.
- Render imported native glass as a thin alpha surface without physical transmission
  feedback passes; keep the existing transmission control meaningful through opacity.
- Use one transparent pass for thin native glass/decals; prevent these layers from casting
  solid shadows or receiving their own opaque shadow silhouette. Preserve opaque shadows.
- Honor zero-alpha masks for explicit supported native glass, decal, emissive/light,
  interior2 and badge shaders with a minimal cutoff; never apply this to paint data alpha.
- Reset flags correctly through target/shading/X-Ray/material changes. Preserve source
  geometry, indices, UVs, RGBA and archives; no visible back-face culling changes.
- Add focused material tests, actual-source audits on both vehicles, and browser orbit/
  return-to-pose validation with real shadows/MSAA, emission and GL error checks.

## Verification limits

Additional isolated startup evidence: even the empty/default Cube produced twelve
glGetProgramiv "Program object expected" messages and GL error 1281, with all surviving
programs linked. Removing only the eager renderer.compile call after PMREM disposal
yielded GL error 0 and no invalid-program messages. The call runs before the actual
vehicle exists and is unnecessary. Remove it rather than disabling shader checks,
MSAA or shadows. Reset solid-glass depthWrite and UV-checker refraction consistently.

Sparse driver-dependent corruption is intermittent; still images do not prove every GPU
is affected identically. Record confirmed state/texture defects and tested orbit coverage
without claiming universal driver or game-runtime certification.
