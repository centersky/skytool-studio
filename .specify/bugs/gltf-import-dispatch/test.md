# Bug Verification: Static glTF import dispatch

- Slug: gltf-import-dispatch (from assessment/fix context)
- Tested: 2026-10-25
- Assessment: ./assessment.md
- Fix: ./fix.md
- Result: verified

## Summary

Ordinary static glTF reaches the actual lazy GLTFLoader, is validated once and replaces
the scene only after success. The production browser imports/exports an explicit ordinary
triangle fixture with unchanged Float32 UVs; empty input preserves that actual model.
Native YFT/YTD dispatch and writers were not changed.

## Checks Performed

| Check | Command / Action | Result | Notes |
| --- | --- | --- | --- |
| Type-check | `npm run lint` | pass | Final source and browser regression. |
| Existing regression suite | `npm test` | pass | 136 passed, 0 failed. |
| API / production build | `npm run test:api` | pass | 12 passed; existing bundle-size advisory remains. |
| Production browser | `npm run verify:studio-shell` | pass | Isolated production server, Edge/D3D11. No loader/exporter chunk at startup; each loads only when used. Actual cube exports 12 triangle faces; line primitives are not counted as triangles. |
| Real import/export regression | Explicit ordinary 1-triangle glTF fixture | pass | Re-export has exactly 1 triangle and byte-equivalent Float32 UV values. This is parser test data, not a fake GTA model. |
| Rejected import | Empty glTF scene after successful import | pass | Import fails and subsequent actual export still has the previous 1 triangle. |
| Existing UI | Production browser panel operations | pass | Skytool menu/title/logo, AI/Emergency panels, XML preview; Clouds/Voronoi absent. No page errors. |
| Layout | `npm run verify:layout` | pass on independent rerun | Pointer/keyboard splitters, reflow, persistence/reset, 600/900/1600px layouts and renderer sizing. First concurrent run failed immediate renderer-resize assertion; no product/test thresholds were changed. |
| Full glTF material/animation or GTA runtime | Not performed | not-run | Static paint preview only. No native asset writer or game compatibility claims. |

## Output Excerpts

Production report `.local/studio-shell/report.json`: completed=true,
gltfDeferredAtStartup=true, exportedCubeTriangles=12, importedFixtureTriangles=1,
sourceUvsPreserved=true, rejectedInputPreservesScene=true, optionalPanels=true,
xmlPreview=true, errors=[]. Screenshot: `.local/studio-shell/skytool.png`.
Layout report: `.local/layout-verification/report.json`.

## Residual Risks

Animated/skinned/instanced scenes are explicitly unsupported and rejected. Static glTF
still uses the normalized paint-preview path, not full authored glTF materials or native
GTA model conversion. The browser fixture does not certify every third-party glTF asset.

## Recommendation

Close this dispatch bug. Keep the real production import/export/UV/rejection regression
when changing optional GLTF loading or scene replacement.
