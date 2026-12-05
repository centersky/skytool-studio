import React from 'react';
import {
  RAGE_SHADER_DESCRIPTIONS,
  RageMaterialSpec,
  RageShaderId,
  VehiclePartSpec,
} from '../utils/rageFormats';
import { Palette, Sliders, Sparkles } from 'lucide-react';
import { StudioSlider } from './StudioSlider';

interface MaterialShaderEditorProps {
  selectedPart: VehiclePartSpec;
  materials: Record<string, RageMaterialSpec>;
  activeMaterialId: string;
  onSelectMaterialId: (matId: string) => void;
  onAssignPartMaterial: (partId: string, matId: string) => void;
  onUpdateMaterialSpec: (matId: string, patch: Partial<RageMaterialSpec>) => void;
}

const LSC_PAINT_SWATCHES = [
  { name: 'Racing Amber', base: '#F59E0B', pearl: '#FDE68A', sec: '#18181B' },
  { name: 'Formula Red', base: '#EF4444', pearl: '#FCA5A5', sec: '#111827' },
  { name: 'Ultra Cyan', base: '#06B6D4', pearl: '#A5F3FC', sec: '#0F172A' },
  { name: 'Limezilla', base: '#10B981', pearl: '#6EE7B7', sec: '#090D16' },
  { name: 'Schafter Purple', base: '#8B5CF6', pearl: '#C4B5FD', sec: '#111827' },
  { name: 'Pfister White', base: '#F8FAFC', pearl: '#E2E8F0', sec: '#0F172A' },
  { name: 'Brushed Alloy', base: '#94A3B8', pearl: '#F1F5F9', sec: '#1E293B' },
  { name: 'Stealth Carbon', base: '#181B22', pearl: '#475569', sec: '#F59E0B' },
];

