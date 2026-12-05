# Research
- Existing top workspaces only select existing modes/properties. Remove their strip while retaining dedicated UV button, mode selector and properties icons.
- VisualUvEditor cleanup clears drafts: conceal mounted panels, never unmount them for a photo session.
- Emergency playback is gated by panel visibility: add a separate photo override/steady mode, retaining original editor state.
- Use original neutral RoomEnvironment and additional neutral area lights; build actual garage geometry locally. No fake car image or network asset dependency.
- Capture on existing renderer/bloom, with exact temporary size/pixel ratio and synchronous snapshot to separate 2D canvas. Restore all render state before PNG encoding completes. A cloned/new scene renderer would duplicate GPU assets and risk stale mappings.
- Aspect-fit the actual canvas in the central viewport, so export aspect matches visible camera composition.
- Reuse real visible mesh bounds for full/detail framing, not bone-name or generic car guesses.
- Keep opaque backgrounds in scope; transparent bloom/video/path tracing are not requested.
- Installed EffectComposer caches pixel ratio: resize integration must track renderer pixel-ratio changes during capture and restore.
