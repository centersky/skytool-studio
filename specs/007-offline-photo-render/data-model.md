# Data model

`OfflinePhotoSnapshot` v1 holds exactly 3840×2160, camera matrix/fov/clipping/focus, stage background, arrays of mesh/material/texture records and declared limitations. Mesh role is vehicle/stage; id unique; little-endian buffers contain positions/normals/indices and named UV attributes; world matrix retained. Every triangle has a material index. PNG images are deduplicated by texture resource, with dimensions/hash/decoded pixel hash; each material binding carries channel, matrix, flipY and wrapping. Linear material colors and sRGB image metadata stay distinct.

`OfflinePhotoJob`: id, state (running/complete/failed/cancelled), progress, reason, timestamps. Terminal state cannot return to running. Completed PNG and validation are downloadable only after trusted script success and dimensions/report verification. Retained jobs expire; process exit and cancellation cannot race into a completed state.