export const MaterialShaderEditor: React.FC<MaterialShaderEditorProps> = ({
  selectedPart,
  materials,
  activeMaterialId,
  onSelectMaterialId,
  onAssignPartMaterial,
  onUpdateMaterialSpec,
}) => {
  const mat = materials[activeMaterialId] || Object.values(materials)[0];
  const shaderInfo = RAGE_SHADER_DESCRIPTIONS[mat.shader];

  const handleShaderChange = (newShader: RageShaderId) => {
    const defaults = RAGE_SHADER_DESCRIPTIONS[newShader];
    onUpdateMaterialSpec(mat.id, {
      shader: newShader,
      metalness: defaults.defaultMetal,
      roughness: defaults.defaultRough,
      clearcoat: defaults.defaultClearcoat,
      transmission: newShader === 'vehicle_vehglass.sps' ? 0.78 : 0,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Column: Material Slots & Assigned Part Binding (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-amber-400" />
            RAGE Shader Slots (.SPS)
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            Part: {selectedPart.boneName}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {Object.values(materials).map((m) => {
            const isSelected = m.id === mat.id;
            const isAssignedToPart = selectedPart.materialId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMaterialId(m.id)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-left transition-colors ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500/60 text-slate-100'
                    : 'bg-slate-900/90 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
                  style={{ backgroundColor: m.baseColor }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{m.name.split(' (')[0]}</div>
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    {m.shader} {isAssignedToPart ? '· Active' : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-1 flex items-center justify-between gap-2 border-t border-slate-800/80">
          <span className="text-[11px] text-slate-400 truncate">
            Bind to <strong className="text-slate-200 font-mono">{selectedPart.boneName}</strong>:
          </span>
          <button
            type="button"
            onClick={() => onAssignPartMaterial(selectedPart.id, mat.id)}
            disabled={selectedPart.materialId === mat.id}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              selectedPart.materialId === mat.id
                ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-default'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 font-semibold'
            }`}
          >
            {selectedPart.materialId === mat.id ? 'Assigned to Part' : 'Assign Slot to Part'}
          </button>
        </div>
      </div>

      {/* Middle Column: Shader Type, LSC Swatches & Color Channels (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2.5">
        <div className="space-y-1">
          <label className="block text-[11px] text-slate-400">
            GTA V RAGE Shader Preset (<code className="text-amber-400">{mat.shader}</code>)
          </label>
          <select
            aria-label="GTA V RAGE Shader Preset"
            value={mat.shader}
            onChange={(e) => handleShaderChange(e.target.value as RageShaderId)}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-900 border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-amber-500"
          >
            {(Object.keys(RAGE_SHADER_DESCRIPTIONS) as RageShaderId[]).map((sId) => (
              <option key={sId} value={sId}>
                {RAGE_SHADER_DESCRIPTIONS[sId].label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400 line-clamp-1">{shaderInfo.description}</p>
        </div>

        {/* Color Pickers: Primary, Secondary, Pearlescent */}
        <div className="grid grid-cols-3 gap-2 pt-0.5">
          <label className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <input
              type="color"
              aria-label="Primary Paint Color"
              value={mat.baseColor}
              onChange={(e) => onUpdateMaterialSpec(mat.id, { baseColor: e.target.value })}
              className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">Primary</div>
              <div className="text-[11px] font-mono text-slate-200 uppercase">{mat.baseColor}</div>
            </div>
          </label>

          <label className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <input
              type="color"
              aria-label="Secondary Trim Color"
              value={mat.secondaryColor}
              onChange={(e) => onUpdateMaterialSpec(mat.id, { secondaryColor: e.target.value })}
              className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">Secondary</div>
              <div className="text-[11px] font-mono text-slate-200 uppercase">{mat.secondaryColor}</div>
            </div>
          </label>

          <label className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded px-2 py-1">
            <input
              type="color"
              aria-label="Pearlescent Coat Color"
              value={mat.pearlescentColor}
              onChange={(e) => onUpdateMaterialSpec(mat.id, { pearlescentColor: e.target.value })}
              className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400 leading-tight">Pearl</div>
              <div className="text-[11px] font-mono text-slate-200 uppercase">{mat.pearlescentColor}</div>
            </div>
          </label>
        </div>

        {/* Los Santos Customs Quick Factory Paint Swatches */}
        <div className="space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span>Los Santos Customs Metallic & Pearl Finishes</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {LSC_PAINT_SWATCHES.map((sw) => (
              <button
                key={sw.name}
                type="button"
                onClick={() =>
                  onUpdateMaterialSpec(mat.id, {
                    baseColor: sw.base,
                    pearlescentColor: sw.pearl,
                    secondaryColor: sw.sec,
                  })
                }
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 transition-colors truncate"
                title={sw.name}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                  style={{ backgroundColor: sw.base }}
                />
                <span className="truncate">{sw.name.split(' ')[1] || sw.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Physical Specular, Clearcoat & DirtLevelMod Sliders (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-cyan-400" />
            RAGE Shader Uniforms
          </span>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={mat.wireframe}
              onChange={(e) => onUpdateMaterialSpec(mat.id, { wireframe: e.target.checked })}
              className="rounded accent-amber-500"
            />
            <span>Part Wireframe</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <StudioSlider
            label="Metallic Flake"
            min={0}
            max={1}
            step={0.02}
            value={mat.metalness}
            accentColor="#F59E0B"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdateMaterialSpec(mat.id, { metalness: v })}
          />
          <StudioSlider
            label="Specular Roughness"
            min={0.02}
            max={1}
            step={0.02}
            value={mat.roughness}
            accentColor="#F59E0B"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdateMaterialSpec(mat.id, { roughness: v })}
          />
          <StudioSlider
            label="Clearcoat Gloss"
            min={0}
            max={1}
            step={0.05}
            value={mat.clearcoat}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdateMaterialSpec(mat.id, { clearcoat: v })}
          />
          <StudioSlider
            label="DirtLevelMod (Wear)"
            min={0}
            max={1}
            step={0.02}
            value={mat.dirtLevel}
            accentColor="#A78BFA"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => onUpdateMaterialSpec(mat.id, { dirtLevel: v })}
          />
        </div>

        <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Active Texture: {mat.textureId}</span>
          <span>Bucket: {mat.shader === 'vehicle_vehglass.sps' ? '1 (Alpha)' : '0 (Opaque)'}</span>
        </div>
      </div>
    </div>
  );
};
