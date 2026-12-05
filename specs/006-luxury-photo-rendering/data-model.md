# Data Model
FloorReflection: owned Reflector target/material; floor original hook; texture/projection uniforms; update(camera) with floor hidden; dispose.
PhotoOcclusion: GTAO targets, normal/depth prepass, opaque participant selection, temporary PBR clones/uniforms; render indirect AO and restore; dispose.
PhotoLook: existing PMREM/material cache plus new owned effects and reversible exposure.
FixtureGlow: stage-owned luminous material set plus existing actual emergency emitter map.
Lifecycle remains open/draw/capture/restore/close, with no idle effect rendering. Output dimensions and source/native state remain authoritative.
