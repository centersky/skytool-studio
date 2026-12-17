# Livery Studio V1 completion

- Verdict: valid
- Severity: high
- Reported: 2026-12-11

The production bundle fails on two missing landing images. The V1 viewport preview writes directly into the committed texture and can become stale on scene or target changes. The server has no recovery when Gemini throws, and the atlas baker overwrites pixels outside accepted geometry. The workspaces and landing checks still assert the previously paused state.

Use the packaged comparison assets, isolate the draft until Apply, invalidate stale work on context changes, retain the deterministic server fallback, and limit projected changes to verified atlas regions. Verify the provider request shape, exact UV projection and unchanged source buffers, and real browser Preview, Apply and Cancel.
