# Vehicle Workspaces validation — 2026-10-30

## Result
All seven functional requirements and three success criteria are implemented within the existing
App/Three.js/panel architecture. No backend, parser, material writer, billing protocol or dependency
changes. The initial default Cube and existing Skytool SVG remain.

- Six accessible workspace tabs: Model, Livery, UV Editor, Materials, Lights, Photoshoot.
- One mounted 3D viewport; contextual compact toolbar; combined Scene Outliner/Properties dock,
  including original Lights and Photoshoot components. Hidden UV/AI/photo controls remain mounted.
- Per-workspace mode/gizmo/tool/property/dock/sidebar preferences restore within the editor session.
  Scene selection, authored data, history, lighting preferences, UV drafts and photo settings persist.
- Import through File; credits/account top-right; primary native export and format menu bottom-right.
  Existing secondary File export aliases, export dialogs and all handlers are retained.
- Original resizable panel infrastructure/storage keys retained. Livery can enable split UV; UV Editor
  opens split view directly. Draft exports stay blocked; footer links back to unsaved UV work.
- Workspace tabs support roving focus, arrows, Home/End. Tab focus traversal no longer triggers a mesh
  edit shortcut while a tab/button is focused. Existing viewport shortcuts remain. Import and short PNG
  capture temporarily lock navigation; offline render controls stay mounted when concealed.

## Checks performed
- `npm run lint`: passed.
- `npm test`: 182 regressions passed.
- `npm run test:api`: production build + 14 API checks passed.
- `npm run verify:workspaces`: passed in isolated headless Edge against Vite. File chooser import of
  an actual glTF regression fixture; non-default material edit; six workspace round trips; mode/gizmo
  restoration; exact source UV Float32 values and source triangle count in bottom-menu GLB export;
  account/exports placement; split view; keyboard navigation; viewport at 1600/900/600; no browser errors.
- `verify:workspaces -- g65amg.yft g65amg.ytd`: passed with the user's actual G65 model/dictionary.
  Enabled real emergency preview before transitions, chose non-default photo lighting/resolution and
  seeded a genuine bounded UV island draft through the editor's React transaction state. Every workspace
  preserved project data, original file SHA-256, draft transform/preview and the same vehicle geometry
  object UUIDs/counts. Native UV changes were not saved/exported. This tests concealment/draft retention,
  rather than claiming a new native writer round trip. Screenshots/report: `.local/workspaces-native/`.
- `npm run verify:layout`: passed pointer/keyboard resizing, neighbor reflow, persistence/reset,
  desktop and stacked 1600/900/600 layouts and exact renderer resizing. `.local/workspace-layout/`.
- `npm run verify:studio-shell`: passed production branding, deferred GLTF code, real cube/fixture
  import/export, exact fixture UVs, invalid-input preservation and panel access. `.local/studio-shell/`.
- `npm run verify:credits:browser`: passed cost confirmation/cancellation, exact input request binding,
  wallet/admin/history/package/refund/checkout UI contracts at their new account placement. External
  payment responses remain fixtures; no live purchase was made. `.local/credits-ui/`.

Early verification had a fixture-name assumption and a concurrent software-WebGL screenshot timeout;
correcting the fixture assertion and using the available D3D11 renderer completed the checks. No parser
or geometry workaround was introduced. Screenshots were visually reviewed for desktop context/action
placement. Existing Vite bundle-size warning remains.

## Boundaries
This is a workspace/navigation redesign. It does not add project persistence across page reloads,
new exports/native shader support or a new renderer. Layout sizes persist as before; UI preferences
and in-memory project data persist while switching workspaces in the current app session.
No new Cycles render, native UV save/export, OpenIV/CodeWalker GUI or FiveM runtime verification was
claimed. Long offline jobs remain in their original mounted component and backend lifecycle.

## Spec analysis / convergence
7 FR + 3 SC + 3 user stories + 10 tasks reviewed against five constitution principles. Full task
coverage, no unresolved ambiguity or asset/backend scope conflicts. Source review confirmed all original
property tabs remain reachable in relevant workspaces, the viewport and draft editor stay mounted,
hidden light playback is gated without clearing its preference and export guards still reject drafts.
No remaining implementation tasks were found; lifecycle hooks are empty.
