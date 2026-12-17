# Civil body UV coverage verification

- **Slug** civil-body-uv-coverage
- **Tested** 2026-12-12
- **Result** verified

Imported the actual 407 SW YFT and YTD in Skytool. The broken reference no longer had a PNG export button. Explicit projection produced six body views, and both the standalone export and the mapped OBJ package contained the same 2048 × 2048 PNG. The original model and dictionary hashes matched after export.

The exported OBJ reopened with Three.js OBJLoader. It contained 37 mesh groups and 103,616 triangles with finite UVs inside the atlas. The browser checks also passed for a civilian OBJ with authored UVs, an unmapped model's empty state, and the original Hyundai YFT/YTD workflow.

Type checking, 248 unit/regression tests, the production build and 21 API tests passed. FiveM runtime and native application of the generated map were outside the validation.
