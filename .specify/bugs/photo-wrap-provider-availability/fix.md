# Photo reconstruction recovery

- Try Neon, Hydrogen and Flash-Lite in order. Disable repeated HTTP attempts inside the SDK, bound each call, and pass server and browser cancellation through to the active request.
- Use a simpler provider schema and validate array and coordinate limits inside Skytool. Give the vision model coordinate guides and mesh landmark hints. Check correspondences against actual geometry before accepting the result.
- Make Align & Reconstruct the primary action for references. Keep photo concepts accessible under Photo concept options. Only one photo action can run at a time. Preserve the selected assets and photos during errors and cancellation.
- Produce a labeled local draft using sampled photo colors when no provider can analyze or verify a concept. This draft uses the existing verified UV projection and reversible preview.
