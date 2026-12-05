# Data model

Detected sirens gain configuration metadata: editable, reason, original group. Existing playback includes original time multiplier. Missing/invalid attributes or rotators prevent configuration edits without disabling established color edits.

EmergencyControlEdit: id (nonempty, <=256 characters), optional enabled boolean, sequencer unsigned 32-bit integer, phase integer 0..31, intensity finite 0..8. Reject unknown fields, duplicate IDs and empty edits. Maximum 512 edits.

EmergencyControls: edits array plus optional bpm integer 30..1200. Existing authored values outside editor ranges remain untouched unless overridden. At most 20 original siren slots are editable; surplus entries are reported unsupported.

Saved JSON: kind skytool-emergency-lights, version 1, exact assetFingerprint, validated colors/controls, matchShade boolean, preview mode flashing/steady, preview strength finite .5..6. Text <=256 KiB. Reject unsupported controls/unknown identities. Shared acknowledgement is session-only.

Lifecycle: imports/rescans/new scenes reset controls/selection/playback; updates retain synchronization clock; disabled survives steady mode; reset restores originals; loads apply atomically.
