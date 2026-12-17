# Validation

- TypeScript check, production build, all 263 unit tests, and all 24 API tests passed.
- Workspace navigation and desktop/stacked layout passed in Edge. The layout check waits for the renderer to match the editor size after dragging.
- The CAS 20 Turzovka YFT and YTD exposed extras 1, 2, 3, 7, 8, 9, 10, 11, and 12. Extra 10 used the authored `extra_ten` bone.
- Each of the seven shutter controls independently hid and restored its 3D geometry. The browser check compared effective visibility and geometry identity across all 163 meshes after each toggle.
- The browser check confirmed Outliner synchronization, keyboard operation, workspace persistence, Show all, and the empty state after creating a new scene. SHA-256 hashes of the imported YFT and YTD matched before and after the check.
- This feature uses the existing scene visibility control. The FiveM spawn configuration and native export rules retain their current behavior.
