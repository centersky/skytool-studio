# Bug Assessment: White imported tires

- Slug: tire-preview-material (chosen for the authorized repair)
- Created: 2026-10-25
- Source: user screenshot 035608; current Desktop/rav4pz/stream YFT/YTD and testamg
- Verdict: valid
- Severity: medium

## Evidence

User: "sprav aby robila na autach bud normalne gumy alebo bez gum to bude to auto".
The importer merges all local wheel meshes, drops authored shaders, sampler/channel,
indices and native provenance, then assigns one vehicle_mesh alloy material and the
first diffuse reference to all four instances. RAV4 has two source tire-shader meshes
(7,863 and 6,142 triangles). AMG has two different diffuse targets (tire_kamaz_rally_albedo
and dingo_wheel_dif) flattened into one. The current verification checks body metadata
but omits wheel-instance metadata.

Independent CodeWalker inspection confirms RAV4 vehicle_tire DiffuseSampler references
vehicle_generic_tyrewallblack. The shader reader discards this exact diffuse reference
because its name is classified as a utility. The generic game texture is external;
therefore a real shader-appropriate rubber fallback is needed when it is not supplied.
No geometry may be fabricated or guessed from radial rectangles/bounds.

## Remediation

- Preserve separate source wheel mesh/material bindings through four-corner instancing.
  Retain indices, UV channels, authored flags, exact diffuse/sampler and native provenance;
  mirror by index winding without permuting UV vertices.
- Retain explicit tire diffuse sampler references even for game utility textures.
  Use the existing dark rough tire material when that exact texture is missing; preserve
  supplied authored diffuse pixels. Never borrow body paint or another wheel texture.
- Add compact Wheels Normal/Hidden viewport control. Hide full detected wheel assemblies
  in preview, not guessed tire triangles inside an inseparable source mesh. Keep native
  archives, geometry and per-part visibility data unchanged.
- Add wheel metadata/index/UV and visibility regressions; extend actual model verification
  to wheel instances, test RAV4 and AMG, browser controls and screenshots, lint/unit/API.

## Scope

yftMeshParser, small wheel instancing helper, tire shader sampler policy, existing material
binder, viewport/App display control and kinematics; focused tests/scripts and docs. Native
writers, source geometry layouts and UV editing are unchanged. Existing wheel placement
heuristics remain outside this repair; no claim of arbitrary vehicle compatibility.
