# Civil body UV coverage

The reported screenshot shows a fan in Body UV0 after importing `407sw.yft` and `407sw.ytd`. Reproduction with the supplied asset found 36 non-collapsed UV0 faces out of 33,614 on the paint bodyshell, fully collapsed UVs on all four painted doors, and fully collapsed UV1. The visible fan follows the small fragment of source mapping. The fallback accepted a body on the strength of any mapped face and also offered a tiled grille material.

The preferred fix is to reject this partial body reference and offer an explicit projection of the original painted body geometry. The projection should produce clean panel outlines and a separate body mesh using exactly the same UVs as the PNG. The original geometry buffers, shaders and native exports remain untouched.

Verify the actual 407 SW, a civilian body with useful UVs, native livery export, and a projected PNG/OBJ round trip.
