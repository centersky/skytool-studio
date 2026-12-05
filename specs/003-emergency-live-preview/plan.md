# Implementation Plan: Emergency Lights Live Preview

React/TypeScript + Three.js, no new dependency. Keep existing Emergency Lights color and
native export pipelines. App owns ephemeral enabled/mode state; EmergencyLightsPanel adds
a small section below Apply. Viewport creates one playback controller after static appearance
preview and updates it from its existing demand-render loop using monotonic elapsed time.

Controller clones only verified emitter materials, preserves maps/UVs/alpha, adds bounded
non-shadowing point lights and depth-tested corona sprites at actual mesh bounds, and never
rebuilds geometry per frame. Material restoration uses exact object identity. GLB removes
preview objects and substitutes original materials; native and OBJ exports stay unchanged.
Unconfirmed light roles, body panels and glass housings are not activated as emitters.

META parser gains optional read-only playback fields. Use uint32 mask, positive BPM and
validated multiples for a documented LSB-first studio clock. Without complete metadata,
use explicitly labelled alternating studio pulses with source texture color on unknown
emitters. No claim of GTA/ELS timing, rotation or native shader equivalence.

## Constitution check
Preserve native archives/UVs/material definitions and exact bindings. No native writer changes.
Off/close/import cleanup, idle GPU behavior and existing Blender UI are mandatory. No agents
or external publishing. Feature artifacts remain separate from completed 001/002.

## Touch points and verification
src/utils/emergencyPlayback.ts: pure timing and binding policy.
src/utils/emergencyLights.ts and emergencyMeta.ts: additive read-only playback metadata.
src/three/emergencyPlayback.ts: material/light lifecycle and update controller.
src/components/EmergencyLightsPanel.tsx, Viewport3D.tsx, src/App.tsx: controls and playback.
Focused pure and actual Three.js regressions; real-vehicle browser check of switching,
flash/steady states, color changes, material restoration and idle frames. Run lint/test/API.
Existing native color export behavior is retained; report unperformed GUI/runtime checks.
