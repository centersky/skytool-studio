# Tasks: Blender Right-Click Context Menu & Keyboard Shortcuts

- [x] T001 Extend `src/utils/blenderMeshOps.ts` with `loop_cut` and `knife_cut` planar triangle splitting
- [x] T002 Create `src/components/BlenderContextMenu.tsx` with `BlenderContextMenu` and `BlenderShortcutsModal`
- [x] T003 Wire short right-click context menu trigger into `src/components/Viewport3D.tsx` without breaking OrbitControls pan
- [x] T004 Wire Outliner right-click trigger and Edit quick-strip cut buttons in `src/components/BlenderToolPanels.tsx`
- [x] T005 Wire Cut/Copy/Paste clipboard, Hide, `F2` Rename modal, Blender context menu, and expanded Blender keyboard shortcuts in `src/App.tsx`
- [x] T006 Add focused regression tests in `src/utils/rageFormats.test.ts` and verify `npm run lint`, `npm test`, `npm run test:api`
