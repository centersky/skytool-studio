import React from 'react';
import { VehiclePartSpec, VehicleRigState } from '../utils/rageFormats';
import {
  Box,
  Eye,
  EyeOff,
  Maximize2,
  RotateCcw,
  Sliders,
  Wrench,
} from 'lucide-react';
import { StudioSlider } from './StudioSlider';

interface PartsAndRigPanelProps {
  parts: VehiclePartSpec[];
  selectedPartId: string;
  rigState: VehicleRigState;
  onSelectPart: (partId: string) => void;
  onTogglePartVisibility: (partId: string) => void;
  onUpdatePartTransform: (
    partId: string,
    posOffset: [number, number, number],
    rotOffset: [number, number, number],
    scaleMult: [number, number, number]
  ) => void;
  onUpdateRigState: (patch: Partial<VehicleRigState>) => void;
}

export const PartsAndRigPanel: React.FC<PartsAndRigPanelProps> = ({
  parts,
  selectedPartId,
  rigState,
  onSelectPart,
  onTogglePartVisibility,
  onUpdatePartTransform,
  onUpdateRigState,
}) => {
  const selectedPart = parts.find((p) => p.id === selectedPartId) || parts[0];

  const allDoorsOpen =
    rigState.doorLeftAngle > 0.5 &&
    rigState.doorRightAngle > 0.5 &&
    rigState.hoodAngle > 0.5 &&
    rigState.trunkAngle > 0.5;

  const handleToggleAllOpen = () => {
    const target = allDoorsOpen ? 0 : 0.9;
    onUpdateRigState({
      doorLeftAngle: target,
      doorRightAngle: target,
      hoodAngle: target,
      trunkAngle: target,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Column: RAGE Skeleton Bone Outliner (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Box className="w-3.5 h-3.5 text-amber-400" />
            RAGE Skeleton & Mesh Hierarchy ({parts.length})
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            {parts.reduce((acc, p) => acc + (p.visible ? p.vertexCount : 0), 0).toLocaleString()} verts
          </span>
        </div>

        <div className="max-h-[156px] overflow-y-auto space-y-1 pr-1">
          {parts.map((part) => {
            const isSelected = part.id === selectedPartId;
            return (
              <div
                key={part.id}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-xs transition-colors ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500/60 text-slate-100'
                    : 'bg-slate-900/80 border-slate-800/90 text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPart(part.id)}
                  className="flex-1 text-left flex items-center gap-2 min-w-0"
                >
                  <span className="font-mono text-[11px] text-amber-400 shrink-0">
                    {part.boneName}
                  </span>
                  <span className="text-slate-400 truncate text-[11px]">
                    — {part.name}
                  </span>
                </button>
                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <span className="text-[10px] font-mono text-slate-400">
                    {part.triangleCount} tris
                  </span>
                  <button
                    type="button"
                    aria-label={`Toggle visibility for ${part.boneName}`}
                    onClick={() => onTogglePartVisibility(part.id)}
                    className="p-0.5 text-slate-400 hover:text-slate-100 transition-colors"
                  >
                    {part.visible ? (
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Middle Column: Selected Bone Mesh Geometry Modifiers & Scale Extrusion (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
            Part Mesh Transform: <code className="text-amber-400">{selectedPart.boneName}</code>
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdatePartTransform(selectedPart.id, [0, 0, 0], [0, 0, 0], [1, 1, 1])
            }
            className="text-[11px] text-slate-400 hover:text-amber-400 flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Bone
          </button>
        </div>

        {/* Scale / Widebody Extrusion Sliders */}
        <div className="grid grid-cols-3 gap-2">
          {(['X (Width)', 'Y (Height)', 'Z (Length)'] as const).map((axisLabel, idx) => (
            <StudioSlider
              key={axisLabel}
              label={`Scale ${axisLabel.split(' ')[0]}`}
              ariaLabel={`Scale ${axisLabel}`}
              min={0.6}
              max={1.5}
              step={0.02}
              value={selectedPart.scaleMultiplier[idx]}
              defaultValue={1}
              accentColor="#38BDF8"
              formatValue={(v) => `${v.toFixed(2)}x`}
              onChange={(val) => {
                const nextScale: [number, number, number] = [...selectedPart.scaleMultiplier] as [number, number, number];
                nextScale[idx] = val;
                onUpdatePartTransform(selectedPart.id, selectedPart.positionOffset, selectedPart.rotationOffset, nextScale);
              }}
            />
          ))}
        </div>

        {/* Position Offset Sliders */}
        <div className="grid grid-cols-3 gap-2">
          {(['Offset X', 'Offset Y', 'Offset Z'] as const).map((axisLabel, idx) => (
            <StudioSlider
              key={axisLabel}
              label={axisLabel}
              ariaLabel={axisLabel}
              min={-0.6}
              max={0.6}
              step={0.02}
              value={selectedPart.positionOffset[idx]}
              defaultValue={0}
              accentColor="#F59E0B"
              formatValue={(v) => `${v.toFixed(2)}m`}
              onChange={(val) => {
                const nextPos: [number, number, number] = [...selectedPart.positionOffset] as [number, number, number];
                nextPos[idx] = val;
                onUpdatePartTransform(selectedPart.id, nextPos, selectedPart.rotationOffset, selectedPart.scaleMultiplier);
              }}
            />
          ))}
        </div>
      </div>

      {/* Right Column: Live Vehicle Rig Articulation, Stance & Exploded View (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-amber-400" />
            Live Rig Kinematics & Stance Fitment
          </span>
          <button
            type="button"
            onClick={handleToggleAllOpen}
            className="px-2 py-0.5 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40 rounded transition-colors whitespace-nowrap shrink-0"
          >
            {allDoorsOpen ? 'Close Doors/Hood' : 'Open Doors/Hood'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <StudioSlider
            label="Exploded View"
            min={0}
            max={1}
            step={0.02}
            value={rigState.explodedFactor}
            defaultValue={0}
            accentColor="#F59E0B"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdateRigState({ explodedFactor: v })}
          />
          <StudioSlider
            label="Suspension Height"
            min={-0.14}
            max={0.22}
            step={0.01}
            value={rigState.rideHeight}
            defaultValue={0}
            accentColor="#38BDF8"
            formatValue={(v) => (v >= 0 ? `+${v.toFixed(2)}m` : `${v.toFixed(2)}m`)}
            onChange={(v) => onUpdateRigState({ rideHeight: v })}
          />
          <StudioSlider
            label="Wheel Camber"
            min={-12}
            max={4}
            step={0.5}
            value={rigState.wheelCamberDeg}
            defaultValue={0}
            accentColor="#38BDF8"
            formatValue={(v) => `${v.toFixed(1)}°`}
            onChange={(v) => onUpdateRigState({ wheelCamberDeg: v })}
          />
          <StudioSlider
            label="Track Spacer Width"
            min={-0.06}
            max={0.14}
            step={0.01}
            value={rigState.wheelTrackOffset}
            defaultValue={0}
            accentColor="#F59E0B"
            formatValue={(v) => (v >= 0 ? `+${v.toFixed(2)}m` : `${v.toFixed(2)}m`)}
            onChange={(v) => onUpdateRigState({ wheelTrackOffset: v })}
          />
        </div>

        <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rigState.spoilerAttached}
              onChange={(e) => onUpdateRigState({ spoilerAttached: e.target.checked })}
              className="rounded accent-amber-500"
            />
            <span>Aero GT Wing</span>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rigState.headlightsOn}
              onChange={(e) => onUpdateRigState({ headlightsOn: e.target.checked })}
              className="rounded accent-amber-500"
            />
            <span>HDR Optics On</span>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rigState.turntableSpeed > 0}
              onChange={(e) => onUpdateRigState({ turntableSpeed: e.target.checked ? 0.6 : 0 })}
              className="rounded accent-amber-500"
            />
            <span>Turntable Spin</span>
          </label>
        </div>
      </div>
    </div>
  );
};
