# Data Model
PhotoSettings: background garage|studio; light 0.5..1.5; aspect landscape|square|portrait; resolution hd|4k; beacons boolean; beaconStrength 0.5..6. Defaults garage/1/landscape/hd/off/2.
PhotoCameraRequest: monotonically increasing id; view front-quarter|rear-quarter|front|rear|side|detail.
PhotoCaptureRequest: id, width/height from validated settings, safe filename.
PhotoSession: saved camera clone/orbit target/settings and temporary stage; lifecycle closed -> open -> capturing -> open -> closed. Background resources are owned by stage, never shared vehicle buffers/materials.
CaptureResult: id, exact dimensions, Blob or short error; no native geometry/texture state.
All temporary render/camera state must restore on failure. Photo settings are not native export edits.
