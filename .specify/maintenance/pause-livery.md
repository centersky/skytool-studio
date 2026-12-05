# Pause Livery — 2026-10-30

User request: remove Livery for now; its current generated designs do not reliably identify
which actual vehicle part should receive the artwork. This is a bounded availability change,
not an implementation of intelligent vehicle understanding.

Change: keep internal definitions/data compatible but remove Livery from available navigation;
reject attempted entry; leave a previously open paused workspace through the existing view-only
transition; unmount the AI sidebar; block editor generation, reference analysis, conversational
edits and automatic variation application before requests or scene changes. Do not clear
authored imported artwork, UVs, materials, saved layout keys, history or existing project data.
Existing backend contracts remain compatible; there is no new editor access to those generators.

Verification scripts now expect five tabs and no Livery controls. The workspace browser check
attempts old generation/application callbacks and verifies they cannot replace the default scene.
UV split remains available in UV Editor. Credits UI checks continue wallet/admin/history/checkout
coverage; its former AI-based quote journey is explicitly marked not run while Livery is paused.

Validation: lint, 182 unit regressions, build + 14 API checks, workspace and resizable-layout
browser checks, production studio shell and credits wallet/admin/history/checkout UI checks
passed. `.local/livery-paused-workspaces/report.json` confirms five tabs, unchanged scene and
geometry, original fixture UV export and no browser errors. The old Livery entry/generation/
application callbacks were invoked by the isolated check and caused no scene replacement.
The credit quote journey formerly triggered by AI is marked `not_run_livery_paused`; it is
not reported as newly tested. No new native writer or intelligent part-placement claim.
