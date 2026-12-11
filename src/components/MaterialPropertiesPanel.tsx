import React from 'react';
import { Check, Grid, RotateCcw } from 'lucide-react';
import {
  RAGE_SHADER_DESCRIPTIONS,
  type RageMaterialSpec,
  type RageShaderId,
  type VehiclePartSpec,
} from '../utils/rageFormats';
import { ResizableSection } from './ResizablePanels';
import { StudioSlider } from './StudioSlider';

interface MaterialPropertiesPanelProps {
  materials: Record<string, RageMaterialSpec>;
  activeMaterial: RageMaterialSpec;
  selectedPart: VehiclePartSpec | undefined;
  onSelectMaterialId: (matId: string) => void;
  onAssignPartMaterial: (partId: string, matId: string) => void;
  onUpdateMaterialSpec: (matId: string, patch: Partial<RageMaterialSpec>) => void;
  onOpenTextureTab: () => void;
}

const FINISH_PRESETS = [
  { label: 'Gloss', m: 0.22, r: 0.16, c: 1.0, cr: 0.06, d: 0 },
  { label: 'Metallic', m: 0.85, r: 0.24, c: 0.9, cr: 0.08, d: 0 },
  { label: 'Matte', m: 0.08, r: 0.78, c: 0.04, cr: 0.45, d: 0.04 },
  { label: 'Carbon', m: 0.28, r: 0.36, c: 0.65, cr: 0.12, d: 0 },
  { label: 'Chrome', m: 1.0, r: 0.06, c: 1.0, cr: 0.02, d: 0 },
] as const;

const QUICK_PAINT_SWATCHES = [
  { name: 'Obsidian', base: '#181A20', pearl: '#475569' },
  { name: 'Glacier', base: '#F1F5F9', pearl: '#E2E8F0' },
  { name: 'Guards Red', base: '#DC2626', pearl: '#FCA5A5' },
  { name: 'Sapphire', base: '#2563EB', pearl: '#93C5FD' },
  { name: 'Racing Amber', base: '#F59E0B', pearl: '#FDE68A' },
  { name: 'Emerald', base: '#10B981', pearl: '#6EE7B7' },
  { name: 'Titanium', base: '#94A3B8', pearl: '#F1F5F9' },
  { name: 'Deep Violet', base: '#7C3AED', pearl: '#C4B5FD' },
] as const;

function matchesPreset(
  material: RageMaterialSpec,
  preset: (typeof FINISH_PRESETS)[number]
): boolean {
  return (
    Math.abs(material.metalness - preset.m) < 0.03 &&
    Math.abs(material.roughness - preset.r) < 0.03 &&
    Math.abs(material.clearcoat - preset.c) < 0.04
  );
}

