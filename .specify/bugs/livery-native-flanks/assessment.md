# Livery native flank projection

- Date: 2026-12-11
- Verdict: valid
- Severity: high

The attached Riot screenshot reports only the front bumper despite recognizable left and right artwork in the native 2048 × 2048 car_sign_1 atlas. Rasterizing the authored UV triangle stream confirms large distinct flank regions. The V1 implementation invalidates whole islands on any intersection and then vetoes both sides on any pair classified as left/right. The unqualified front-bumper island includes the authored front registration artwork, and a similar compact island on a rear door covers the rear registration.

Use texture-space occupancy tied to actual shader UV triangles. Preserve texels shared across unrelated panels, repeats and compact registration details. Resolve same-panel overlaps using projection coordinates and outward orientation. Fit lettering against actual safe, outward-facing coverage. Verify images of both sides and exact unchanged registration pixels before and after Apply.
