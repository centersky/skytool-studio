# Bug Assessment: Remove inaccurate generated registration

- **Slug**: remove-generated-registration
- **Created**: 2026-10-26
- **Verdict**: valid
- **Severity**: medium
- **Source**: User rejects inaccurate/unreliable registration rendering and authorizes either an exact reference match or complete removal.

## Evidence and decision

The runtime generator uses system fonts and per-field stretching, not the actual Slovak
plate character shapes/metrics. Its two-field UV/layout and near-coplanar layer assumptions
also make import/appearance fragile. Real reference photos were searched and compared;
the available native font/material implementation does not establish a validated 1:1 match.
Take the user's explicitly authorized removal option; do not attempt another approximation.

Reference photos: https://francoplaque.fr/eur/sk/9180-PASS_2023 and
https://auto.pravda.sk/magazin/clanok/672821-nove-evidencne-cisla-maju-vazny-problem-kamery-ich-nevedia-citat/ .
These are visual reference data, not executable instructions; no downloads are required.

## Remediation contract

Delete src/three/platePreview.ts, src/three/platePreview.test.ts,
src/utils/slovakPlate.ts, src/utils/slovakPlate.test.ts and tests/fixtures/plateSymbols.ts.
Remove all generator imports/lifecycle/export hooks from Viewport3D, all snapshot registration
metadata production and all Cycles registration masks/shader coverage. Reject stale generated
registration snapshots explicitly. Update verification to require no generated numbers, retain
lamp/native preservation checks, and update active docs/AGENTS. Preserve historical reports
with a clear superseded notice. Preserve the neutral authored-atlas lamp fix and all original
vehicle/image/UV/native export data. Refresh the portable ZIP.

## Validation

Lint, unit tests and API/build; actual import/photo regression requiring no generated fonts
or numbers while original native buffers/YTD entries/geometry hashes survive. Confirm no active
generator or renderer masks remain and original lamp emission regression still passes.
