# Emergency controls contract

ZIP POST /api/emergency-lights gains optional controls: { edits: EmergencyControlEdit[], bpm?: number }. Absent controls preserve clients. Inspect adds configurationVersion: 1 and per-siren capabilities. Accept settings-only or combined exports, reject empty requests.

Server validates shape/ranges, rescans originals, checks fingerprint/capability/shared scope, patches approved existing attributes, audits unchanged text, reparses expected values and independently reopens native assets. Only changed supplied files plus offline report are delivered. No invented META/native/manifest files; original budgets retained.

Saved JSON is a studio configuration, not a FiveM controller. Game delivery remains an update to original supplied files over the complete original resource. Report runtime verification separately.
