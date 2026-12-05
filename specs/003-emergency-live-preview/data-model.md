# Data model
- EmergencyPlaybackPattern: original uint32 sequence, positive BPM, multiples and optional flash/intensity.
- Playback state: enabled (default false), mode flashing/steady, elapsed monotonic seconds.
- Controller: confirmed bound emitter channels, original/cloned materials, transient corona/light objects,
  update(time) returning whether visible state changed, dispose restoring exact source objects.
- Reset boundaries: disable on close/import/reset/rescan. Playback never participates in asset fingerprints.
