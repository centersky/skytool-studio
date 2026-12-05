import React, { useRef, useState } from 'react';
import { ResizeHandle, ResizableSection, useElementSize, usePanelSize } from './ResizablePanels';
import {
  BlenderInteractionMode,
  BlenderModifierItem,
  BlenderModifierType,
  CustomPartPrimitiveType,
  MeshEditOperationType,
} from '../utils/blenderMeshOps';
import {
  generateCodeWalkerYftXml,
  RAGE_SHADER_DESCRIPTIONS,
  RageMaterialSpec,
  RageShaderId,
  UvProjectionMode,
  VehiclePartSpec,
  VehicleRigState,
  YftMetadataSummary,
  YtdTextureEntry,
} from '../utils/rageFormats';
import {
  StudioEnvironmentId,
} from '../utils/vehiclePresets';
import { CameraPresetId, GizmoModeId, ShadingModeId } from './Viewport3D';
import type { StudioWorkspaceId } from '../utils/studioWorkspace';
import { LeftToolShowcase, type LeftShowcaseToolId } from './LeftToolShowcase';
import { StudioSlider } from './StudioSlider';
import {
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileCode,
  FlipHorizontal,
  FolderOpen,
  Globe,
  Grid,
  Hand,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer,
  Move,
  Palette,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Ruler,
  Scaling,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Triangle,
  Upload,
  Wrench,
  ZoomIn,
} from 'lucide-react';

export type BlenderPropertiesTabId =
  | 'tool'
  | 'render'
  | 'output'
  | 'world'
  | 'object'
  | 'modifiers'
  | 'data'
  | 'material'
  | 'texture';

interface BlenderLeftToolShelfProps {
  workspace?: StudioWorkspaceId;
  interactionMode: BlenderInteractionMode;
  gizmoMode: GizmoModeId;
  activeLeftTool: string;
  onSelectLeftTool: (toolId: string) => void;
  onChangeInteractionMode: (mode: BlenderInteractionMode) => void;
  onChangeGizmoMode: (mode: GizmoModeId) => void;
  onMeshOperation: (op: MeshEditOperationType) => void;
  onResetPartMesh: () => void;
  onAddCustomModPart: (modType: CustomPartPrimitiveType) => void;
}

