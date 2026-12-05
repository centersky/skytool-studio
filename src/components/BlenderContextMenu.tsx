import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Clipboard,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FlipHorizontal,
  Grid,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Scaling,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { BlenderInteractionMode } from '../utils/blenderMeshOps';

export type BlenderContextActionId =
  | 'shade_smooth'
  | 'shade_flat'
  | 'gizmo_move'
  | 'gizmo_rotate'
  | 'gizmo_scale'
  | 'clear_location'
  | 'clear_rotation'
  | 'clear_scale'
  | 'snap_to_ground'
  | 'duplicate'
  | 'cut_object'
  | 'copy_object'
  | 'paste_object'
  | 'extrude'
  | 'inset'
  | 'bevel'
  | 'loop_cut'
  | 'knife_cut'
  | 'subdivide'
  | 'flip_normals'
  | 'mirror_x'
  | 'reset_mesh'
  | 'open_add_menu'
  | 'rename'
  | 'toggle_hide'
  | 'unhide_all'
  | 'isolate'
  | 'toggle_mode'
  | 'frame_selected'
  | 'open_snap_menu'
  | 'delete'
  | 'open_shortcuts';

export interface BlenderContextMenuProps {
  x: number;
  y: number;
  source: 'viewport' | 'outliner';
  interactionMode: BlenderInteractionMode;
  partName: string;
  partVisible: boolean;
  canDelete: boolean;
  hasClipboard: boolean;
  modelWorkspace: boolean;
  onAction: (action: BlenderContextActionId) => void;
  onClose: () => void;
}

interface MenuEntry {
  kind?: 'divider' | 'label';
  id?: BlenderContextActionId;
  label: string;
  shortcut?: string;
  icon?: React.FC<{ className?: string }>;
  disabled?: boolean;
  danger?: boolean;
  accent?: boolean;
}

