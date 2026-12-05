# Implementation Plan: Blender Right-Click Context Menu & Keyboard Shortcuts

## Technical Approach

1. **Mesh Cut Geometry (`src/utils/blenderMeshOps.ts`)**:
   - Extend `MeshEditOperationType` with `'loop_cut' | 'knife_cut'`.
   - Implement `splitTrianglesByPlane(positions, nx, ny, nz, offset)` to cleanly split triangles crossing a plane into 2 or 3 valid CCW triangles while leaving non-crossing triangles intact and enforcing the existing `36000` float vertex-safety cap.
   - `'loop_cut'` slices across the midpoint of the mesh's longest horizontal axis (`X` or `Z`); `'knife_cut'` slices diagonally across the mesh bounding center.

2. **Context Menu & Shortcuts Reference UI (`src/components/BlenderContextMenu.tsx`)**:
   - Create a reusable Blender-themed floating context menu (`BlenderContextMenu`) supporting `object`, `edit`, and `outliner` variants, viewport-edge clamping, `Escape` / outside-click dismissal, and keyboard shortcut badges.
   - Create `BlenderShortcutsModal` (`?` / `F1` / View menu) documenting active Skytool Blender shortcuts.

3. **Viewport & Outliner Triggers (`src/components/Viewport3D.tsx`, `src/components/BlenderToolPanels.tsx`)**:
   - Suppress browser native `contextmenu` on the WebGL canvas when `onContextMenuRequest` is passed, and open the menu on short right-click (`e.button === 2 && dist <= 6`) so `OrbitControls` right-drag panning continues to work normally.
   - Add `onPartContextMenu` to Outliner part/bone rows and update the Left Tool Shelf Edit strip with Loop Cut (`Ctrl+R`) and Knife Cut (`K`).

4. **State, Clipboard, Rename Dialog & Shortcuts (`src/App.tsx`)**:
   - Add Cut / Copy / Paste part clipboard handlers (`handleCopySelectedPart`, `handleCutSelectedPart`, `handlePastePart`), `handleHideSelectedPart`, and an inline `F2` Rename dialog.
   - Wire `Object`, `Edit`, and `Outliner` context menu actions and expanded Blender keyboard shortcuts into `App.tsx`, keeping Photoshoot, Advanced UV, input fields, menus, dialogs, and `[data-workspace-tab]` guards intact.