export const BlenderLeftToolShelf: React.FC<BlenderLeftToolShelfProps> = ({
  workspace = 'model',
  interactionMode,
  gizmoMode,
  activeLeftTool,
  onSelectLeftTool,
  onChangeGizmoMode,
  onMeshOperation,
  onResetPartMesh,
  onAddCustomModPart,
}) => {
  const [hoveredShowcase, setHoveredShowcase] = useState<{
    id: LeftShowcaseToolId;
    top: number;
    left: number;
  } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const scheduleShowcase = (id: LeftShowcaseToolId, target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hoveredShowcase) {
      setHoveredShowcase({ id, top: rect.top, left: rect.right + 10 });
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredShowcase({ id, top: rect.top, left: rect.right + 10 });
      hoverTimerRef.current = null;
    }, 180);
  };

  const clearShowcase = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredShowcase(null);
  };

  const coreTools: Array<{
    id: LeftShowcaseToolId;
    label: string;
    icon: React.FC<{ className?: string }>;
    onClick: () => void;
    active: boolean;
    dividerBefore?: boolean;
  }> = [
    {
      id: 'select_box',
      label: 'Select Box (W)',
      icon: MousePointer,
      onClick: () => {
        onSelectLeftTool('select_box');
        onChangeGizmoMode('select');
      },
      active: gizmoMode === 'select' && activeLeftTool === 'select_box',
    },
    {
      id: 'cursor',
      label: 'Cursor (Shift+Space)',
      icon: Crosshair,
      onClick: () => {
        onSelectLeftTool(activeLeftTool === 'cursor' ? 'select_box' : 'cursor');
        onChangeGizmoMode('select');
      },
      active: activeLeftTool === 'cursor',
    },
    {
      id: 'move',
      label: 'Move (G)',
      icon: Move,
      onClick: () => {
        onSelectLeftTool('move');
        onChangeGizmoMode('translate');
      },
      active: gizmoMode === 'translate' && activeLeftTool !== 'transform',
      dividerBefore: true,
    },
    {
      id: 'rotate',
      label: 'Rotate (R)',
      icon: RotateCw,
      onClick: () => {
        onSelectLeftTool('rotate');
        onChangeGizmoMode('rotate');
      },
      active: gizmoMode === 'rotate' && activeLeftTool !== 'transform',
    },
    {
      id: 'scale',
      label: 'Scale (S)',
      icon: Scaling,
      onClick: () => {
        onSelectLeftTool('scale');
        onChangeGizmoMode('scale');
      },
      active: gizmoMode === 'scale' && activeLeftTool !== 'transform',
    },
    {
      id: 'transform',
      label: 'Transform Gizmo (T)',
      icon: Sliders,
      onClick: () => {
        if (activeLeftTool === 'transform') {
          const nextMode: GizmoModeId =
            gizmoMode === 'translate' ? 'rotate' : gizmoMode === 'rotate' ? 'scale' : 'translate';
          onChangeGizmoMode(nextMode);
        } else {
          onSelectLeftTool('transform');
          onChangeGizmoMode('translate');
        }
      },
      active: activeLeftTool === 'transform',
    },
    {
      id: 'annotate',
      label: 'Annotate (D)',
      icon: PenTool,
      onClick: () => {
        onSelectLeftTool(activeLeftTool === 'annotate' ? 'select_box' : 'annotate');
        onChangeGizmoMode('select');
      },
      active: activeLeftTool === 'annotate',
      dividerBefore: true,
    },
    {
      id: 'measure',
      label: 'Measure (M)',
      icon: Ruler,
      onClick: () => {
        onSelectLeftTool(activeLeftTool === 'measure' ? 'select_box' : 'measure');
        onChangeGizmoMode('select');
      },
      active: activeLeftTool === 'measure',
    },
    {
      id: 'add_cube',
      label: 'Add Cube',
      icon: Box,
      onClick: () => {
        onSelectLeftTool('select_box');
        onAddCustomModPart('blender_cube');
      },
      active: false,
    },
  ];

  const editStripTools: Array<{
    id: LeftShowcaseToolId;
    label: string;
    icon: React.FC<{ className?: string }>;
    iconClass?: string;
    active?: boolean;
    onClick: () => void;
    toneClass?: string;
  }> = [
    {
      id: 'extrude_out',
      label: 'Extrude Region (E)',
      icon: Maximize2,
      onClick: () => onMeshOperation('extrude_out'),
      toneClass:
        interactionMode === 'EDIT'
          ? 'bg-[#4772B3]/40 hover:bg-[#4772B3] text-[#FF8800] hover:text-white border border-[#4772B3]/60'
          : undefined,
    },
    {
      id: 'inset_deflate',
      label: 'Inset Faces (I)',
      icon: Minimize2,
      onClick: () => onMeshOperation('inset_deflate'),
    },
    {
      id: 'bevel_chamfer',
      label: 'Bevel (Ctrl+B)',
      icon: Scissors,
      onClick: () => onMeshOperation('bevel_chamfer'),
    },
    {
      id: 'loop_cut',
      label: 'Loop Cut (Ctrl+R)',
      icon: Scissors,
      iconClass: 'rotate-90',
      active: activeLeftTool === 'loop_cut',
      onClick: () => {
        onSelectLeftTool(activeLeftTool === 'loop_cut' ? 'select_box' : 'loop_cut');
        onChangeGizmoMode('select');
      },
      toneClass: activeLeftTool === 'loop_cut' ? undefined : 'bg-[#333333] hover:bg-[#444444] text-[#FFAA44]',
    },
    {
      id: 'knife_cut',
      label: 'Knife Cut (K)',
      icon: PenTool,
      active: activeLeftTool === 'knife_cut',
      onClick: () => {
        onSelectLeftTool(activeLeftTool === 'knife_cut' ? 'select_box' : 'knife_cut');
        onChangeGizmoMode('select');
      },
      toneClass: activeLeftTool === 'knife_cut' ? undefined : 'bg-[#333333] hover:bg-[#444444] text-[#FF8866]',
    },
    {
      id: 'subdivide',
      label: 'Subdivide Mesh',
      icon: Grid,
      onClick: () => onMeshOperation('subdivide'),
    },
    {
      id: 'mirror_x',
      label: 'Mirror X-Axis (Ctrl+M)',
      icon: FlipHorizontal,
      onClick: () => onMeshOperation('mirror_x'),
    },
    {
      id: 'shade_smooth',
      label: 'Shade Smooth',
      icon: Sparkles,
      onClick: () => onMeshOperation('shade_smooth'),
    },
  ];

  return (
    <>
    <aside
      aria-label="Skytool Left Toolbar (T-Panel)"
      onMouseLeave={clearShowcase}
      className="absolute top-2 left-2 z-20 flex flex-col gap-1 bg-[#282828]/95 border border-[#181818] rounded p-1 shadow-lg w-[42px] sm:w-[44px] max-h-[calc(100%_-_16px)] overflow-y-auto [scrollbar-width:thin]"
    >
      {coreTools.filter(tool => workspace === 'model' || ['select_box', ...(workspace === 'livery' ? ['cursor', 'annotate', 'measure'] : workspace === 'uv' || workspace === 'materials' ? ['measure'] : [])].includes(tool.id)).map((tool) => {
        const Icon = tool.icon;
        return (
          <React.Fragment key={tool.id}>
            {tool.dividerBefore && <div className="h-[1px] bg-[#3D3D3D] my-0.5" />}
            <button
              type="button"
              aria-label={tool.label}
              onMouseEnter={(e) => scheduleShowcase(tool.id, e.currentTarget)}
              onMouseLeave={clearShowcase}
              onFocus={(e) => scheduleShowcase(tool.id, e.currentTarget)}
              onBlur={clearShowcase}
              onClick={() => { clearShowcase(); tool.onClick(); }}
              className={`w-full h-8 rounded flex items-center justify-center transition-colors ${
                tool.active
                  ? 'bg-[#4772B3] text-white shadow-inner'
                  : 'bg-[#383838] hover:bg-[#444444] text-[#D8D8D8]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
            </button>
          </React.Fragment>
        );
      })}

      {/* Edit Mode / Mesh Operations Quick Strip */}
      {workspace === 'model' && <>
      <div className="h-[1px] bg-[#3D3D3D] my-0.5" />
      {editStripTools.map((tool) => {
        const Icon = tool.icon;
        return (
          <button
            key={tool.id}
            type="button"
            aria-label={tool.label}
            onMouseEnter={(e) => scheduleShowcase(tool.id, e.currentTarget)}
            onMouseLeave={clearShowcase}
            onFocus={(e) => scheduleShowcase(tool.id, e.currentTarget)}
            onBlur={clearShowcase}
            onClick={() => { clearShowcase(); tool.onClick(); }}
            className={`w-full h-7 rounded flex items-center justify-center transition-colors ${
              tool.active
                ? 'bg-[#FF8800] text-[#181818] shadow-inner'
                : tool.toneClass || 'bg-[#333333] hover:bg-[#444444] text-[#CCCCCC]'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${tool.iconClass || ''}`} />
          </button>
        );
      })}
      <button
        type="button"
        aria-label="Reset Mesh Geometry"
        onMouseEnter={(e) => scheduleShowcase('reset_mesh', e.currentTarget)}
        onMouseLeave={clearShowcase}
        onFocus={(e) => scheduleShowcase('reset_mesh', e.currentTarget)}
        onBlur={clearShowcase}
        onClick={() => { clearShowcase(); onResetPartMesh(); }}
        className="w-full h-6 rounded bg-[#242424] hover:bg-[#383838] text-[#999999] hover:text-white flex items-center justify-center transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
      </>}
    </aside>
    {hoveredShowcase && (
      <LeftToolShowcase
        toolId={hoveredShowcase.id}
        top={hoveredShowcase.top}
        left={hoveredShowcase.left}
      />
    )}
    </>
  );
};

interface BlenderViewportGizmoProps {
  cameraPreset: CameraPresetId;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  showNPanel: boolean;
  onToggleNPanel: () => void;
  selectedPart: VehiclePartSpec | undefined;
  onUpdatePartTransform: (
    partId: string,
    posOffset: [number, number, number],
    rotOffset: [number, number, number],
    scaleMult: [number, number, number]
  ) => void;
  showCollisionWireframe?: boolean;
  showSkeletonBones?: boolean;
  onToggleCollisionWireframe?: () => void;
  onToggleSkeletonBones?: () => void;
  onRenameBone?: (partId: string, newBoneName: string) => void;
  rigState?: VehicleRigState;
  onUpdateRigState?: (patch: Partial<VehicleRigState>) => void;
  vehicleName?: string;
  partsCount?: number;
}

export const BlenderViewportGizmoAndNav: React.FC<BlenderViewportGizmoProps> = ({
  cameraPreset,
  onSelectCameraPreset,
  showNPanel,
  onToggleNPanel,
  selectedPart,
  onUpdatePartTransform,
  showCollisionWireframe = false,
  showSkeletonBones = false,
  onToggleCollisionWireframe,
  onToggleSkeletonBones,
  onRenameBone,
  rigState,
  onUpdateRigState,
  vehicleName = 'Scene',
  partsCount = 1,
}) => {
  const [nPanelTab, setNPanelTab] = useState<'Item' | 'Tool' | 'View' | 'Sollumz'>('Item');
  return (
    <div className="absolute top-2.5 right-2.5 z-20 flex items-start gap-2 pointer-events-none">
      {/* Navigation Axis Gizmo + Circular View Buttons */}
      <div className="flex flex-col items-center gap-2 pointer-events-auto">
        {/* Blender 3D Axis Orientation Gizmo Widget (X Red, Y Green, Z Blue) */}
        <div
          className="relative w-[76px] h-[76px] rounded-full bg-[#282828]/80 border border-[#444444]/70 shadow-md flex items-center justify-center select-none"
          title="3D Viewport Axis Orientation Gizmo (Click X, Y, Z to align view)"
        >
          {/* Axis Lines */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 76 76">
            <line x1="38" y1="38" x2="64" y2="44" stroke="#E23D49" strokeWidth="2.2" />
            <line x1="38" y1="38" x2="20" y2="54" stroke="#63B62A" strokeWidth="2.2" />
            <line x1="38" y1="38" x2="38" y2="12" stroke="#3E82F7" strokeWidth="2.2" />
          </svg>

          {/* Z (Top View) */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('top')}
            title="Top Orthographic View (Z)"
            className="absolute top-1 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[#3E82F7] hover:brightness-110 text-[#111111] font-bold text-[10px] flex items-center justify-center shadow"
          >
            Z
          </button>

          {/* X (Side Profile View) */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('side')}
            title="Right Orthographic View (X)"
            className="absolute right-1.5 top-[34px] w-5 h-5 rounded-full bg-[#E23D49] hover:brightness-110 text-[#111111] font-bold text-[10px] flex items-center justify-center shadow"
          >
            X
          </button>

          {/* Y (Front View) */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('front')}
            title="Front Orthographic View (Y)"
            className="absolute left-2 bottom-2 w-5 h-5 rounded-full bg-[#63B62A] hover:brightness-110 text-[#111111] font-bold text-[10px] flex items-center justify-center shadow"
          >
            Y
          </button>

          {/* -Y (Rear View) */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('rear')}
            title="Back View (-Y)"
            aria-label="Back View (-Y)"
            className="absolute right-3.5 top-2.5 w-3.5 h-3.5 rounded-full bg-[#63B62A]/40 border border-[#63B62A] hover:bg-[#63B62A]"
          />

          {/* Center Perspective Reset */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('perspective')}
            title="User Perspective View"
            aria-label="User Perspective View"
            className="w-3.5 h-3.5 rounded-full bg-[#888888]/60 hover:bg-white transition-colors"
          />
        </div>

        {/* Vertical Stack of 4 Circular Viewport Navigation Buttons (Zoom, Pan, Camera, Persp/Ortho) */}
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            title="Zoom in/out in the view (Wheel)"
            aria-label="Zoom View"
            onClick={() =>
              onSelectCameraPreset(cameraPreset === 'wheel' ? 'perspective' : 'wheel')
            }
            className="w-7 h-7 rounded-full bg-[#282828]/90 hover:bg-[#3D3D3D] border border-[#181818] text-[#CCCCCC] flex items-center justify-center shadow"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Move the view (Shift+MMB)"
            aria-label="Move View"
            onClick={() => onSelectCameraPreset('perspective')}
            className="w-7 h-7 rounded-full bg-[#282828]/90 hover:bg-[#3D3D3D] border border-[#181818] text-[#CCCCCC] flex items-center justify-center shadow"
          >
            <Hand className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Toggle the current camera view (Numpad 0)"
            aria-label="Toggle Camera View"
            onClick={() =>
              onSelectCameraPreset(cameraPreset === 'front' ? 'perspective' : 'front')
            }
            className={`w-7 h-7 rounded-full border border-[#181818] flex items-center justify-center shadow ${
              cameraPreset === 'front'
                ? 'bg-[#4772B3] text-white'
                : 'bg-[#282828]/90 hover:bg-[#3D3D3D] text-[#CCCCCC]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Switch between Perspective and Orthographic projection (Numpad 5)"
            aria-label="Switch Perspective Orthographic"
            onClick={() =>
              onSelectCameraPreset(cameraPreset === 'top' ? 'perspective' : 'top')
            }
            className={`w-7 h-7 rounded-full border border-[#181818] flex items-center justify-center shadow ${
              cameraPreset === 'top'
                ? 'bg-[#4772B3] text-white'
                : 'bg-[#282828]/90 hover:bg-[#3D3D3D] text-[#CCCCCC]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible N-Panel (Item | Tool | View | Sollumz) */}
      {showNPanel && selectedPart && (
        <div className="w-[216px] bg-[#282828]/95 border border-[#181818] rounded shadow-xl p-2 text-[11px] text-[#D8D8D8] pointer-events-auto space-y-2">
          <div className="flex items-center justify-between border-b border-[#3D3D3D] pb-1">
            <span className="font-semibold text-white truncate">
              {nPanelTab === 'Sollumz'
                ? `Sollumz (${vehicleName})`
                : `${nPanelTab} (${selectedPart.boneName})`}
            </span>
            <button
              type="button"
              onClick={onToggleNPanel}
              className="text-[10px] text-[#999999] hover:text-white px-1 shrink-0"
            >
              Hide (N)
            </button>
          </div>

          {nPanelTab === 'Item' && (
            <div className="space-y-1 font-mono text-[10px]">
              <div className="text-[#999999]">Bone / Mesh Name</div>
              <input
                type="text"
                value={selectedPart.boneName}
                onChange={(e) => {
                  if (onRenameBone && e.target.value.trim()) {
                    onRenameBone(selectedPart.id, e.target.value.trim());
                  }
                }}
                className="w-full bg-[#1D1D1D] border border-[#383838] rounded px-1.5 py-0.5 text-white focus:outline-none focus:border-[#4772B3]"
              />

              <div className="text-[#999999] pt-1">Location</div>
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <div
                  key={`loc_${axis}`}
                  className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-1.5 py-0.5"
                >
                  <span className="text-[#AAAAAA]">{axis}</span>
                  <input
                    type="number"
                    step={0.05}
                    value={selectedPart.positionOffset[idx]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...selectedPart.positionOffset];
                      next[idx] = parseFloat(e.target.value) || 0;
                      onUpdatePartTransform(
                        selectedPart.id,
                        next,
                        selectedPart.rotationOffset,
                        selectedPart.scaleMultiplier
                      );
                    }}
                    className="w-20 bg-transparent text-right text-white focus:outline-none"
                  />
                </div>
              ))}

              <div className="text-[#999999] pt-1">Rotation°</div>
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <div
                  key={`rot_${axis}`}
                  className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-1.5 py-0.5"
                >
                  <span className="text-[#AAAAAA]">{axis}</span>
                  <input
                    type="number"
                    step={5}
                    value={selectedPart.rotationOffset[idx]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...selectedPart.rotationOffset];
                      next[idx] = parseFloat(e.target.value) || 0;
                      onUpdatePartTransform(
                        selectedPart.id,
                        selectedPart.positionOffset,
                        next,
                        selectedPart.scaleMultiplier
                      );
                    }}
                    className="w-20 bg-transparent text-right text-white focus:outline-none"
                  />
                </div>
              ))}

              <div className="text-[#999999] pt-1">Scale</div>
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <div
                  key={`scl_${axis}`}
                  className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-1.5 py-0.5"
                >
                  <span className="text-[#AAAAAA]">{axis}</span>
                  <input
                    type="number"
                    step={0.05}
                    value={selectedPart.scaleMultiplier[idx]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...selectedPart.scaleMultiplier];
                      next[idx] = Math.max(0.1, parseFloat(e.target.value) || 1);
                      onUpdatePartTransform(
                        selectedPart.id,
                        selectedPart.positionOffset,
                        selectedPart.rotationOffset,
                        next
                      );
                    }}
                    className="w-20 bg-transparent text-right text-white focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {(nPanelTab === 'Sollumz' || nPanelTab === 'View' || nPanelTab === 'Tool') && (
            <div className="space-y-2 text-[10px]">
              <div className="bg-[#1D1D1D] border border-[#383838] rounded p-1.5 space-y-1.5">
                <div className="font-semibold text-[#FFAA44] flex items-center justify-between">
                  <span>GTA V Fragment (.YFT)</span>
                  <span className="font-mono text-[9px] text-[#999999]">{partsCount} bones</span>
                </div>
                <button
                  type="button"
                  onClick={onToggleSkeletonBones}
                  className={`w-full px-2 py-1 rounded border flex items-center justify-between transition-colors ${
                    showSkeletonBones
                      ? 'bg-[#10B981]/25 border-[#10B981] text-[#6EE7B7]'
                      : 'bg-[#282828] border-[#3D3D3D] text-[#CCCCCC] hover:text-white'
                  }`}
                >
                  <span>Skeleton Armature</span>
                  <span className="font-mono text-[9px]">{showSkeletonBones ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleCollisionWireframe}
                  className={`w-full px-2 py-1 rounded border flex items-center justify-between transition-colors ${
                    showCollisionWireframe
                      ? 'bg-[#EAB308]/25 border-[#EAB308] text-[#FDE047]'
                      : 'bg-[#282828] border-[#3D3D3D] text-[#CCCCCC] hover:text-white'
                  }`}
                >
                  <span>Collisions (.col Bounds)</span>
                  <span className="font-mono text-[9px]">
                    {showCollisionWireframe ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              {rigState && onUpdateRigState && (
                <div className="bg-[#1D1D1D] border border-[#383838] rounded p-1.5 space-y-1.5">
                  <div className="font-semibold text-[#CCCCCC]">Bone Rig Kinematics</div>
                  <StudioSlider
                    label="Explode Bones"
                    value={rigState.explodedFactor}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={0}
                    accentColor="#FF8800"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => onUpdateRigState({ explodedFactor: v })}
                  />
                  <StudioSlider
                    label="Doors (dside/pside)"
                    value={rigState.doorLeftAngle || 0}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => onUpdateRigState({ doorLeftAngle: v, doorRightAngle: v })}
                  />
                  <StudioSlider
                    label="Bonnet / Boot Open"
                    value={rigState.hoodAngle}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={0}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => onUpdateRigState({ hoodAngle: v, trunkAngle: v })}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* N-Panel vertical tab strip matching Blender + Sollumz right viewport edge */}
      <div className="flex flex-col gap-0.5 bg-[#202020]/90 border border-[#181818] rounded-l py-1 px-0.5 pointer-events-auto">
        {(['Item', 'Tool', 'View', 'Sollumz'] as const).map((tabLabel) => {
          const isActive = showNPanel && nPanelTab === tabLabel;
          return (
            <button
              key={tabLabel}
              type="button"
              onClick={() => {
                if (showNPanel && nPanelTab === tabLabel) {
                  onToggleNPanel();
                } else {
                  setNPanelTab(tabLabel);
                  if (!showNPanel) onToggleNPanel();
                }
              }}
              className={`text-[9px] px-1 py-1.5 rounded [writing-mode:vertical-rl] tracking-wider transition-colors ${
                isActive
                  ? 'bg-[#4772B3] text-white font-semibold'
                  : 'text-[#AAAAAA] hover:text-white hover:bg-[#383838]'
              }`}
            >
              {tabLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface BlenderRightDockProps {
  workspace?: StudioWorkspaceId;
  allowedProperties?: BlenderPropertiesTabId[];
  contextContent?: React.ReactNode;
  parts: VehiclePartSpec[];
  selectedPart: VehiclePartSpec | undefined;
  materials: Record<string, RageMaterialSpec>;
  activeMaterial: RageMaterialSpec;
  rigState: VehicleRigState;
  modifiers: BlenderModifierItem[];
  ytdEntries: YtdTextureEntry[];
  activePropTab: BlenderPropertiesTabId;
  shadingMode: ShadingModeId;
  studioEnvironment: StudioEnvironmentId;
  showOverlays: boolean;
  xRayMode: boolean;
  showCollisionWireframe?: boolean;
  showSkeletonBones?: boolean;
  vehicleName: string;
  lastImportedSummary: YftMetadataSummary | null;
  statusMessage: string | null;
  liveryCanvas: HTMLCanvasElement | null;
  activeLiveryEntryId?: string | null;
  onMeshOperation?: (op: MeshEditOperationType) => void;
  onPartContextMenu?: (e: React.MouseEvent, partId: string) => void;
  onDuplicatePart?: () => void;
  onIsolateSelectedPart?: () => void;
  onShowAllParts?: () => void;
  onRenameBone?: (partId: string, newBoneName: string) => void;
  onToggleCollisionWireframe?: () => void;
  onToggleSkeletonBones?: () => void;
  onSelectPropTab: (tab: BlenderPropertiesTabId) => void;
  onSelectPart: (partId: string) => void;
  onTogglePartVisibility: (partId: string) => void;
  onDeletePart: (partId: string) => void;
  onUpdatePartTransform: (
    partId: string,
    posOffset: [number, number, number],
    rotOffset: [number, number, number],
    scaleMult: [number, number, number]
  ) => void;
  onSelectMaterialId: (matId: string) => void;
  onAssignPartMaterial: (partId: string, matId: string) => void;
  onUpdateMaterialSpec: (matId: string, patch: Partial<RageMaterialSpec>) => void;
  onUpdatePartUvProjection: (partId: string, mode: UvProjectionMode) => void;
  onUpdateRigState: (patch: Partial<VehicleRigState>) => void;
  onAddModifier: (type: BlenderModifierType) => void;
  onToggleModifier: (id: string) => void;
  onUpdateModifierValue: (id: string, value: number) => void;
  onApplyModifierToMesh: (id: string) => void;
  onRemoveModifier: (id: string) => void;
  onAddCustomModPart: (modType: CustomPartPrimitiveType) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onSelectYtdTextureEntry: (entry: YtdTextureEntry) => void;
  onCreateNewTexture: (kind: 'uv_grid' | 'color_grid' | 'blank_paint') => void;
  onClearActiveTexture: () => void;
  onTriggerExport: (format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png') => void;
  onChangeShadingMode: (mode: ShadingModeId) => void;
  onChangeStudioEnvironment: (env: StudioEnvironmentId) => void;
  onToggleOverlays: () => void;
  onToggleXRay: () => void;
  onOpenUvWorkspace: () => void;

}

export const BlenderRightOutlinerAndProperties: React.FC<BlenderRightDockProps> = ({
  workspace = 'model',
  allowedProperties,
  contextContent,
  parts,
  selectedPart,
  materials,
  activeMaterial,
  rigState,
  modifiers,
  ytdEntries,
  activePropTab,
  shadingMode,
  studioEnvironment,
  showOverlays,
  xRayMode,
  showCollisionWireframe = false,
  showSkeletonBones = false,
  vehicleName,
  lastImportedSummary,
  statusMessage,
  liveryCanvas,
  activeLiveryEntryId,
  onMeshOperation,
  onPartContextMenu,
  onDuplicatePart,
  onIsolateSelectedPart,
  onShowAllParts,
  onRenameBone,
  onToggleCollisionWireframe,
  onToggleSkeletonBones,
  onSelectPropTab,
  onSelectPart,
  onTogglePartVisibility,
  onDeletePart,
  onUpdatePartTransform,
  onSelectMaterialId,
  onAssignPartMaterial,
  onUpdateMaterialSpec,
  onUpdatePartUvProjection,
  onUpdateRigState,
  onAddModifier,
  onToggleModifier,
  onUpdateModifierValue,
  onApplyModifierToMesh,
  onRemoveModifier,
  onUploadFiles,
  onSelectYtdTextureEntry,
  onCreateNewTexture,
  onClearActiveTexture,
  onTriggerExport,
  onChangeShadingMode,
  onChangeStudioEnvironment,
  onToggleOverlays,
  onToggleXRay,
  onOpenUvWorkspace,
}) => {
  const [outlinerSearch, setOutlinerSearch] = useState('');
  const dockRef = useRef<HTMLElement>(null);
  const outlinerRef = useRef<HTMLDivElement>(null);
  const dockSize = useElementSize(dockRef);
  const [outlinerPercent, setOutlinerPercent] = usePanelSize('outliner-percent', 44);
  const outlinerMax = Math.max(0, dockSize.height - 146);
  const outlinerMin = Math.min(90, outlinerMax);
  const [collectionExpanded, setCollectionExpanded] = useState(true);
  const [fragRootExpanded, setFragRootExpanded] = useState(true);
  const [skeletonExpanded, setSkeletonExpanded] = useState(true);
  const [collisionsExpanded, setCollisionsExpanded] = useState(false);
  const [sortAlphabetical, setSortAlphabetical] = useState(true);
  const [expandedBones, setExpandedBones] = useState<Record<string, boolean>>({});
  const [renamingPartId, setRenamingPartId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [textureType, setTextureType] = useState<
    'IMAGE_OR_MOVIE' | 'YTD_DIRECTX' | 'UV_GRID' | 'COLOR_GRID'
  >('IMAGE_OR_MOVIE');
  const [selectedTexSlotIndex, setSelectedTexSlotIndex] = useState<number>(0);
  const [copiedXml, setCopiedXml] = useState(false);

  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  const cleanFragRootName = React.useMemo(() => {
    if (!vehicleName || vehicleName === 'Cube') return 'Collection';
    return vehicleName.replace(/\.(yft\.xml|yft|ydr|obj|glb|gltf)$/i, '');
  }, [vehicleName]);

  const filteredParts = React.useMemo(() => {
    const q = outlinerSearch.trim().toLowerCase();
    const list = q
      ? parts.filter(
          (p) =>
            p.boneName.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q)
        )
      : [...parts];
    if (sortAlphabetical && list.length > 1) {
      return [...list].sort((a, b) => a.boneName.localeCompare(b.boneName));
    }
    return list;
  }, [parts, outlinerSearch, sortAlphabetical]);

  // Group parts by real GTA V skeleton bone (`karoseria` -> [`karoseria.mesh`], `door_dside_f` -> [`door_dside_f.mesh`], etc.)
  const boneGroups = React.useMemo(() => {
    const map = new Map<string, VehiclePartSpec[]>();
    for (const p of filteredParts) {
      const bKey = p.boneName || p.id;
      let arr = map.get(bKey);
      if (!arr) {
        arr = [];
        map.set(bKey, arr);
      }
      arr.push(p);
    }
    return Array.from(map.entries());
  }, [filteredParts]);

  const openOutlinerPartContext = (e: React.MouseEvent, partId: string) => {
    if (!onPartContextMenu) return;
    e.preventDefault();
    onSelectPart(partId);
    onPartContextMenu(e, partId);
  };

  const activeSlotIdx = activeLiveryEntryId
    ? Math.max(
        0,
        ytdEntries.findIndex((e) => e.id === activeLiveryEntryId)
      )
    : Math.min(selectedTexSlotIndex, Math.max(0, ytdEntries.length - 1));

  const selectedEntry = ytdEntries[activeSlotIdx] || ytdEntries[0] || null;

  const verticalTabs: Array<{
    id: BlenderPropertiesTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
    colorClass: string;
  }> = [
    { id: 'tool', label: 'Active Tool and Workspace Settings', icon: Wrench, colorClass: 'text-[#CCCCCC]' },
    { id: 'render', label: 'Render Properties', icon: Camera, colorClass: 'text-[#CCCCCC]' },
    { id: 'output', label: 'Output & RAGE Export Properties', icon: Printer, colorClass: 'text-[#CCCCCC]' },
    { id: 'world', label: 'World & Rig Properties', icon: Globe, colorClass: 'text-[#CCCCCC]' },
    { id: 'object', label: 'Object Properties', icon: Box, colorClass: 'text-[#FF8800]' },
    { id: 'modifiers', label: 'Modifier Properties', icon: Sliders, colorClass: 'text-[#4772B3]' },
    { id: 'data', label: 'Object Data (Mesh & UV Maps)', icon: Triangle, colorClass: 'text-[#2ECC71]' },
    { id: 'material', label: 'Material Properties', icon: Circle, colorClass: 'text-[#E06C75]' },
    { id: 'texture', label: 'Texture Properties', icon: Grid, colorClass: 'text-[#E06C75]' },
  ];

  const xmlPreview = React.useMemo(
    () => activePropTab === 'output' ? generateCodeWalkerYftXml(vehicleName, parts, materials, rigState) : '',
    [activePropTab, vehicleName, parts, materials, rigState]
  );

  const isSingleDefaultCube = parts.length === 1 && parts[0]?.boneName === 'Cube';

  return (
    <aside
      ref={dockRef}
      aria-label="Skytool Outliner and Properties Editor"
      className="w-full h-full min-h-0 bg-[#282828] border-t md:border-t-0 md:border-l border-[#181818] flex flex-col select-none overflow-hidden"
    >
      {/* TOP PANEL: BLENDER + SOLLUMZ OUTLINER (#282828) */}
      <div ref={outlinerRef} data-testid="outliner-panel"
        style={{ height: dockSize.height ? Math.max(outlinerMin, Math.min(outlinerMax, dockSize.height * (outlinerPercent ?? 44) / 100)) : '44%' }}
        className="shrink-0 min-h-0 flex flex-col overflow-hidden bg-[#282828]">
        {/* Outliner Header Bar */}
        <div className="h-7 px-2 bg-[#303030] border-b border-[#1D1D1D] flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-[#CCCCCC]" />
            <span className="text-[11px] font-medium text-[#D8D8D8]">Scene Outliner</span>
          </div>

          <div className="flex-1 max-w-[135px] relative flex items-center">
            <Search className="w-3 h-3 text-[#888888] absolute left-1.5 pointer-events-none" />
            <input
              type="text"
              value={outlinerSearch}
              onChange={(e) => setOutlinerSearch(e.target.value)}
              placeholder="Search bones..."
              aria-label="Search Outliner"
              className="w-full bg-[#1D1D1D] border border-[#3D3D3D] rounded pl-5 pr-1.5 py-0.5 text-[10px] text-[#E5E5E5] placeholder-[#777777] focus:outline-none focus:border-[#4772B3]"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSortAlphabetical((v) => !v)}
              title={sortAlphabetical ? 'Sorted A–Z (Sollumz Default)' : 'Sorted by Drawable Order'}
              className={`px-1 py-0.5 text-[9px] rounded border transition-colors ${
                sortAlphabetical
                  ? 'bg-[#4772B3]/40 border-[#4772B3] text-white'
                  : 'bg-[#262626] border-[#3D3D3D] text-[#AAAAAA]'
              }`}
            >
              A–Z
            </button>

          </div>
          <input
            ref={modelInputRef}
            type="file"
            multiple
            data-testid="global-yft-file-input"
            accept=".yft,.ydr,.xml,.ytd,.dds,.obj,.glb,.gltf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>

        {/* Sollumz Quick Hierarchy Bar (Isolate `/`, Unhide `Alt+H`, Collisions `.col`, Skeleton) */}
        {!isSingleDefaultCube && (
          <div className="px-2 py-1 bg-[#232323] border-b border-[#1A1A1A] flex items-center justify-between gap-1 text-[10px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleSkeletonBones}
                title="Toggle 3D Skeleton Armature Bones in Viewport"
                className={`px-1.5 py-0.5 rounded flex items-center gap-1 border transition-colors ${
                  showSkeletonBones
                    ? 'bg-[#10B981]/25 border-[#10B981] text-[#6EE7B7]'
                    : 'bg-[#2D2D2D] border-[#3D3D3D] text-[#BBBBBB] hover:text-white'
                }`}
              >
                <Crosshair className="w-2.5 h-2.5 text-[#2ECC71]" />
                <span>Skeleton ({boneGroups.length})</span>
              </button>
              <button
                type="button"
                onClick={onToggleCollisionWireframe}
                title="Toggle Yellow Collision Bounds (.col) Wireframe in Viewport"
                className={`px-1.5 py-0.5 rounded flex items-center gap-1 border transition-colors ${
                  showCollisionWireframe
                    ? 'bg-[#EAB308]/25 border-[#EAB308] text-[#FDE047]'
                    : 'bg-[#2D2D2D] border-[#3D3D3D] text-[#BBBBBB] hover:text-white'
                }`}
              >
                <Box className="w-2.5 h-2.5 text-[#FACC15]" />
                <span>Collisions</span>
              </button>
            </div>
            <div className="flex items-center gap-1">
              {onIsolateSelectedPart && (
                <button
                  type="button"
                  onClick={onIsolateSelectedPart}
                  title="Isolate Selected Bone (/ Local View)"
                  className="px-1.5 py-0.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] text-[#CCCCCC] hover:text-white border border-[#3D3D3D] transition-colors"
                >
                  Solo (/)
                </button>
              )}
              {onShowAllParts && (
                <button
                  type="button"
                  onClick={onShowAllParts}
                  title="Show All Bones (Alt+H)"
                  className="px-1.5 py-0.5 rounded bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC] hover:text-white border border-[#3D3D3D] transition-colors"
                >
                  All
                </button>
              )}
            </div>
          </div>
        )}

        {/* Outliner Tree Body */}
        <div className="flex-1 overflow-y-auto py-1 text-[11px] font-sans">
          {/* Scene Collection Root */}
          <div className="px-2 py-0.5 flex items-center gap-1.5 text-[#D8D8D8] bg-[#303030]/60">
            <ChevronDown className="w-3 h-3 text-[#999999]" />
            <Layers className="w-3.5 h-3.5 text-[#CCCCCC]" />
            <span className="font-medium">Scene Collection</span>
          </div>

          {/* Collection */}
          <div className="pl-3">
            <button
              type="button"
              onClick={() => setCollectionExpanded((v) => !v)}
              className="w-full px-2 py-0.5 flex items-center justify-between text-[#D8D8D8] hover:bg-[#353535]"
            >
              <span className="flex items-center gap-1.5">
                {collectionExpanded ? (
                  <ChevronDown className="w-3 h-3 text-[#999999]" />
                ) : (
                  <ChevronRight className="w-3 h-3 text-[#999999]" />
                )}
                <Box className="w-3.5 h-3.5 text-[#CCCCCC]" />
                <span>Collection</span>
              </span>
              <Eye className="w-3 h-3 text-[#999999]" />
            </button>

            {collectionExpanded && (
              <div className="pl-3 space-y-0.5 mt-0.5">
                {/* Scene Camera row */}
                <div className="px-2 py-0.5 flex items-center justify-between text-[#BBBBBB] hover:bg-[#333333] rounded-sm">
                  <span className="flex items-center gap-1.5">
                    <ChevronRight className="w-2.5 h-2.5 text-[#777777]" />
                    <Camera className="w-3 h-3 text-[#E67E22]" />
                    <Camera className="w-3 h-3 text-[#2ECC71]" />
                    <span>Camera</span>
                  </span>
                  <div className="flex items-center gap-1.5 text-[#888888]">
                    <Eye className="w-3 h-3" />
                    <Camera className="w-3 h-3" />
                  </div>
                </div>

                {/* Scene Light row */}
                <div className="px-2 py-0.5 flex items-center justify-between text-[#BBBBBB] hover:bg-[#333333] rounded-sm">
                  <span className="flex items-center gap-1.5">
                    <ChevronRight className="w-2.5 h-2.5 text-[#777777]" />
                    <Sun className="w-3 h-3 text-[#E67E22]" />
                    <Sun className="w-3 h-3 text-[#2ECC71]" />
                    <span>Light</span>
                  </span>
                  <div className="flex items-center gap-1.5 text-[#888888]">
                    <Eye className="w-3 h-3" />
                    <Camera className="w-3 h-3" />
                  </div>
                </div>

                {isSingleDefaultCube ? (
                  /* Default Startup Cube */
                  filteredParts.map((part) => {
                    const isSelected = selectedPart?.id === part.id;
                    return (
                      <div
                        key={part.id}
                        onContextMenu={(e) => openOutlinerPartContext(e, part.id)}
                        className={`px-2 py-0.5 flex items-center justify-between rounded-sm transition-colors ${
                          isSelected
                            ? 'bg-[#334D80] text-[#FFAA44] font-medium'
                            : 'text-[#D8D8D8] hover:bg-[#353535]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectPart(part.id)}
                          className="flex-1 flex items-center gap-1.5 truncate text-left"
                        >
                          <ChevronRight className="w-2.5 h-2.5 text-[#888888] shrink-0" />
                          <Triangle className="w-3 h-3 shrink-0 rotate-180 text-[#FF8800]" />
                          <Triangle className="w-3 h-3 text-[#2ECC71] shrink-0" />
                          <span className="truncate">{part.boneName}</span>
                        </button>
                      </div>
                    );
                  })
                ) : (
                  /* Authentic Sollumz GTA V Fragment Root (`sprinterrzp` -> `Skeleton` -> `Collisions` + Bones -> `<bone>.mesh`) */
                  <div>
                    {/* Fragment Root Object (e.g. `sprinterrzp`) */}
                    <div className="px-1.5 py-0.5 flex items-center justify-between text-[#E5E5E5] hover:bg-[#353535] rounded-sm">
                      <button
                        type="button"
                        onClick={() => setFragRootExpanded((v) => !v)}
                        className="flex-1 flex items-center gap-1.5 truncate text-left"
                      >
                        {fragRootExpanded ? (
                          <ChevronDown className="w-3 h-3 text-[#999999] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-[#999999] shrink-0" />
                        )}
                        <Crosshair className="w-3 h-3 text-[#2ECC71] shrink-0" />
                        <span className="font-medium truncate">{cleanFragRootName}</span>
                      </button>
                      <div className="flex items-center gap-1.5 text-[#999999] shrink-0">
                        <Eye className="w-3 h-3" />
                        <Camera className="w-3 h-3" />
                      </div>
                    </div>

                    {fragRootExpanded && (
                      <div className="pl-3 space-y-0.5">
                        {/* Skeleton Armature Node (`Skeleton`) */}
                        <div className="px-1.5 py-0.5 flex items-center justify-between text-[#E5E5E5] hover:bg-[#353535] rounded-sm">
                          <button
                            type="button"
                            onClick={() => setSkeletonExpanded((v) => !v)}
                            className="flex-1 flex items-center gap-1.5 truncate text-left"
                          >
                            {skeletonExpanded ? (
                              <ChevronDown className="w-3 h-3 text-[#999999] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-[#999999] shrink-0" />
                            )}
                            <Sliders className="w-3 h-3 text-[#E67E22] shrink-0" />
                            <Crosshair className="w-3 h-3 text-[#2ECC71] shrink-0" />
                            <span className="font-medium">Skeleton</span>
                            <span className="ml-1 px-1 py-0 rounded bg-[#1D1D1D] text-[9px] font-mono text-[#999999]">
                              {Math.max(
                                boneGroups.length,
                                lastImportedSummary?.detectedBones?.length || 0
                              )}
                            </span>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={onToggleSkeletonBones}
                              title="Toggle 3D Skeleton Armature Overlay"
                              className="text-[#AAAAAA] hover:text-white"
                            >
                              {showSkeletonBones ? (
                                <Eye className="w-3 h-3 text-[#2ECC71]" />
                              ) : (
                                <Eye className="w-3 h-3 text-[#888888]" />
                              )}
                            </button>
                            <Camera className="w-3 h-3 text-[#888888]" />
                          </div>
                        </div>

                        {skeletonExpanded && (
                          <div className="pl-3 space-y-0.5">
                            {/* Collisions (.col) Composite Hierarchy Node */}
                            <div>
                              <div className="px-1.5 py-0.5 flex items-center justify-between text-[#D8D8D8] hover:bg-[#353535] rounded-sm">
                                <button
                                  type="button"
                                  onClick={() => setCollisionsExpanded((v) => !v)}
                                  className="flex-1 flex items-center gap-1.5 truncate text-left"
                                >
                                  {collisionsExpanded ? (
                                    <ChevronDown className="w-2.5 h-2.5 text-[#888888] shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-2.5 h-2.5 text-[#888888] shrink-0" />
                                  )}
                                  <Crosshair className="w-3 h-3 text-[#FACC15] shrink-0" />
                                  <span className="truncate">Collisions</span>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={onToggleCollisionWireframe}
                                    title="Toggle Yellow Collision (.col) Bounds in 3D Viewport"
                                    className="text-[#AAAAAA] hover:text-white"
                                  >
                                    {showCollisionWireframe ? (
                                      <Eye className="w-3 h-3 text-[#FACC15]" />
                                    ) : (
                                      <EyeOff className="w-3 h-3 text-[#666666]" />
                                    )}
                                  </button>
                                  <Camera className="w-3 h-3 text-[#888888]" />
                                </div>
                              </div>

                              {collisionsExpanded && (
                                <div className="pl-4 space-y-0.5 py-0.5">
                                  {boneGroups.map(([bName, bParts]) => (
                                    <div
                                      key={`col_${bName}`}
                                      onClick={() => {
                                        if (bParts[0]) onSelectPart(bParts[0].id);
                                        if (!showCollisionWireframe && onToggleCollisionWireframe) {
                                          onToggleCollisionWireframe();
                                        }
                                      }}
                                      className="px-1.5 py-0.5 flex items-center justify-between text-[10px] text-[#BBBBBB] hover:bg-[#333333] rounded-sm cursor-pointer"
                                    >
                                      <span className="flex items-center gap-1.5 truncate">
                                        <Box className="w-2.5 h-2.5 text-[#FACC15] shrink-0" />
                                        <span className="truncate font-mono">{bName}.col</span>
                                      </span>
                                      <span className="text-[9px] text-[#888888]">bound</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Real Skeleton Bones (`bocne_svetla`, `boot`, `chassis`, `door_dside_f`, ..., `karoseria` -> `karoseria.mesh`) */}
                            {boneGroups.map(([boneName, boneParts]) => {
                              const primaryPart = boneParts[0];
                              const isBoneSelected = boneParts.some(
                                (bp) => bp.id === selectedPart?.id
                              );
                              const isBoneExpanded =
                                expandedBones[boneName] ?? isBoneSelected;
                              const totalBoneVerts = boneParts.reduce(
                                (sum, bp) => sum + bp.vertexCount,
                                0
                              );
                              const allVisible = boneParts.every((bp) => bp.visible);

                              return (
                                <div key={`bone_grp_${boneName}`}>
                                  {/* Bone Parent Row (e.g. `karoseria`, `bocne_svetla`, `door_dside_f`) */}
                                  <div
                                    onContextMenu={(e) => openOutlinerPartContext(e, primaryPart.id)}
                                    className={`px-1.5 py-0.5 flex items-center justify-between rounded-sm transition-colors ${
                                      isBoneSelected
                                        ? 'bg-[#334D80] text-[#FFAA44] font-medium'
                                        : 'text-[#D8D8D8] hover:bg-[#353535]'
                                    }`}
                                  >
                                    <div className="flex-1 flex items-center gap-1 min-w-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedBones((prev) => ({
                                            ...prev,
                                            [boneName]: !isBoneExpanded,
                                          }))
                                        }
                                        className="p-0.5 text-[#999999] hover:text-white shrink-0"
                                        title={isBoneExpanded ? 'Collapse .mesh' : 'Expand .mesh'}
                                      >
                                        {isBoneExpanded ? (
                                          <ChevronDown className="w-2.5 h-2.5" />
                                        ) : (
                                          <ChevronRight className="w-2.5 h-2.5" />
                                        )}
                                      </button>

                                      {renamingPartId === primaryPart.id ? (
                                        <input
                                          type="text"
                                          value={renameDraft}
                                          autoFocus
                                          onChange={(e) => setRenameDraft(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              if (renameDraft.trim() && onRenameBone) {
                                                onRenameBone(primaryPart.id, renameDraft.trim());
                                              }
                                              setRenamingPartId(null);
                                            } else if (e.key === 'Escape') {
                                              setRenamingPartId(null);
                                            }
                                          }}
                                          onBlur={() => {
                                            if (renameDraft.trim() && onRenameBone) {
                                              onRenameBone(primaryPart.id, renameDraft.trim());
                                            }
                                            setRenamingPartId(null);
                                          }}
                                          className="flex-1 min-w-0 bg-[#181818] border border-[#FF8800] rounded px-1 py-0 text-[10px] text-white focus:outline-none"
                                        />
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => onSelectPart(primaryPart.id)}
                                          onDoubleClick={() => {
                                            setRenamingPartId(primaryPart.id);
                                            setRenameDraft(boneName);
                                          }}
                                          title={`${boneName} (${totalBoneVerts.toLocaleString()} verts) · Double-click to rename`}
                                          className="flex-1 flex items-center gap-1.5 truncate text-left"
                                        >
                                          <Triangle
                                            className={`w-3 h-3 shrink-0 rotate-180 ${
                                              isBoneSelected ? 'text-[#FF8800]' : 'text-[#E67E22]'
                                            }`}
                                          />
                                          <Triangle className="w-2.5 h-2.5 text-[#2ECC71] shrink-0" />
                                          <span className="truncate">{boneName}</span>
                                        </button>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0 ml-1">
                                      <span className="text-[9px] font-mono text-[#999999]">
                                        {totalBoneVerts}v
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          for (const bp of boneParts) {
                                            onTogglePartVisibility(bp.id);
                                          }
                                        }}
                                        aria-label={`Toggle ${boneName} visibility`}
                                        className="text-[#AAAAAA] hover:text-white"
                                      >
                                        {allVisible ? (
                                          <Eye className="w-3 h-3 text-[#D8D8D8]" />
                                        ) : (
                                          <EyeOff className="w-3 h-3 text-[#666666]" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onDeletePart(primaryPart.id)}
                                        title={`Delete ${boneName} (X)`}
                                        aria-label={`Delete ${boneName}`}
                                        className="text-[#777777] hover:text-[#E06C75]"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Expanded `<boneName>.mesh` Child Row(s) (matching `karoseria -> karoseria.mesh` in Blender Sollumz!) */}
                                  {isBoneExpanded && (
                                    <div className="pl-5 space-y-0.5 py-0.5">
                                      {boneParts.map((meshPart) => {
                                        const isSubSelected = selectedPart?.id === meshPart.id;
                                        const meshLabel =
                                          boneParts.length > 1
                                            ? meshPart.name
                                            : `${boneName}.mesh`;
                                        return (
                                          <div
                                            key={`mesh_sub_${meshPart.id}`}
                                            onContextMenu={(e) => openOutlinerPartContext(e, meshPart.id)}
                                            className={`px-1.5 py-0.5 flex items-center justify-between rounded-sm text-[10px] transition-colors ${
                                              isSubSelected
                                                ? 'bg-[#4772B3]/70 text-white font-medium'
                                                : 'text-[#BBBBBB] hover:bg-[#333333]'
                                            }`}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => onSelectPart(meshPart.id)}
                                              className="flex-1 flex items-center gap-1.5 truncate text-left"
                                            >
                                              <Triangle className="w-2.5 h-2.5 text-[#E67E22] rotate-180 shrink-0" />
                                              <Triangle className="w-2.5 h-2.5 text-[#2ECC71] shrink-0" />
                                              <span className="truncate font-mono">{meshLabel}</span>
                                            </button>
                                            <div className="flex items-center gap-1.5 shrink-0 ml-1">
                                              <span className="text-[9px] font-mono text-[#999999]">
                                                {meshPart.triangleCount}t
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => onTogglePartVisibility(meshPart.id)}
                                                className="text-[#AAAAAA] hover:text-white"
                                              >
                                                {meshPart.visible ? (
                                                  <Eye className="w-2.5 h-2.5 text-[#D8D8D8]" />
                                                ) : (
                                                  <EyeOff className="w-2.5 h-2.5 text-[#666666]" />
                                                )}
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {filteredParts.length === 0 && (
                  <div className="px-3 py-2 text-[10px] text-[#888888] italic">
                    Scene has no mesh objects. Use Add &gt; Mesh or Import .YFT / .YTD.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM PANEL: BLENDER PROPERTIES EDITOR (#303030) WITH VERTICAL ICON TAB STRIP (#1D1D1D) */}
      <ResizeHandle label="Resize Outliner / Properties" axis="y" min={outlinerMin} max={outlinerMax}
        value={dockSize.height * (outlinerPercent ?? 44) / 100}
        getValue={() => outlinerRef.current!.getBoundingClientRect().height}
        onChange={(height) => setOutlinerPercent(height / Math.max(1, dockSize.height) * 100)}
        onReset={() => setOutlinerPercent(44)} />
      <div data-testid="properties-panel" className="flex-1 flex min-h-0 bg-[#303030]">
        <div className="flex flex-1 min-w-0 min-h-0" style={{ display: workspace === 'lights' || workspace === 'photoshoot' ? 'none' : undefined }}>
        {/* Vertical Tab Bar on Left Edge */}
        <div
          role="tablist"
          aria-label="Skytool Properties Tabs"
          className="w-7 bg-[#1D1D1D] border-r border-[#151515] flex flex-col items-center py-1 gap-0.5 shrink-0 overflow-y-auto"
        >
          {verticalTabs.filter(tab => !allowedProperties || allowedProperties.includes(tab.id)).map((tab) => {
            const Icon = tab.icon;
            const active = activePropTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={tab.label}
                title={tab.label}
                onClick={() => onSelectPropTab(tab.id)}
                className={`w-6 h-6 rounded flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[#303030] ring-1 ring-[#4772B3]'
                    : 'hover:bg-[#282828] opacity-80 hover:opacity-100'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${tab.colorClass}`} />
              </button>
            );
          })}
        </div>

        {/* Properties Content Area */}
        <div className="flex-1 min-w-0 overflow-y-auto p-2.5 text-[11px] text-[#D8D8D8] space-y-2.5">
          {/* Context Breadcrumb Bar (like `Cube > Material > Texture`) */}
          <div className="flex items-center gap-1.5 px-2 py-1 bg-[#242424] border border-[#3D3D3D] rounded text-[11px] font-medium text-[#E5E5E5]">
            <Triangle className="w-3 h-3 text-[#FF8800] rotate-180 shrink-0" />
            <span className="truncate">{selectedPart?.boneName || 'Scene'}</span>
            {activePropTab === 'material' && (
              <>
                <ChevronRight className="w-3 h-3 text-[#777777] shrink-0" />
                <Circle className="w-3 h-3 text-[#E06C75] shrink-0" />
                <span className="truncate">{activeMaterial.name.split(' (')[0]}</span>
              </>
            )}
            {activePropTab === 'texture' && (
              <>
                <ChevronRight className="w-3 h-3 text-[#777777] shrink-0" />
                <Grid className="w-3 h-3 text-[#E06C75] shrink-0" />
                <span className="truncate">{selectedEntry?.name || 'Texture'}</span>
              </>
            )}
          </div>

          {/* ================= TAB: TEXTURE PROPERTIES (CHECKERBOARD ICON) ================= */}
          {activePropTab === 'texture' && (
            <div className="space-y-2.5">
              {/* Texture Slot List Box (Exact Blender UI — ONLY Imported Vehicle / User Textures) */}
              <ResizableSection id="texture-list-height" label="Resize texture list" defaultHeight={104} className="flex gap-1">
                <div data-testid="texture-slot-list" className="flex-1 min-w-0 bg-[#1D1D1D] border border-[#3D3D3D] rounded overflow-y-auto divide-y divide-[#282828]">
                  {ytdEntries.length === 0 ? (
                    <div className="px-2.5 py-3 text-[10px] text-[#888888] italic text-center">
                      No vehicle textures loaded. Import .YFT / .YTD or click Open to load vehicle livery.
                    </div>
                  ) : (
                    ytdEntries.map((entry, idx) => {
                      const isSelected = selectedEntry
                        ? entry.id === selectedEntry.id
                        : idx === selectedTexSlotIndex;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            setSelectedTexSlotIndex(idx);
                            if (entry.dataUrl) {
                              onSelectYtdTextureEntry(entry);
                            } else if (entry.id === 'uv_checker_grid') {
                              onCreateNewTexture('uv_grid');
                            }
                          }}
                          className={`w-full px-2 py-1 flex items-center justify-between text-left transition-colors ${
                            isSelected
                              ? 'bg-[#4772B3] text-white font-medium'
                              : 'text-[#CCCCCC] hover:bg-[#2A2A2A]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <Grid className="w-3 h-3 text-[#E06C75] shrink-0" />
                            <span className="truncate">{entry.name}</span>
                          </span>
                          <span className="text-[9px] font-mono opacity-80 shrink-0 ml-1">
                            {entry.width}×{entry.height}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Right Slot + / - Buttons */}
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    title="Add New Texture Slot"
                    aria-label="Add New Texture Slot"
                    onClick={() => onCreateNewTexture('uv_grid')}
                    className="w-6 h-6 bg-[#383838] hover:bg-[#484848] border border-[#181818] rounded flex items-center justify-center text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Clear Active Texture Slot"
                    aria-label="Clear Active Texture Slot"
                    onClick={onClearActiveTexture}
                    className="w-6 h-6 bg-[#383838] hover:bg-[#484848] border border-[#181818] rounded flex items-center justify-center text-[#CCCCCC]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </ResizableSection>

              {/* Iconic Blender `[ + New ] [ Open ]` Dual Button Bar */}
              <div className="flex items-center bg-[#242424] border border-[#3D3D3D] rounded overflow-hidden">
                <div className="px-2 py-1 bg-[#383838] border-r border-[#1D1D1D] flex items-center">
                  <Grid className="w-3.5 h-3.5 text-[#E06C75]" />
                </div>
                <button
                  type="button"
                  onClick={() => onCreateNewTexture('uv_grid')}
                  className="flex-1 py-1.5 px-2 bg-[#383838] hover:bg-[#4772B3] text-white font-medium flex items-center justify-center gap-1 border-r border-[#1D1D1D] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => textureInputRef.current?.click()}
                  className="flex-1 py-1.5 px-2 bg-[#383838] hover:bg-[#4772B3] text-white font-medium flex items-center justify-center gap-1 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open</span>
                </button>
                <input
                  ref={textureInputRef}
                  type="file"
                  multiple
                  accept=".png,.jpg,.jpeg,.webp,.ytd,.dds"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Texture Type Selector (`Type: Image or Movie`) */}
              <div className="grid grid-cols-3 items-center gap-2">
                <span className="text-right text-[#AAAAAA]">Type</span>
                <select
                  aria-label="Texture Type"
                  value={textureType}
                  onChange={(e) => {
                    const val = e.target.value as typeof textureType;
                    setTextureType(val);
                    if (val === 'UV_GRID') onCreateNewTexture('uv_grid');
                    else if (val === 'COLOR_GRID') onCreateNewTexture('color_grid');
                  }}
                  className="col-span-2 bg-[#242424] border border-[#3D3D3D] rounded px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#4772B3]"
                >
                  <option value="IMAGE_OR_MOVIE">Image or Movie</option>
                  <option value="YTD_DIRECTX">RAGE .YTD DirectX Texture</option>
                  <option value="UV_GRID">UV Calibration Grid</option>
                  <option value="COLOR_GRID">Color Grid</option>
                </select>
              </div>

              {/* Imported Vehicle Live Livery Selector — ONLY displays liveries extracted from the imported vehicle */}
              <div className="grid grid-cols-3 items-center gap-2">
                <span className="text-right text-[#AAAAAA]">Live Livery</span>
                <select
                  aria-label="Live Livery Template"
                  value={selectedEntry?.id || ''}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    const idx = ytdEntries.findIndex((item) => item.id === chosenId);
                    if (idx >= 0) {
                      setSelectedTexSlotIndex(idx);
                      onSelectYtdTextureEntry(ytdEntries[idx]);
                    }
                  }}
                  className="col-span-2 bg-[#242424] border border-[#3D3D3D] rounded px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#4772B3]"
                >
                  {ytdEntries.length === 0 ? (
                    <option value="">No Imported Vehicle Livery (Import .YFT / .YTD)</option>
                  ) : (
                    ytdEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name} ({entry.width}×{entry.height} {entry.compression})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Collapsible Preview Panel */}
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#D8D8D8]">
                  <span className="flex items-center gap-1">
                    <ChevronDown className="w-3 h-3" />
                    Preview
                  </span>
                  <span className="text-[10px] font-mono text-[#999999]">
                    {selectedEntry ? `${selectedEntry.width}×${selectedEntry.height} ${selectedEntry.compression}` : 'No Livery Loaded'}
                  </span>
                </div>

                <ResizableSection id="texture-preview-height" label="Resize texture preview" defaultHeight={112}
                  className="w-full bg-[#181818] border border-[#333333] rounded flex items-center justify-center overflow-hidden relative">
                  {selectedEntry?.dataUrl ? (
                    <img
                      src={selectedEntry.dataUrl}
                      alt={selectedEntry.name}
                      className="h-full w-full object-contain"
                    />
                  ) : liveryCanvas && ytdEntries.length > 0 ? (
                    <img
                      src={liveryCanvas.toDataURL()}
                      alt="Active Material Texture Preview"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-[#777777]">Import .YFT / .YTD to Load Live Livery</span>
                  )}
                </ResizableSection>

                <button
                  type="button"
                  onClick={onOpenUvWorkspace}
                  className="w-full py-1.5 bg-[#4772B3] hover:bg-[#5682C4] text-white rounded text-[10px] font-semibold flex items-center justify-center gap-1"
                >
                  <Grid className="w-3 h-3" />Open UV Template
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerExport('ytd_png')}
                  className="w-full py-1.5 bg-[#7C3AED] hover:bg-[#8B5CF6] text-white rounded text-[10px] font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Download className="w-3 h-3" />
                  <span>Export Livery PNG</span>
                </button>
              </div>

              {/* Image & Mapping Settings Panel (Blender Mapping coordinates) */}
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-[#D8D8D8]">
                  <ChevronDown className="w-3 h-3" />
                  <span>Mapping &amp; Coordinates</span>
                </div>

                {selectedPart && (
                  <div className="grid grid-cols-3 items-center gap-1.5">
                    <span className="text-right text-[#AAAAAA] text-[10px]">Coordinates</span>
                    <select
                      aria-label="UV Mapping Coordinates"
                      value={selectedPart.uvProjection}
                      onChange={(e) =>
                        onUpdatePartUvProjection(
                          selectedPart.id,
                          e.target.value as UvProjectionMode
                        )
                      }
                      className="col-span-2 bg-[#1D1D1D] border border-[#383838] rounded px-1.5 py-1 text-[10px] text-white"
                    >
                      <option value="smart_livery">UVMap (1:1 Authored / Smart)</option>
                      <option value="box">Generated (Box / Cube)</option>
                      <option value="planar">Planar (Top Projection)</option>
                      <option value="cylindrical">Tube (Cylindrical)</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1 font-mono text-[10px]">
                  <label className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1">
                    <span className="text-[#AAAAAA]">Repeat Scale</span>
                    <input
                      type="number"
                      step={0.1}
                      min={0.1}
                      max={10}
                      value={activeMaterial.uvScale}
                      onChange={(e) =>
                        onUpdateMaterialSpec(activeMaterial.id, {
                          uvScale: parseFloat(e.target.value) || 1,
                        })
                      }
                      className="w-16 bg-transparent text-right text-white focus:outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1">
                    <span className="text-[#AAAAAA]">Offset X (U)</span>
                    <input
                      type="number"
                      step={0.02}
                      value={activeMaterial.uvOffsetU}
                      onChange={(e) =>
                        onUpdateMaterialSpec(activeMaterial.id, {
                          uvOffsetU: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-16 bg-transparent text-right text-white focus:outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1">
                    <span className="text-[#AAAAAA]">Offset Y (V)</span>
                    <input
                      type="number"
                      step={0.02}
                      value={activeMaterial.uvOffsetV}
                      onChange={(e) =>
                        onUpdateMaterialSpec(activeMaterial.id, {
                          uvOffsetV: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-16 bg-transparent text-right text-white focus:outline-none"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: MATERIAL PROPERTIES (PRINCIPLED BSDF / RAGE .SPS) ================= */}
          {activePropTab === 'material' && (
            <div className="space-y-2.5">
              {/* Material Slots List */}
              <ResizableSection id="material-list-height" label="Resize material list" defaultHeight={116}
                className="bg-[#1B1C20] border border-[#363942] rounded-md overflow-y-auto divide-y divide-[#25272E] shadow-inner">
                {Object.values(materials).map((m) => {
                  const isSelected = m.id === activeMaterial.id;
                  const isAssigned = selectedPart?.materialId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectMaterialId(m.id)}
                      className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#4772B3]/90 text-white font-medium'
                          : 'text-[#CBD0DA] hover:bg-[#262830]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                          style={{
                            background: `radial-gradient(circle at 32% 30%, #ffffff99 0%, ${m.baseColor} 45%, #0b0d12 100%)`,
                          }}
                        />
                        <span className="truncate text-[11px]">{m.name.split(' (')[0]}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono shrink-0 ${
                          isAssigned
                            ? isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-[#FF8800]/20 text-[#FFAA44] border border-[#FF8800]/40'
                            : isSelected
                              ? 'bg-black/25 text-white/90'
                              : 'bg-[#141519] text-[#8E95A4]'
                        }`}
                      >
                        {isAssigned ? 'Assigned' : m.shader.replace('vehicle_', '').replace('.sps', '')}
                      </span>
                    </button>
                  );
                })}
              </ResizableSection>

              {selectedPart && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAssignPartMaterial(selectedPart.id, activeMaterial.id)}
                    className="py-1.5 px-2 bg-[#2F333D] hover:bg-[#4772B3] border border-[#3E4350] hover:border-[#5C89D1] text-white rounded text-[10px] font-medium truncate transition-colors"
                  >
                    Assign to {selectedPart.boneName}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPropTab('texture')}
                    className="py-1.5 px-2 bg-[#262830] hover:bg-[#343844] border border-[#383C47] text-[#E5E5E5] rounded text-[10px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Grid className="w-3 h-3 text-[#E06C75] shrink-0" />
                    <span className="truncate">Texture Slot</span>
                  </button>
                </div>
              )}

              {/* Live Material Shader Preview + Principled BSDF Card */}
              <div className="bg-[#212328] border border-[#343842] rounded-md p-2.5 space-y-2.5 shadow-sm">
                {/* Material Preview Orb + Finish Presets */}
                <div className="flex items-center gap-3 pb-2 border-b border-[#2F323C]">
                  <div
                    aria-hidden="true"
                    className="w-11 h-11 rounded-full shrink-0 border border-white/15 shadow-[0_4px_12px_rgba(0,0,0,0.6)] relative overflow-hidden"
                    style={{
                      background: `radial-gradient(circle at 30% 26%, rgba(255,255,255,${
                        0.28 + (1 - activeMaterial.roughness) * 0.65 + activeMaterial.clearcoat * 0.25
                      }) 0%, ${activeMaterial.pearlescentColor} ${
                        14 + activeMaterial.roughness * 26
                      }%, ${activeMaterial.baseColor} ${48 + activeMaterial.metalness * 16}%, #090B10 100%)`,
                      opacity: activeMaterial.shader === 'vehicle_vehglass.sps' ? 0.78 : 1,
                    }}
                  >
                    {activeMaterial.clearcoat > 0.2 && (
                      <div
                        className="absolute top-1.5 left-2 w-3 h-1.5 rounded-full bg-white/60 rotate-[-28deg]"
                        style={{ filter: `blur(${0.5 + activeMaterial.roughness * 2.5}px)` }}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-[11px] text-white truncate">
                        {activeMaterial.name.split(' (')[0]}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#4772B3]/25 border border-[#4772B3]/60 text-[9px] font-mono text-[#93C5FD] shrink-0">
                        BSDF
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { label: 'Gloss', m: 0.22, r: 0.16, c: 1.0, d: 0 },
                          { label: 'Metallic', m: 0.85, r: 0.24, c: 0.9, d: 0 },
                          { label: 'Matte', m: 0.08, r: 0.78, c: 0.04, d: 0.04 },
                          { label: 'Carbon', m: 0.28, r: 0.36, c: 0.65, d: 0 },
                          { label: 'Chrome', m: 1.0, r: 0.06, c: 1.0, d: 0 },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onUpdateMaterialSpec(activeMaterial.id, {
                              metalness: preset.m,
                              roughness: preset.r,
                              clearcoat: preset.c,
                              dirtLevel: preset.d,
                            })
                          }
                          className="px-1.5 py-0.5 rounded bg-[#181A1F] hover:bg-[#4772B3] border border-[#323642] text-[9px] text-[#C5CBD6] hover:text-white transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Shader Selector */}
                <label className="grid grid-cols-3 items-center gap-2">
                  <span className="text-right text-[#9FA6B5] text-[10px]">RAGE Shader</span>
                  <select
                    aria-label="RAGE Shader"
                    value={activeMaterial.shader}
                    onChange={(e) => {
                      const newShader = e.target.value as RageShaderId;
                      const def = RAGE_SHADER_DESCRIPTIONS[newShader];
                      onUpdateMaterialSpec(activeMaterial.id, {
                        shader: newShader,
                        metalness: def.defaultMetal,
                        roughness: def.defaultRough,
                        clearcoat: def.defaultClearcoat,
                        transmission: newShader === 'vehicle_vehglass.sps' ? 0.78 : 0,
                      });
                    }}
                    className="col-span-2 bg-[#16171B] border border-[#323642] focus:border-[#4772B3] rounded px-2 py-1 text-[10px] font-mono text-white focus:outline-none"
                  >
                    {(Object.keys(RAGE_SHADER_DESCRIPTIONS) as RageShaderId[]).map((sId) => (
                      <option key={sId} value={sId}>
                        {sId}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Dual Color Cards: Base Color + Specular / Pearl */}
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="bg-[#17181C] border border-[#30343D] hover:border-[#4A5060] rounded p-1.5 flex items-center gap-2 cursor-pointer transition-colors">
                    <span
                      className="w-5 h-5 rounded border border-white/25 shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: activeMaterial.baseColor }}
                    >
                      <input
                        type="color"
                        aria-label="Base Color"
                        value={activeMaterial.baseColor}
                        onChange={(e) =>
                          onUpdateMaterialSpec(activeMaterial.id, { baseColor: e.target.value })
                        }
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[9px] text-[#9FA6B5]">Base Color</span>
                      <span className="block font-mono text-[10px] text-white uppercase truncate">
                        {activeMaterial.baseColor}
                      </span>
                    </span>
                  </label>

                  <label className="bg-[#17181C] border border-[#30343D] hover:border-[#4A5060] rounded p-1.5 flex items-center gap-2 cursor-pointer transition-colors">
                    <span
                      className="w-5 h-5 rounded border border-white/25 shrink-0 relative overflow-hidden"
                      style={{ backgroundColor: activeMaterial.pearlescentColor }}
                    >
                      <input
                        type="color"
                        aria-label="Specular Pearl Color"
                        value={activeMaterial.pearlescentColor}
                        onChange={(e) =>
                          onUpdateMaterialSpec(activeMaterial.id, {
                            pearlescentColor: e.target.value,
                          })
                        }
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[9px] text-[#9FA6B5]">Specular / Pearl</span>
                      <span className="block font-mono text-[10px] text-white uppercase truncate">
                        {activeMaterial.pearlescentColor}
                      </span>
                    </span>
                  </label>
                </div>

                {/* Precision Blender-style Surface Sliders */}
                <div className="space-y-1.5 pt-0.5">
                  <StudioSlider
                    label="Metallic"
                    value={activeMaterial.metalness}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={RAGE_SHADER_DESCRIPTIONS[activeMaterial.shader].defaultMetal}
                    accentColor="#60A5FA"
                    onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { metalness: v })}
                  />
                  <StudioSlider
                    label="Roughness"
                    value={activeMaterial.roughness}
                    min={0.02}
                    max={1}
                    step={0.02}
                    defaultValue={RAGE_SHADER_DESCRIPTIONS[activeMaterial.shader].defaultRough}
                    accentColor="#F59E0B"
                    onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { roughness: v })}
                  />
                  <StudioSlider
                    label="Coat Weight"
                    value={activeMaterial.clearcoat}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={RAGE_SHADER_DESCRIPTIONS[activeMaterial.shader].defaultClearcoat}
                    accentColor="#38BDF8"
                    onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { clearcoat: v })}
                  />
                  <StudioSlider
                    label="Dirt / Wear"
                    value={activeMaterial.dirtLevel}
                    min={0}
                    max={1}
                    step={0.02}
                    defaultValue={0}
                    accentColor="#A78BFA"
                    onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { dirtLevel: v })}
                  />
                  {(activeMaterial.shader === 'vehicle_vehglass.sps' || activeMaterial.transmission > 0) && (
                    <StudioSlider
                      label="Glass Transmission"
                      value={activeMaterial.transmission}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0.78}
                      accentColor="#34D399"
                      onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { transmission: v })}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: OBJECT PROPERTIES (TRANSFORM) ================= */}
          {activePropTab === 'object' && selectedPart && (
            <div className="space-y-2.5">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white flex items-center gap-1">
                    <ChevronDown className="w-3 h-3" />
                    Transform
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePartTransform(selectedPart.id, [0, 0, 0], [0, 0, 0], [1, 1, 1])
                    }
                    className="px-1.5 py-0.5 bg-[#383838] hover:bg-[#444444] rounded text-[10px] text-[#E5E5E5]"
                  >
                    Reset Transform
                  </button>
                </div>

                {/* Location X/Y/Z */}
                <div className="space-y-1 font-mono text-[10px]">
                  <div className="text-[#AAAAAA]">Location</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label
                      key={`obj_loc_${axis}`}
                      className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1"
                    >
                      <span className="text-[#AAAAAA]">{axis}</span>
                      <input
                        type="number"
                        step={0.05}
                        aria-label={`Location ${axis}`}
                        value={selectedPart.positionOffset[idx]}
                        onChange={(e) => {
                          const next: [number, number, number] = [...selectedPart.positionOffset];
                          next[idx] = parseFloat(e.target.value) || 0;
                          onUpdatePartTransform(
                            selectedPart.id,
                            next,
                            selectedPart.rotationOffset,
                            selectedPart.scaleMultiplier
                          );
                        }}
                        className="w-24 bg-transparent text-right text-white focus:outline-none"
                      />
                    </label>
                  ))}

                  <div className="text-[#AAAAAA] pt-1">Rotation Euler (°)</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label
                      key={`obj_rot_${axis}`}
                      className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1"
                    >
                      <span className="text-[#AAAAAA]">{axis}</span>
                      <input
                        type="number"
                        step={5}
                        aria-label={`Rotation ${axis}`}
                        value={selectedPart.rotationOffset[idx]}
                        onChange={(e) => {
                          const next: [number, number, number] = [...selectedPart.rotationOffset];
                          next[idx] = parseFloat(e.target.value) || 0;
                          onUpdatePartTransform(
                            selectedPart.id,
                            selectedPart.positionOffset,
                            next,
                            selectedPart.scaleMultiplier
                          );
                        }}
                        className="w-24 bg-transparent text-right text-white focus:outline-none"
                      />
                    </label>
                  ))}

                  <div className="text-[#AAAAAA] pt-1">Scale</div>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label
                      key={`obj_scl_${axis}`}
                      className="flex items-center justify-between bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1"
                    >
                      <span className="text-[#AAAAAA]">{axis}</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0.1}
                        max={5}
                        aria-label={`Scale ${axis}`}
                        value={selectedPart.scaleMultiplier[idx]}
                        onChange={(e) => {
                          const next: [number, number, number] = [...selectedPart.scaleMultiplier];
                          next[idx] = Math.max(0.1, parseFloat(e.target.value) || 1);
                          onUpdatePartTransform(
                            selectedPart.id,
                            selectedPart.positionOffset,
                            selectedPart.rotationOffset,
                            next
                          );
                        }}
                        className="w-24 bg-transparent text-right text-white focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: MODIFIERS (WRENCH ICON) ================= */}
          {activePropTab === 'modifiers' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { type: 'MIRROR_X', label: '+ Mirror (X)' },
                    { type: 'SOLIDIFY_WIDEBODY', label: '+ Solidify' },
                    { type: 'SUBSURF', label: '+ Subdivision' },
                    { type: 'BEVEL', label: '+ Bevel' },
                    { type: 'DECIMATE', label: '+ Decimate' },
                    { type: 'ARRAY', label: '+ Array' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.type}
                    type="button"
                    onClick={() => onAddModifier(m.type)}
                    className="py-1 px-2 bg-[#383838] hover:bg-[#4772B3] text-white rounded text-[10px] font-medium text-left transition-colors"
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {modifiers.map((mod) => (
                  <div
                    key={mod.id}
                    className="bg-[#242424] border border-[#3D3D3D] rounded p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white text-[11px] truncate">
                        {mod.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleModifier(mod.id)}
                          aria-label={`Toggle ${mod.name}`}
                          className="p-0.5 text-[#CCCCCC] hover:text-white"
                        >
                          {mod.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplyModifierToMesh(mod.id)}
                          className="px-1.5 py-0.5 bg-[#4772B3] hover:bg-[#5682C4] text-white rounded text-[9px] font-semibold"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveModifier(mod.id)}
                          aria-label={`Remove ${mod.name}`}
                          className="p-0.5 text-[#888888] hover:text-[#E06C75]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-[#AAAAAA]">
                        {mod.type === 'DECIMATE'
                          ? 'Keep Ratio'
                          : mod.type === 'ARRAY'
                            ? 'Offset (m)'
                            : mod.type === 'SUBSURF'
                              ? 'Levels'
                              : 'Factor / Amount'}
                      </span>
                      <input
                        type="number"
                        step={mod.type === 'SUBSURF' ? 1 : 0.05}
                        min={mod.type === 'DECIMATE' ? 0.1 : mod.type === 'SUBSURF' ? 1 : undefined}
                        max={mod.type === 'DECIMATE' ? 0.95 : mod.type === 'SUBSURF' ? 2 : undefined}
                        value={mod.value}
                        onChange={(e) =>
                          onUpdateModifierValue(mod.id, parseFloat(e.target.value) || 0.02)
                        }
                        className="w-16 bg-[#1D1D1D] border border-[#383838] rounded px-1 py-0.5 text-right text-white"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= TAB: DATA / OBJECT DATA (MESH & UV MAPS) ================= */}
          {activePropTab === 'data' && selectedPart && (
            <div className="space-y-2.5">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="font-semibold text-white flex items-center gap-1">
                  <ChevronDown className="w-3 h-3" />
                  UV Maps
                </div>
                <div className="bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-white">UVMap (Channel 0 · Livery)</span>
                  <Camera className="w-3 h-3 text-[#2ECC71]" />
                </div>

                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'smart_livery', label: '1:1 Authored / Smart' },
                      { id: 'box', label: 'Cube Projection' },
                      { id: 'planar', label: 'Planar Projection' },
                      { id: 'cylindrical', label: 'Cylinder Projection' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdatePartUvProjection(selectedPart.id, mode.id)}
                      className={`px-2 py-1 rounded text-[10px] font-medium transition-colors ${
                        selectedPart.uvProjection === mode.id
                          ? 'bg-[#4772B3] text-white'
                          : 'bg-[#333333] hover:bg-[#404040] text-[#CCCCCC]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="font-semibold text-white flex items-center gap-1">
                  <ChevronDown className="w-3 h-3" />
                  Normals &amp; Mesh Operations
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => onMeshOperation?.('shade_smooth')}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Shade Smooth
                  </button>
                  <button
                    type="button"
                    onClick={() => onMeshOperation?.('shade_flat')}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Shade Flat
                  </button>
                  <button
                    type="button"
                    onClick={() => onMeshOperation?.('flip_normals')}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Flip Normals
                  </button>
                  <button
                    type="button"
                    onClick={() => onMeshOperation?.('snap_to_ground')}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Snap to Ground
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicatePart?.()}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Duplicate (Shift+D)
                  </button>
                  <button
                    type="button"
                    onClick={() => onIsolateSelectedPart?.()}
                    className="px-2 py-1 rounded bg-[#333333] hover:bg-[#4772B3] text-[#E5E5E5] hover:text-white text-[10px] font-medium transition-colors"
                  >
                    Isolate Local (/)
                  </button>
                </div>
                {onShowAllParts && (
                  <button
                    type="button"
                    onClick={onShowAllParts}
                    className="w-full px-2 py-1 rounded bg-[#2D2D2D] hover:bg-[#3D3D3D] text-[#CCCCCC] text-[10px] font-medium transition-colors"
                  >
                    Unhide All Objects (Alt+H)
                  </button>
                )}
              </div>

              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-1.5">
                <div className="font-semibold text-white flex items-center gap-1">
                  <ChevronDown className="w-3 h-3" />
                  Geometry Statistics
                </div>
                <div className="text-[10px] font-mono text-[#BBBBBB] space-y-1">
                  <div className="flex justify-between">
                    <span>Active Bone / Mesh:</span>
                    <span className="text-white">{selectedPart.boneName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Vertices:</span>
                    <span className="text-white">{selectedPart.vertexCount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Triangles:</span>
                    <span className="text-white">{selectedPart.triangleCount.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: RENDER PROPERTIES ================= */}
          {activePropTab === 'render' && (
            <div className="space-y-2.5">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="text-right text-[#AAAAAA] text-[10px]">Render Engine</span>
                  <select
                    aria-label="Render Engine"
                    value={shadingMode}
                    onChange={(e) => onChangeShadingMode(e.target.value as ShadingModeId)}
                    className="col-span-2 bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1 text-[10px] text-white"
                  >
                    <option value="pbr">RAGE PBR</option>
                    <option value="clay">Solid</option>
                    <option value="uv_checker">UV Calibration Texture</option>
                    <option value="wireframe">Wireframe</option>
                  </select>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="text-right text-[#AAAAAA] text-[10px]">Environment</span>
                  <select
                    aria-label="Viewport Environment"
                    value={studioEnvironment}
                    onChange={(e) =>
                      onChangeStudioEnvironment(e.target.value as StudioEnvironmentId)
                    }
                    className="col-span-2 bg-[#1D1D1D] border border-[#383838] rounded px-2 py-1 text-[10px] text-white"
                  >
                    <option value="blender_dark">Studio Dark (#3D3D3D)</option>
                    <option value="daylight_showroom">Studio Daylight</option>
                    <option value="sunset_chill">Sunset HDRI</option>
                    <option value="tokyo_midnight">Night Studio</option>
                  </select>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[#AAAAAA] text-[10px]">Viewport Overlays</span>
                  <input
                    type="checkbox"
                    checked={showOverlays}
                    onChange={onToggleOverlays}
                    className="accent-[#4772B3]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#AAAAAA] text-[10px]">X-Ray Transparency (Alt+Z)</span>
                  <input
                    type="checkbox"
                    checked={xRayMode}
                    onChange={onToggleXRay}
                    className="accent-[#4772B3]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB: OUTPUT & RAGE EXPORT (.YFT / .YTD / .GLB / .OBJ) ================= */}
          {activePropTab === 'output' && (
            <div className="space-y-2.5">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="font-semibold text-white flex items-center justify-between">
                  <span>Import / Export Sollumz &amp; 3D</span>
                  {lastImportedSummary && (
                    <span className="text-[9px] font-mono text-[#2ECC71]">
                      {lastImportedSummary.magicHeader}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => modelInputRef.current?.click()}
                  className="w-full py-1.5 px-2 bg-[#4772B3] hover:bg-[#5682C4] text-white font-medium rounded flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import .YFT / .YTD / .OBJ / .GLB</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onTriggerExport('yft_xml')}
                    className="p-1.5 bg-[#383838] hover:bg-[#444444] text-white rounded text-left flex items-center gap-1.5"
                  >
                    <FileCode className="w-3.5 h-3.5 text-[#FF8800] shrink-0" />
                    <span className="truncate text-[10px]">Export .YFT.XML</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerExport('glb')}
                    className="p-1.5 bg-[#383838] hover:bg-[#444444] text-white rounded text-left flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#3E82F7] shrink-0" />
                    <span className="truncate text-[10px]">Export .GLB</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerExport('obj')}
                    className="p-1.5 bg-[#383838] hover:bg-[#444444] text-white rounded text-left flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#CCCCCC] shrink-0" />
                    <span className="truncate text-[10px]">Export .OBJ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTriggerExport('ytd_png')}
                    className="p-1.5 bg-[#383838] hover:bg-[#444444] text-white rounded text-left flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#2ECC71] shrink-0" />
                    <span className="truncate text-[10px]">Export .PNG</span>
                  </button>
                </div>

                {statusMessage && (
                  <div className="p-1.5 bg-[#1D1D1D] border border-[#3D3D3D] rounded text-[10px] font-mono text-[#93C5FD] break-words">
                    {statusMessage}
                  </div>
                )}
              </div>

              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-[#CCCCCC]">
                    CodeWalker .YFT.XML Definition
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(xmlPreview);
                      setCopiedXml(true);
                      setTimeout(() => setCopiedXml(false), 1500);
                    }}
                    className="px-1.5 py-0.5 bg-[#383838] hover:bg-[#444444] rounded text-[9px] text-white flex items-center gap-1"
                  >
                    {copiedXml ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                    <span>{copiedXml ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="w-full h-24 overflow-auto bg-[#181818] border border-[#2D2D2D] rounded p-1.5 text-[9px] font-mono text-[#BBBBBB] select-all">
                  {xmlPreview}
                </pre>
              </div>
            </div>
          )}

          {/* ================= TAB: WORLD & RIG ARTICULATION ================= */}
          {activePropTab === 'world' && (
            <div className="space-y-2.5">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="font-semibold text-white">Armature &amp; Vehicle Rig</div>
                {(
                  [
                    { key: 'explodedFactor', label: 'Explode Bones', min: 0, max: 1, step: 0.02, val: rigState.explodedFactor, accent: '#FF8800' },
                    { key: 'doorLeftAngle', label: 'Left Door Angle', min: 0, max: 1, step: 0.05, val: rigState.doorLeftAngle, accent: '#4772B3' },
                    { key: 'doorRightAngle', label: 'Right Door Angle', min: 0, max: 1, step: 0.05, val: rigState.doorRightAngle, accent: '#4772B3' },
                    { key: 'hoodAngle', label: 'Bonnet / Hood', min: 0, max: 1, step: 0.05, val: rigState.hoodAngle, accent: '#38BDF8' },
                    { key: 'trunkAngle', label: 'Boot / Trunk', min: 0, max: 1, step: 0.05, val: rigState.trunkAngle, accent: '#38BDF8' },
                  ] as const
                ).map((s) => (
                  <StudioSlider
                    key={s.key}
                    label={s.label}
                    value={s.val}
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    defaultValue={0}
                    accentColor={s.accent}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) => onUpdateRigState({ [s.key]: v })}
                  />
                ))}
              </div>
            </div>
          )}

          {/* ================= TAB: ACTIVE TOOL SETTINGS ================= */}
          {activePropTab === 'tool' && (
            <div className="space-y-2">
              <div className="bg-[#242424] border border-[#383838] rounded p-2 space-y-2">
                <div className="font-semibold text-white">Active Tool &amp; Workspace</div>
                <p className="text-[10px] text-[#AAAAAA]">
                  Use the Left Toolbar (G / R / S) to move, rotate, or scale the selected object, or press Tab to enter Edit Mode.
                </p>
                <button
                  type="button"
                  onClick={onOpenUvWorkspace}
                  className="w-full py-1.5 bg-[#4772B3] hover:bg-[#5682C4] text-white rounded text-[10px] font-medium flex items-center justify-center gap-1.5"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Open UV Editing / Texture Paint</span>
                </button>
              </div>
            </div>
          )}
        </div>
        </div>
        {contextContent}
      </div>
    </aside>
  );
};
