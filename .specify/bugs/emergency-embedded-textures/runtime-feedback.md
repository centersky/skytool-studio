# Runtime follow-up — 2026-10-26

The user reports that `newamg_blue_fixed_2026-10-26.zip` crashes during spawn on the server. Prior offline/browser results are retained as history and do not establish runtime success. Saved dump analysis identifies `g65amg_hi.yft`, a null main drawable during relocation, and a loader page-map discrepancy against the exported RSC7 header. Investigation and a fresh-resource packaging workaround are recorded under `.specify/bugs/emergency-yft-spawn-crash/`. New runtime verification remains pending.
