# Data Model
DetailStage: group; owned geometry/material/texture/light resources; lighting strength; dispose. Visible fixture geometry is also present in environment capture.
PhotoLook: stage-only PMREM target, source renderer/scene lights, clone cache for eligible paint/glass; apply/draw/restore; refresh on light changes; dispose. Native emitters are never cloned by this layer.
RenderDimensions: requested output width/height plus bounded internal render width/height and sample factor. Exact output dimensions remain authoritative.
Lifecycle: open -> create stage/look -> draw/capture -> restore source state; lighting change -> refresh once; background/exit -> dispose look before stage. Idle settles.
