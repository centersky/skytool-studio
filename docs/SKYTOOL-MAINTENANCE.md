# Skytool maintenance — 2026-10-25

The public application is named Skytool. The compact existing editor remains intact;
`public/skytool.svg` supplies the small header logo and favicon. Browser title, accessible
labels, scene messages and default generated filenames use the new brand. Existing
internal identifiers, environment/layout storage keys and imported asset names remain
compatible. The misleading Blender application name/version and EEVEE engine label were
removed; actual shading controls remain available.

Only Clouds/Voronoi texture choices were removed: they changed local selector state but
had no generation implementation. Existing image/YTD import and UV/color grid creation,
all vehicle, UV, paint, emergency light, wheel, camera, layout and export controls remain.

GLTFLoader and GLTFExporter are separate on-demand chunks. The initial JS entry decreased
from 1,669,612 to 1,592,403 bytes (77,209 fewer, about 4.6%). Gzip build estimates decreased
from 499.62 to 478.73 kB. This measures startup payload, not an FPS or universal load-time
benchmark; the large-entry Vite advisory remains. XML preview generation now occurs only
while the Output properties tab is open. Real export generation is unchanged.

The new production check exposed an old glTF dispatch bug: ordinary GLB/glTF was routed
through the native YFT parser and failed before its loader could run. The bounded repair
validates static glTF first, shares one parsed result with the viewport, checks cancellation,
derives real counts, and preserves the previous scene on rejected input. This is a static
paint preview, not full glTF material/animation import or native GTA export support.
Details are in `.specify/bugs/gltf-import-dispatch/`.

Validation: lint, 136 tests, 12 API/production checks, `verify:studio-shell` and
`verify:layout` pass. The production browser confirms no GLTF tool downloads at startup,
real 12-triangle cube GLB export, an explicit ordinary triangle fixture imported/exported
as 1 triangle with unchanged Float32 UVs, rejection preserving that model, AI/Emergency
panels, XML preview and logo.
The layout test covers keyboard/pointer resizing, neighbor reflow, persistence/reset,
600/900/1600px layouts and renderer sizing. Its initial concurrent run hit an immediate
renderer-resize assertion; an unchanged independent rerun passed all checks. No layout
thresholds or functionality were weakened to pass it.

Browser reports/screenshots are under `.local/studio-shell/` and
`.local/layout-verification/`, excluded from the source ZIP. Native parser/writer or real
vehicle asset changes were not made in this maintenance; game/GUI runtime was not tested.
