# Feature Specification: Blender Right-Click Context Menu & Keyboard Shortcuts

**Feature Branch**: `014-blender-context-shortcuts`  
**Created**: 2026-12-04  
**Status**: Implemented  
**Input**: User request for a Blender-style right-click context menu in the studio (with Delete, Cut, and other Blender actions) plus Blender-style keyboard shortcuts.

## User Scenarios & Testing

### User Story 1 - Right-Click Blender Context Menu in 3D Viewport & Outliner (Priority: P1)

When working in the 3D Viewport or Scene Outliner, the user right-clicks to open a compact Blender-style context menu tailored to the active mode (`OBJECT`, `EDIT`, or Outliner row), allowing immediate access to Shade Smooth/Flat, Transform/Clear Transform, Duplicate, Cut/Copy/Paste, Loop Cut, Knife Cut, Extrude/Inset/Bevel/Subdivide, Flip Normals, Mirror X, Hide/Unhide/Isolate, Rename, Mode Switch, and Delete.

**Acceptance Scenarios**:
1. **Given** the Model workspace in `OBJECT` mode, **When** the user performs a short right-click in the 3D Viewport (movement <= 6px), **Then** the Object Context Menu opens at the cursor (selecting a hovered visible mesh if clicked) without interfering with right-drag camera panning.
2. **Given** `EDIT` mode, **When** the user right-clicks in the 3D Viewport, **Then** the Mesh Context Menu exposes Edit operations (`Extrude`, `Inset`, `Bevel`, `Loop Cut`, `Knife Cut`, `Subdivide`, `Shade Smooth/Flat`, `Flip Normals`, `Mirror X`, `Reset Mesh Geometry`, `Cut`, `Duplicate`, `Delete`).
3. **Given** the Scene Outliner, **When** the user right-clicks a part/bone row, **Then** the Outliner Context Menu opens for that part (`Select`, `Rename`, `Duplicate`, `Cut`, `Copy`, `Paste`, `Hide/Show`, `Isolate`, `Unhide All`, `Delete`).
4. **Given** Photoshoot mode, Visual UV Edit mode, or an open text input, **When** the user right-clicks, **Then** the modeling context menu does not override those specialized flows.

### User Story 2 - Real Cut Operations & Blender Keyboard Shortcuts (Priority: P1)

Users can trigger Blender-style keyboard shortcuts across object manipulation, clipboard Cut/Copy/Paste, real geometric Loop Cut / Knife Cut, camera views, shading/overlays, renaming, and view a shortcut reference modal.

**Acceptance Scenarios**:
1. **Given** a selected mesh in the editor, **When** the user invokes `Loop Cut` (`Ctrl+R`) or `Knife Cut` (`K`), **Then** `applyMeshEditOperation` splits crossing triangles along the cut plane while preserving valid winding, normals, and UVs.
2. **Given** a multi-part scene, **When** the user invokes `Cut` (`Ctrl+X`), `Copy` (`Ctrl+C`), and `Paste` (`Ctrl+V`), **Then** the part and its geometry are copied/cut and pasted with unique bone/id naming, while single-object scenes refuse destructive deletion/cut.
3. **Given** keyboard shortcuts (`Ctrl+B` Bevel, `Ctrl+R` Loop Cut, `K` Knife Cut, `Ctrl+M` Mirror X, `Alt+N` Flip Normals, `H`/`Shift+H`/`Alt+H`, `F2` Rename, `Numpad1/3/5/7/0` & `Ctrl+Numpad1` camera presets, `Z`/`Shift+Z`/`Alt+Z`/`Alt+Shift+Z`, `A` cycle selection, `?`/`F1` shortcuts help), **When** pressed outside inputs/menus/dialogs/workspace tabs, **Then** each action executes reliably without breaking workspace tab navigation or Photoshoot/Advanced UV modes.

## Requirements

- **FR-001**: Short right-click (`button === 2`, drag <= 6px) in 3D Viewport opens a clamped floating Blender context menu; right-click drag continues to pan `OrbitControls`.
- **FR-002**: Right-click on Scene Outliner items opens the context menu for the targeted part.
- **FR-003**: `blenderMeshOps.ts` implements real `'loop_cut'` and `'knife_cut'` triangle-plane splitting operations preserving outward winding and bounds safety.
- **FR-004**: Clipboard Cut (`Ctrl+X`), Copy (`Ctrl+C`), and Paste (`Ctrl+V`) duplicate/remove parts safely without allowing empty-scene deletion and without hijacking native text selection copy/cut.
- **FR-005**: Keyboard shortcut handler binds all advertised and standard Blender shortcuts (`Ctrl+B`, `Ctrl+R`, `K`, `Ctrl+M`, `Alt+N`, `H`, `Shift+H`, `F2`, `Z`, `Shift+Z`, `Alt+Shift+Z`, `T`, `A`, `Numpad1/3/5/7/0`, `Ctrl+Numpad1`, `?`/`F1`) while preserving input, menu, dialog, and `[data-workspace-tab]` focus guards.
- **FR-006**: Preserve native asset fidelity and Ready-to-Paint Mode A export guards (geometry edits are tracked in `customPartGeometries` and never alter immutable original YFT buffers).

## Success Criteria

- `npm run lint` passes with 0 TypeScript errors.
- `npm test` passes including focused unit tests for `loop_cut`, `knife_cut`, and Blender shortcut/context action invariants.
- `npm run test:api` passes with all 15 server/build checks green.
