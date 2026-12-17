# Implementation plan

Keep the existing native plate and light validation APIs. Merge verified returned assets into the current asset set, decode changed model and textures with the existing worker, and commit only after the active scene is rechecked. Store consecutive immutable before and after asset sets for undo. Export the committed assets through the existing full FiveM resource workflow with an empty edit payload.

Verify composition and undo with real exports. Cover failed and unchanged patches in unit tests and run the existing frontend and API checks.
