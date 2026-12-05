# Local offline photo API

- GET `/api/photo-render/capabilities`: available, engine, reason; discover server-configured `BLENDER_PATH`, pinned local portable install or standard installed Blender. No client-selected executable/path.
- POST `/api/photo-render/jobs` application/zip, max 256 MiB compressed / 512 MiB decoded: manifest.json plus only referenced buffers/PNGs. Validate structure/hashes/dimensions before process launch. Returns 202 {id,state,progress}, 409 active job or 422 explicit validation/unavailable error.
- GET `/api/photo-render/jobs/:id`: state, progress, reason; unknown 404.
- DELETE same URL: stop process, mark cancelled; terminal jobs unchanged.
- GET same URL `/image` or `/report`: completed jobs only, 409 otherwise. Image opaque 3840×2160 PNG, report JSON with independent fidelity checks and shader translation limitations.

Renderer receives only server-generated job directory paths and fixed trusted script. No user commands, arbitrary paths, executable uploads, fake vehicles or preview-image substitution.