export const MaterialPropertiesPanel: React.FC<MaterialPropertiesPanelProps> = ({
  materials,
  activeMaterial,
  selectedPart,
  onSelectMaterialId,
  onAssignPartMaterial,
  onUpdateMaterialSpec,
  onOpenTextureTab,
}) => {
  const materialList = Object.values(materials);
  const shaderInfo = RAGE_SHADER_DESCRIPTIONS[activeMaterial.shader];
  const isGlass =
    activeMaterial.shader === 'vehicle_vehglass.sps' || activeMaterial.transmission > 0;
  const isAssignedToSelected = selectedPart?.materialId === activeMaterial.id;
  const defaultTransmission = activeMaterial.shader === 'vehicle_vehglass.sps' ? 0.78 : 0;
  const isSurfaceModified =
    Math.abs(activeMaterial.metalness - shaderInfo.defaultMetal) > 0.01 ||
    Math.abs(activeMaterial.roughness - shaderInfo.defaultRough) > 0.01 ||
    Math.abs(activeMaterial.clearcoat - shaderInfo.defaultClearcoat) > 0.01 ||
    Math.abs(activeMaterial.clearcoatRoughness - 0.08) > 0.01 ||
    activeMaterial.dirtLevel > 0.01 ||
    Math.abs(activeMaterial.transmission - defaultTransmission) > 0.01 ||
    activeMaterial.wireframe;

  const specularIntensity = Math.min(
    0.95,
    0.22 + (1 - activeMaterial.roughness) * 0.62 + activeMaterial.clearcoat * 0.22
  );
  const glassOpacity = isGlass
    ? Math.max(0.32, 1 - activeMaterial.transmission * 0.62)
    : 1;

  const handleResetMaterial = () => {
    onUpdateMaterialSpec(activeMaterial.id, {
      metalness: shaderInfo.defaultMetal,
      roughness: shaderInfo.defaultRough,
      clearcoat: shaderInfo.defaultClearcoat,
      clearcoatRoughness: 0.08,
      dirtLevel: 0,
      transmission: defaultTransmission,
      wireframe: false,
    });
  };

  return (
    <div data-testid="material-properties-panel" className="space-y-2.5">
      {/* Section 1: Material Slots */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[10.5px] font-semibold text-[#D6DCE6]">Material Slots</span>
          <span className="text-[10px] font-mono tabular-nums text-[#8C94A4]">
            {materialList.length} {materialList.length === 1 ? 'slot' : 'slots'}
          </span>
        </div>

        <ResizableSection
          id="material-list-height"
          label="Resize material list"
          defaultHeight={96}
          className="bg-[#181A1F] border border-[#323640] rounded-md overflow-y-auto divide-y divide-[#23262E] shadow-inner"
        >
          {materialList.map((m) => {
            const isSelected = m.id === activeMaterial.id;
            const isAssigned = selectedPart?.materialId === m.id;
            const shortShader = m.shader.replace(/^vehicle_/, '').replace(/\.sps$/, '');
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMaterialId(m.id)}
                className={`w-full px-2 py-1 flex items-center justify-between gap-2 text-left transition-colors duration-150 ${
                  isSelected
                    ? 'bg-[#4772B3] text-white font-medium'
                    : 'text-[#CBD1DC] hover:bg-[#23262F]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25 shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
                    style={{
                      background: `radial-gradient(circle at 30% 26%, rgba(255,255,255,${
                        0.32 + (1 - m.roughness) * 0.5
                      }) 0%, ${m.pearlescentColor} 20%, ${m.baseColor} 56%, #090B10 100%)`,
                    }}
                  />
                  <span className="truncate text-[11px] leading-tight">
                    {m.name.split(' (')[0]}
                  </span>
                </span>

                <span className="flex items-center gap-1 shrink-0 text-[10px] font-mono">
                  {isAssigned ? (
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        isSelected ? 'text-white' : 'text-[#FF9D33]'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      Assigned
                    </span>
                  ) : (
                    <span className={isSelected ? 'text-white/80' : 'text-[#848C9C]'}>
                      {shortShader}
                    </span>
                  )}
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
              disabled={isAssignedToSelected}
              className={`py-1.5 px-2 rounded-md border text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 min-w-0 ${
                isAssignedToSelected
                  ? 'bg-[#22252C] border-[#323642] text-[#8E96A6] cursor-default'
                  : 'bg-[#4772B3] hover:bg-[#5682C4] border-[#5C89D1]/60 text-white shadow-sm'
              }`}
            >
              {isAssignedToSelected && <Check className="w-3 h-3 text-[#FF9D33] shrink-0" />}
              <span className="truncate">
                {isAssignedToSelected
                  ? `Assigned · ${selectedPart.boneName}`
                  : `Assign to ${selectedPart.boneName}`}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenTextureTab}
              className="py-1.5 px-2 bg-[#24272F] hover:bg-[#313540] border border-[#363B47] text-[#E2E6EE] hover:text-white rounded-md text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 whitespace-nowrap"
            >
              <Grid className="w-3.5 h-3.5 text-[#E06C75] shrink-0" />
              <span>Texture Slot</span>
            </button>
          </div>
        )}
      </div>

      {/* Section 2: Shader Preview & Properties Card */}
      <div className="bg-[#22242A] border border-[#343843] rounded-lg overflow-hidden shadow-sm">
        {/* Studio Material Preview Stage */}
        <div className="p-2.5 bg-gradient-to-b from-[#1A1C21] to-[#22242A] border-b border-[#2F333E] space-y-2">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="w-12 h-12 rounded-lg bg-[#121418] border border-[#2C303A] shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)] flex items-center justify-center relative overflow-hidden shrink-0"
            >
              {isGlass && (
                <div
                  style={{
                    opacity: Math.min(0.45, activeMaterial.transmission * 0.5),
                    backgroundImage:
                      'linear-gradient(45deg, #2a2f3a 25%, transparent 25%), linear-gradient(-45deg, #2a2f3a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2f3a 75%), linear-gradient(-45deg, transparent 75%, #2a2f3a 75%)',
                    backgroundSize: '8px 8px',
                    backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                  }}
                  className="absolute inset-0"
                />
              )}
              <div className="absolute bottom-1 w-8 h-1.5 rounded-full bg-black/75 blur-[3px]" />
              <div
                className="w-8 h-8 rounded-full relative overflow-hidden border border-white/15 shadow-[0_3px_8px_rgba(0,0,0,0.7)] transition-[opacity] duration-150"
                style={{
                  opacity: glassOpacity,
                  background: `radial-gradient(circle at 28% 24%, rgba(255,255,255,${specularIntensity}) 0%, ${
                    activeMaterial.pearlescentColor
                  } ${14 + activeMaterial.roughness * 26}%, ${activeMaterial.baseColor} ${
                    48 + activeMaterial.metalness * 16
                  }%, #080A0F 100%)`,
                }}
              >
                {activeMaterial.clearcoat > 0.08 && (
                  <div
                    className="absolute top-1 left-1.5 w-3 h-1 rounded-full bg-white rotate-[-26deg]"
                    style={{
                      opacity: Math.min(0.85, activeMaterial.clearcoat * 0.8),
                      filter: `blur(${0.35 + activeMaterial.clearcoatRoughness * 2.4}px)`,
                    }}
                  />
                )}
                {activeMaterial.dirtLevel > 0.02 && (
                  <div
                    className="absolute inset-x-0 bottom-0 h-1/2"
                    style={{
                      opacity: Math.min(0.65, activeMaterial.dirtLevel * 0.7),
                      background:
                        'linear-gradient(to top, rgba(92, 74, 54, 0.9), rgba(92, 74, 54, 0))',
                    }}
                  />
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[12px] text-white truncate leading-tight">
                  {activeMaterial.name.split(' (')[0]}
                </span>
                <button
                  type="button"
                  disabled={!isSurfaceModified}
                  onClick={handleResetMaterial}
                  title="Reset material parameters to RAGE shader defaults"
                  aria-label="Reset material parameters"
                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium inline-flex items-center gap-1 shrink-0 transition-colors duration-150 ${
                    isSurfaceModified
                      ? 'bg-[#282B34] hover:bg-[#363B48] border-[#424756] text-[#E6EBF3] hover:text-white'
                      : 'bg-[#1C1E24] border-[#2B2F39] text-[#5C6372] cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset</span>
                </button>
              </div>
              <div className="text-[10px] font-mono text-[#8E96A6] truncate">
                {activeMaterial.shader} · {isGlass ? 'Glass' : 'Opaque'}
              </div>
            </div>
          </div>

          {/* Finish Presets Segmented Control */}
          <div
            role="group"
            aria-label="Material Finish Presets"
            className="grid grid-cols-5 gap-0.5 p-0.5 rounded-md bg-[#14161B] border border-[#2B2F39]"
          >
            {FINISH_PRESETS.map((preset) => {
              const active = matchesPreset(activeMaterial, preset);
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateMaterialSpec(activeMaterial.id, {
                      metalness: preset.m,
                      roughness: preset.r,
                      clearcoat: preset.c,
                      clearcoatRoughness: preset.cr,
                      dirtLevel: preset.d,
                    })
                  }
                  className={`py-1 px-1 rounded text-[10px] font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'bg-[#4772B3] text-white shadow-sm'
                      : 'text-[#A6AEBC] hover:text-white hover:bg-[#242731]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body Controls */}
        <div className="p-2.5 space-y-2.5">
          {/* Compact RAGE Shader Selector */}
          <div className="space-y-1">
            <label className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-[#9BA3B2] shrink-0">Shader</span>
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
                className="flex-1 min-w-0 bg-[#16181D] border border-[#323642] hover:border-[#495061] focus:border-[#4772B3] rounded-md px-2 py-1 text-[10.5px] font-mono text-white focus:outline-none transition-colors"
              >
                {(Object.keys(RAGE_SHADER_DESCRIPTIONS) as RageShaderId[]).map((sId) => (
                  <option key={sId} value={sId}>
                    {sId}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[9.5px] leading-snug text-[#8B93A3] line-clamp-1">
              {shaderInfo.description}
            </p>
          </div>

          {/* Color & Pearl Channels + Quick Swatches */}
          <div className="space-y-1.5 pt-2 border-t border-[#2E323C]">
            <div className="grid grid-cols-2 gap-1.5">
              <label className="bg-[#17191E] border border-[#30343F] hover:border-[#4C5366] rounded-md p-1.5 flex items-center gap-2 cursor-pointer transition-colors">
                <span
                  className="w-6 h-6 rounded border border-white/25 shrink-0 relative overflow-hidden shadow-inner"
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
                  <span className="block text-[9.5px] text-[#959DAD] leading-tight">
                    Base Color
                  </span>
                  <span className="block font-mono tabular-nums text-[10.5px] text-white uppercase truncate">
                    {activeMaterial.baseColor}
                  </span>
                </span>
              </label>

              <label className="bg-[#17191E] border border-[#30343F] hover:border-[#4C5366] rounded-md p-1.5 flex items-center gap-2 cursor-pointer transition-colors">
                <span
                  className="w-6 h-6 rounded border border-white/25 shrink-0 relative overflow-hidden shadow-inner"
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
                  <span className="block text-[9.5px] text-[#959DAD] leading-tight">
                    Pearl Sheen
                  </span>
                  <span className="block font-mono tabular-nums text-[10.5px] text-white uppercase truncate">
                    {activeMaterial.pearlescentColor}
                  </span>
                </span>
              </label>
            </div>

            {/* Compact Automotive Paint Swatches */}
            <div className="grid grid-cols-8 gap-1">
              {QUICK_PAINT_SWATCHES.map((swatch) => {
                const isSelectedSwatch =
                  activeMaterial.baseColor.toLowerCase() === swatch.base.toLowerCase();
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    aria-label={`Apply ${swatch.name} paint`}
                    title={swatch.name}
                    onClick={() =>
                      onUpdateMaterialSpec(activeMaterial.id, {
                        baseColor: swatch.base,
                        pearlescentColor: swatch.pearl,
                      })
                    }
                    style={{
                      background: `radial-gradient(circle at 30% 28%, ${swatch.pearl} 0%, ${swatch.base} 65%)`,
                    }}
                    className={`h-4 rounded border transition-transform duration-150 ${
                      isSelectedSwatch
                        ? 'border-white ring-1 ring-[#4772B3] scale-105'
                        : 'border-white/20 hover:border-white/60 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Surface Parameters with Upgraded Precision Sliders */}
          <div className="space-y-1.5 pt-2 border-t border-[#2E323C]">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold text-[#D6DCE6]">
                Surface Parameters
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={activeMaterial.wireframe}
                onClick={() =>
                  onUpdateMaterialSpec(activeMaterial.id, {
                    wireframe: !activeMaterial.wireframe,
                  })
                }
                className="inline-flex items-center gap-1.5 text-[10px] text-[#A8B0BE] hover:text-white transition-colors"
              >
                <span>Wireframe</span>
                <span
                  aria-hidden="true"
                  className={`w-6 h-3.5 rounded-full p-[2px] flex items-center transition-colors duration-150 ${
                    activeMaterial.wireframe
                      ? 'bg-[#4772B3] justify-end'
                      : 'bg-[#14161B] border border-[#353945] justify-start'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-white shadow-sm" />
                </span>
              </button>
            </div>

            <div className="space-y-1.5">
              <StudioSlider
                label="Metallic"
                value={activeMaterial.metalness}
                min={0}
                max={1}
                step={0.02}
                defaultValue={shaderInfo.defaultMetal}
                accentColor="#60A5FA"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { metalness: v })}
              />
              <StudioSlider
                label="Roughness"
                value={activeMaterial.roughness}
                min={0.02}
                max={1}
                step={0.02}
                defaultValue={shaderInfo.defaultRough}
                accentColor="#FF8800"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { roughness: v })}
              />
              <StudioSlider
                label="Coat Weight"
                value={activeMaterial.clearcoat}
                min={0}
                max={1}
                step={0.02}
                defaultValue={shaderInfo.defaultClearcoat}
                accentColor="#38BDF8"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { clearcoat: v })}
              />
              <StudioSlider
                label="Coat Roughness"
                value={activeMaterial.clearcoatRoughness}
                min={0.01}
                max={1}
                step={0.02}
                defaultValue={0.08}
                accentColor="#7DD3FC"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) =>
                  onUpdateMaterialSpec(activeMaterial.id, { clearcoatRoughness: v })
                }
              />
              <StudioSlider
                label="Dirt / Wear"
                value={activeMaterial.dirtLevel}
                min={0}
                max={1}
                step={0.02}
                defaultValue={0}
                accentColor="#A78BFA"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => onUpdateMaterialSpec(activeMaterial.id, { dirtLevel: v })}
              />
              {isGlass && (
                <StudioSlider
                  label="Glass Transmission"
                  value={activeMaterial.transmission}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0.78}
                  accentColor="#34D399"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateMaterialSpec(activeMaterial.id, { transmission: v })
                  }
                />
              )}
            </div>
          </div>

          {/* Quiet Footer Binding Summary */}
          <div className="pt-2 border-t border-[#2E323C] flex items-center justify-between gap-2 text-[10px] font-mono text-[#8790A0]">
            <span className="truncate">Texture: {activeMaterial.textureId}</span>
            <span className="shrink-0 tabular-nums">
              UV {activeMaterial.uvScale.toFixed(1)}×
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
