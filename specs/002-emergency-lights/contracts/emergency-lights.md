# API and UI

POST /api/emergency-lights, application/zip, original safe-basename files plus manifest.json.
Shared native-operation lock; 409 busy; 422 {error, modelChanged:false,
unsupportedModifications:[reason]} on invalid operations. ZIP only after validation.
Limits: 96 MiB compressed, 320 MiB expanded, 20 entries, two YFT, eight META, eight YTD,
128 MiB per model resource, 512 MiB per complete YTD resource, 2 MiB per META.

Manifest: version=1, action=inspect|export, activeModel, files:string[],
edits?:{id,color}[], assetFingerprint? (required on export), acknowledgeShared?:boolean.
Inspection returns lights/warnings/missingFiles/fingerprint. Export replays from originals
and includes all supplied files plus emergency-lights-report.json with hashes, approved
ranges, dictionary inventory, limitations and offline/GUI/runtime verification distinction.

UI: Emergency Lights toggle; resizable list; 3D click and Shift-add; checkboxes, source and
support text; named colors/picker; Apply to selected, Reset colors, Export light changes.
Shared bindings require acknowledgement. Unsupported entries explain required files/actions.
