# Bug Assessment: RAV4 resource does not register its vehicle META

- **Slug**: rav4-resource-meta-paths (chosen from report context)
- **Created**: 2026-10-24
- **Source**: User report and explicitly supplied local resource
- **Verdict**: valid (manifest/path mismatch reproduced locally; in-game symptom not reproduced)
- **Severity**: high — the addon vehicle metadata is not mounted.

## Report

User exported rav4pz, added fxmanifest and rav4pz_hi, and FiveM's spawner reports that
the vehicle does not exist. Supplied location resolves to `C:/Users/gajak/Desktop/rav4pz`.

## Symptom and Reproduction

The manifest points all four metadata registrations to `data/**/...meta` and lists
`data/**/*.meta`. The resource has no data directory: all four META files are in its root.
The referenced vehiclelayouts.meta does not exist. Actual vehicles.meta modelName,
txdName and handlingId are rav4pz; stream/rav4pz.yft and rav4pz.ytd exist.

## Suspected Code Paths

- Supplied resource `fxmanifest.lua`: paths fail to match the actual resource layout.
- Studio `server/emergencyLights.ts`: export is an original-asset update, does not create
  or validate the user's subsequently added resource manifest.

## Root Cause Hypothesis

High confidence: the supplied manifest cannot load vehicles.meta from its declared path,
which prevents this resource from registering the addon model. Other server/runtime
conditions are unverified; this does not establish that all FiveM issues are resolved.

## Proposed Remediation

Back up the supplied manifest under ignored project-local diagnostics. Change only its
files/data_file paths to the four existing root META files and remove the nonexistent
vehiclelayouts registration. Retain its valid existing fx_version and game declarations.
Do not rename assets, synthesize a hi model, rewrite model/texture buffers or guess META.

Files to change: `C:/Users/gajak/Desktop/rav4pz/fxmanifest.lua` only, plus bug reports.
The user named this external resource as the task target; keep work within that explicit
scope, following the session's authorization rules rather than treating the skill's
default workspace guard as an unrelated approval gate.

## Validation

Before/after SHA-256 snapshot of every file. Resolve all manifest files/data_file entries;
parse all four META with DTD/external resolution disabled; check model/texture/handling
and siren references and required stream files. Compare native assets to export report
hashes. No app source changes, so lint/unit/API suites do not exercise this manifest edit.

## Risks and Open Questions

- The user must copy the corrected manifest to the live server resource if this is only
  a desktop copy, refresh/ensure the resource and spawn `rav4pz`.
- Actual FXServer start logs, client F8 logs and in-game spawning are not available here.
- Inspect any additional startup error after correcting the demonstrated path issue.