export const BlenderContextMenu: React.FC<BlenderContextMenuProps> = ({
  x,
  y,
  source,
  interactionMode,
  partName,
  partVisible,
  canDelete,
  hasClipboard,
  modelWorkspace,
  onAction,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad));
    setPos({ left, top });
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') || []
        );
        if (!items.length) return;
        e.preventDefault();
        e.stopPropagation();
        const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (currentIdx + 1) % items.length
            : (currentIdx - 1 + items.length) % items.length;
        items[nextIdx]?.focus();
      }
    };
    const handleBlur = () => onClose();

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [onClose]);

  const isEdit = source === 'viewport' && interactionMode === 'EDIT';
  const title =
    source === 'outliner'
      ? 'Outliner Context Menu'
      : isEdit
        ? 'Mesh Context Menu'
        : 'Object Context Menu';

  const entries: MenuEntry[] =
    source === 'outliner'
      ? [
          { id: 'rename', label: 'Rename...', shortcut: 'F2', icon: Edit3 },
          { id: 'duplicate', label: 'Duplicate', shortcut: 'Shift+D', icon: Copy, disabled: !modelWorkspace },
          { id: 'cut_object', label: 'Cut', shortcut: 'Ctrl+X', icon: Scissors, disabled: !modelWorkspace || !canDelete },
          { id: 'copy_object', label: 'Copy', shortcut: 'Ctrl+C', icon: Copy, disabled: !modelWorkspace },
          { id: 'paste_object', label: 'Paste', shortcut: 'Ctrl+V', icon: Clipboard, disabled: !modelWorkspace || !hasClipboard },
          { kind: 'divider', label: '' },
          { id: 'toggle_hide', label: partVisible ? 'Hide in Viewport' : 'Show in Viewport', shortcut: 'H', icon: partVisible ? EyeOff : Eye },
          { id: 'unhide_all', label: 'Unhide All Objects', shortcut: 'Alt+H', icon: Eye },
          { id: 'isolate', label: 'Toggle Local View (Isolate)', shortcut: '/', icon: Layers },
          { id: 'frame_selected', label: 'Frame Selected', shortcut: 'Numpad .', icon: Maximize2 },
          { kind: 'divider', label: '' },
          { id: 'delete', label: 'Delete', shortcut: 'X', icon: Trash2, disabled: !canDelete, danger: true },
        ]
      : isEdit
        ? [
            { id: 'extrude', label: 'Extrude Faces', shortcut: 'E', icon: Maximize2, accent: true },
            { id: 'inset', label: 'Inset Faces', shortcut: 'I', icon: Minimize2 },
            { id: 'bevel', label: 'Bevel Edges', shortcut: 'Ctrl+B', icon: Scissors },
            { id: 'loop_cut', label: 'Loop Cut (Bisect)', shortcut: 'Ctrl+R', icon: Scissors, accent: true },
            { id: 'knife_cut', label: 'Knife Cut (Diagonal)', shortcut: 'K', icon: Scissors },
            { id: 'subdivide', label: 'Subdivide', icon: Grid },
            { kind: 'divider', label: '' },
            { id: 'shade_smooth', label: 'Shade Smooth', icon: Sparkles },
            { id: 'shade_flat', label: 'Shade Flat', icon: Sparkles },
            { id: 'flip_normals', label: 'Flip Normals', shortcut: 'Alt+N', icon: RotateCcw },
            { id: 'mirror_x', label: 'Mirror X-Axis', shortcut: 'Ctrl+M', icon: FlipHorizontal },
            { id: 'reset_mesh', label: 'Reset Mesh Geometry', icon: RotateCcw },
            { kind: 'divider', label: '' },
            { id: 'cut_object', label: 'Cut Object', shortcut: 'Ctrl+X', icon: Scissors, disabled: !canDelete },
            { id: 'duplicate', label: 'Duplicate Object', shortcut: 'Shift+D', icon: Copy },
            { id: 'toggle_mode', label: 'Switch to Object Mode', shortcut: 'Tab', icon: Edit3 },
            { id: 'delete', label: 'Delete Object', shortcut: 'X', icon: Trash2, disabled: !canDelete, danger: true },
          ]
        : [
            { id: 'shade_smooth', label: 'Shade Smooth', icon: Sparkles, disabled: !modelWorkspace },
            { id: 'shade_flat', label: 'Shade Flat', icon: Sparkles, disabled: !modelWorkspace },
            { kind: 'divider', label: '' },
            { id: 'gizmo_move', label: 'Move', shortcut: 'G', icon: Move, disabled: !modelWorkspace },
            { id: 'gizmo_rotate', label: 'Rotate', shortcut: 'R', icon: RotateCw, disabled: !modelWorkspace },
            { id: 'gizmo_scale', label: 'Scale', shortcut: 'S', icon: Scaling, disabled: !modelWorkspace },
            { id: 'clear_location', label: 'Clear Location', shortcut: 'Alt+G', icon: RotateCcw, disabled: !modelWorkspace },
            { id: 'clear_rotation', label: 'Clear Rotation', shortcut: 'Alt+R', icon: RotateCcw, disabled: !modelWorkspace },
            { id: 'clear_scale', label: 'Clear Scale', shortcut: 'Alt+S', icon: RotateCcw, disabled: !modelWorkspace },
            { id: 'snap_to_ground', label: 'Snap to Ground', icon: RotateCcw, disabled: !modelWorkspace },
            { id: 'open_snap_menu', label: 'Snap Menu...', shortcut: 'Shift+S', icon: Move, disabled: !modelWorkspace },
            { kind: 'divider', label: '' },
            { id: 'duplicate', label: 'Duplicate Objects', shortcut: 'Shift+D', icon: Copy, disabled: !modelWorkspace },
            { id: 'cut_object', label: 'Cut', shortcut: 'Ctrl+X', icon: Scissors, disabled: !modelWorkspace || !canDelete },
            { id: 'copy_object', label: 'Copy Objects', shortcut: 'Ctrl+C', icon: Copy, disabled: !modelWorkspace },
            { id: 'paste_object', label: 'Paste Objects', shortcut: 'Ctrl+V', icon: Clipboard, disabled: !modelWorkspace || !hasClipboard },
            { kind: 'divider', label: '' },
            { id: 'loop_cut', label: 'Loop Cut (Bisect)', shortcut: 'Ctrl+R', icon: Scissors, disabled: !modelWorkspace },
            { id: 'knife_cut', label: 'Knife Cut (Diagonal)', shortcut: 'K', icon: Scissors, disabled: !modelWorkspace },
            { id: 'mirror_x', label: 'Mirror X-Axis', shortcut: 'Ctrl+M', icon: FlipHorizontal, disabled: !modelWorkspace },
            { id: 'open_add_menu', label: 'Add Primitive / Part...', shortcut: 'Shift+A', icon: Plus, disabled: !modelWorkspace },
            { kind: 'divider', label: '' },
            { id: 'rename', label: 'Rename...', shortcut: 'F2', icon: Edit3 },
            { id: 'toggle_hide', label: partVisible ? 'Hide Selected' : 'Show Selected', shortcut: 'H', icon: partVisible ? EyeOff : Eye },
            { id: 'unhide_all', label: 'Unhide All', shortcut: 'Alt+H', icon: Eye },
            { id: 'isolate', label: 'Toggle Local View', shortcut: '/', icon: Layers },
            { id: 'frame_selected', label: 'Frame Selected', shortcut: 'F / .', icon: Maximize2 },
            ...(modelWorkspace
              ? [{ id: 'toggle_mode' as const, label: 'Switch to Edit Mode', shortcut: 'Tab', icon: Edit3 }]
              : []),
            { id: 'open_shortcuts', label: 'Keyboard Shortcuts...', shortcut: '?', icon: Keyboard },
            { kind: 'divider', label: '' },
            { id: 'delete', label: 'Delete', shortcut: 'X', icon: Trash2, disabled: !modelWorkspace || !canDelete, danger: true },
          ];

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={title}
      data-testid="blender-context-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[90] w-60 bg-[#252525]/98 backdrop-blur-sm border border-[#444444] rounded shadow-2xl py-1 text-[11px] font-sans select-none"
    >
      <div className="px-3 py-1 border-b border-[#363636] flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold text-[#D8D8D8] tracking-wide truncate">{title}</span>
        <span className="text-[9px] font-mono text-[#FF8800] truncate max-w-[92px]">{partName}</span>
      </div>

      <div className="max-h-[70vh] overflow-y-auto py-0.5">
        {entries.map((entry, idx) => {
          if (entry.kind === 'divider') {
            return <div key={`div_${idx}`} className="my-1 border-t border-[#363636]" />;
          }
          const Icon = entry.icon;
          const actionId = entry.id!;
          return (
            <button
              key={actionId}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              onClick={() => {
                onAction(actionId);
                onClose();
              }}
              className={`w-full px-2.5 py-1 text-left flex items-center justify-between gap-2 transition-colors outline-none focus-visible:bg-[#4772B3] focus-visible:text-white ${
                entry.disabled
                  ? 'text-[#666666] cursor-not-allowed'
                  : entry.danger
                    ? 'text-[#E06C75] hover:bg-[#4772B3] hover:text-white'
                    : entry.accent
                      ? 'text-[#FFAA44] hover:bg-[#4772B3] hover:text-white'
                      : 'text-[#E5E5E5] hover:bg-[#4772B3] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0 opacity-85" />}
                <span className="truncate">{entry.label}</span>
              </span>
              {entry.shortcut && (
                <span className="text-[9px] font-mono text-[#9A9A9A] shrink-0">{entry.shortcut}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Selection & Transform',
    items: [
      ['W', 'Select Box Tool'],
      ['Shift + Space / Shift + C', '3D Cursor / Reset Cursor'],
      ['G / R / S', 'Move / Rotate / Scale Gizmo'],
      ['Shift + X / Y / Z', 'Lock Transform Axis'],
      ['Shift + S', 'Snap Menu (Selection / Cursor)'],
      ['Alt + G / R / S', 'Clear Location / Rotation / Scale'],
      ['T', 'Transform Gizmo (Cycle)'],
      ['D / M', 'Annotate / Measure Ruler'],
      ['A', 'Select Next Object'],
      ['Esc', 'Cancel Tool / Reset to Select'],
    ],
  },
  {
    title: 'Object & Clipboard',
    items: [
      ['Right-Click', 'Blender Context Menu (Viewport & Outliner)'],
      ['Shift + A', 'Add Primitive / Vehicle Part'],
      ['Shift + D / Ctrl + D', 'Duplicate Object'],
      ['Ctrl + X / C / V', 'Cut / Copy / Paste Object'],
      ['X / Delete', 'Delete Selected Object'],
      ['F2', 'Rename Selected Object / Bone'],
    ],
  },
  {
    title: 'Edit Mode & Mesh Cut',
    items: [
      ['Tab', 'Toggle Object / Edit Mode'],
      ['E', 'Extrude Faces'],
      ['I', 'Inset Faces'],
      ['Ctrl + B / B', 'Bevel Edges'],
      ['Ctrl + R', 'Loop Cut (Bisect Plane)'],
      ['K', 'Knife Cut (Diagonal Split)'],
      ['Ctrl + M', 'Mirror X-Axis'],
      ['Alt + N', 'Flip Normals'],
    ],
  },
  {
    title: 'Viewport, Visibility & History',
    items: [
      ['Numpad 1 / 3 / 7', 'Front / Right / Top View'],
      ['Ctrl + Numpad 1', 'Back (Rear) View'],
      ['Numpad 5 / 0', 'User Perspective'],
      ['Numpad . / F', 'Frame Selected Part'],
      ['H / Alt + H', 'Hide Selected / Unhide All'],
      ['/  or  Shift + H', 'Toggle Local View (Isolate)'],
      ['Z / Shift + Z', 'Cycle Shading / Toggle Wireframe'],
      ['Alt + Z / Alt+Shift+Z', 'Toggle X-Ray / Toggle Overlays'],
      ['N', 'Toggle N-Panel Sidebar'],
      ['Ctrl + Z / Y', 'Undo / Redo'],
      ['? / F1', 'Open Keyboard Shortcuts'],
    ],
  },
];

export const BlenderShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Blender Keyboard Shortcuts"
      data-testid="blender-shortcuts-modal"
      className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#252525] border border-[#444444] rounded-md shadow-2xl overflow-hidden text-[#E5E5E5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 bg-[#1E1E1E] border-b border-[#383838] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#FF8800]" />
            <h2 className="text-xs font-semibold tracking-wide">Skytool Blender Shortcuts & Context Menu</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 rounded hover:bg-[#383838] text-[#AAAAAA] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto text-[11px]">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="bg-[#1D1D1D] border border-[#343434] rounded p-3 space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FF8800]">
                {group.title}
              </div>
              <div className="space-y-1.5">
                {group.items.map(([keys, desc]) => (
                  <div key={keys} className="flex items-center justify-between gap-2">
                    <span className="text-[#CCCCCC]">{desc}</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-[#2D2D2D] border border-[#444444] text-[10px] font-mono text-[#E5E5E5] shrink-0">
                      {keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
