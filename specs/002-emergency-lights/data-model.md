# Data model

OriginalAsset {name, bytes}; request {version:1, action:inspect|export, activeModel,
files, edits:[{id,color}], acknowledgeShared}. Case-insensitively unique safe basenames;
one base/hi identity; bounded UTF-8 META documents.

Inspection {lights, warnings, missingFiles, assetFingerprint}. Light {id, label,
kind:native|siren|texture|unsupported, model?, file, color, boneNames, componentIds,
texture?, sirenIndex?, confirmed, mechanisms, affected, shared, editable, reason?}.
IDs derive from native addresses, exact dictionary target or linked setting/light index.
Clients cannot choose byte addresses or XML paths.

Lifecycle: no scene -> scanning -> ready/error. File changes abort scans/discard edits;
late results never apply. Selected IDs are view state; color edits remain drafts until export.
Server recomputes inspection/fingerprint from originals for every export. Unsaved geometry,
UV or livery changes cannot be silently dropped by a lighting-only export.
