# Civil body UV coverage fix

- **Slug** civil-body-uv-coverage
- **Fixed** 2026-12-12
- **Assessment** [assessment.md](assessment.md)
- **Status** applied

The UV fallback now requires meaningful mapped coverage on the painted body. Trim materials do not stand in for the body. An unmapped body offers a user-initiated projection that runs in a worker and lays out opposing views in separate regions. Clean contours follow the union of each projected mesh surface. The shared renderer and the optional Wavefront export use the same projected UVs.

The YFT and YTD continue to use their original bindings. The projected-body package contains the OBJ, MTL and corresponding PNG. Faces within one planar projection can share texels.

Regression tests cover collapsed doors with a few stray mapped faces, opposite sides and the UV coordinates serialized in the OBJ.
