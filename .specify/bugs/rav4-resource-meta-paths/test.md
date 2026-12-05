# Bug Verification: RAV4 resource META paths

- **Slug**: rav4-resource-meta-paths (from assessment/fix context)
- **Tested**: 2026-10-24
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial — local resource defect corrected; FiveM runtime unavailable.

## Checks Performed

| Check | Result | Evidence |
|---|---|---|
| Original manifest/path mismatch | Reproduced | No data directory; existing META files are in resource root |
| Corrected registrations and files list | Pass | All 4 existing root META files are listed and registered |
| META well-formedness | Pass | XmlReader, DTD prohibited, XmlResolver=null |
| Model, dictionary and handling links | Pass | All resolve as rav4pz |
| Siren-setting link | Pass | carvariations sirenSettings 105 resolves in carcols |
| Change scope | Pass | SHA-256 snapshot shows only fxmanifest.lua changed |
| Exported native assets | Pass | rav4pz.yft and rav4pz.ytd equal export-report output hashes |
| App lint/unit/API | Not run | No app source changed; unrelated to external manifest paths |
| Live FXServer refresh/ensure and spawn | Not run | Live server/console not connected |

## Residual Risks and Recommendation

The demonstrated manifest defect is resolved in the supplied Desktop resource copy.
Upload that manifest to the actual resource, run refresh and ensure rav4pz, then spawn
the registered model rav4pz. Confirm on the live server; collect its startup/F8 errors
if spawning still fails. No claim of verified in-game spawning is made.

Detailed local check output: `.local/rav4-resource-meta-paths/verification.json`.
