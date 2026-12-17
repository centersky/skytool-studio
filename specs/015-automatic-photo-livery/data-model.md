# Data model

- A reference view contains camera orientation, rendered image, visible projected landmarks and their original 3D positions.
- A photograph observation contains the related view, normalized photo points and bounded paint or glass graphic regions.
- An accepted fit records measured error, inlier count and a depth map tied to the same geometry.
- A glass placement identifies an exact imported part, its texture sampler, verified native vertices, world projection and unused atlas region.
- A result contains an update ZIP and a report identifying the used model, accepted photos, written surfaces and limitations.
