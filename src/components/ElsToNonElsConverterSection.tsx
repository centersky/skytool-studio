import React, { useEffect, useMemo, useState } from 'react';
import { Download, Sparkles, Wand2, X } from 'lucide-react';
import {
  defaultSequencerForSiren,
  type ElsExtraCandidate,
  type ElsVcfParsed,
} from '../utils/elsToNonEls';
import type { ElsConversionRequestOptions } from '../utils/emergencyLightsClient';

interface ElsToNonElsConverterSectionProps {
  extras: ElsExtraCandidate[];
  elsVcf: { name: string; parsed: ElsVcfParsed } | null;
  existingSirens: number[];
  existingSirenSettingId?: number;
  existingBpm?: number;
  disabled: boolean;
  busy: boolean;
  defaultExpanded: boolean;
  onRemoveElsVcf?: () => void;
  onConvert: (options: ElsConversionRequestOptions, action: 'preview' | 'download') => void;
}

export function ElsToNonElsConverterSection({
  extras,
  elsVcf,
  existingSirens,
  existingSirenSettingId,
  existingBpm,
  disabled,
  busy,
  defaultExpanded,
  onRemoveElsVcf,
  onConvert,
}: ElsToNonElsConverterSectionProps) {
  const [selectedBones, setSelectedBones] = useState<Record<string, boolean>>({});
  const [boneColors, setBoneColors] = useState<Record<string, string>>({});
  const [sirenSettingId, setSirenSettingId] = useState(existingSirenSettingId || 1337);
  const [bpm, setBpm] = useState(existingBpm || 600);
  const [scaleHide, setScaleHide] = useState(true);

  useEffect(() => {
    if (existingSirenSettingId && existingSirenSettingId >= 1 && existingSirenSettingId <= 65535) {
      setSirenSettingId(existingSirenSettingId);
    }
  }, [existingSirenSettingId]);

  useEffect(() => {
    if (existingBpm && existingBpm >= 60 && existingBpm <= 1200) {
      setBpm(existingBpm);
    }
  }, [existingBpm]);

  const syncKey = `${extras.map(e => `${e.bone}:${e.emissive ? 1 : 0}`).join('|')}::${elsVcf?.name || ''}`;
  useEffect(() => {
    const nextSelected: Record<string, boolean> = {};
    const nextColors: Record<string, string> = {};
    for (const extra of extras) {
      const vcfEntry = elsVcf?.parsed.extras.find(v => v.bone.toLowerCase() === extra.bone.toLowerCase());
      nextSelected[extra.bone] = extra.emissive && vcfEntry?.isElsControlled !== false;
      nextColors[extra.bone] = vcfEntry?.color || '#0000FF';
    }
    setSelectedBones(nextSelected);
    setBoneColors(nextColors);
  }, [syncKey]);

  const slotAssignments = useMemo(() => {
    const used = new Set(existingSirens);
    const map = new Map<string, number>();
    let nextSlot = 1;
    for (const extra of extras) {
      if (!selectedBones[extra.bone]) continue;
      while (used.has(nextSlot) && nextSlot <= 20) nextSlot++;
      if (nextSlot <= 20) {
        map.set(extra.bone, nextSlot);
        used.add(nextSlot);
        nextSlot++;
      }
    }
    return map;
  }, [extras, selectedBones, existingSirens]);

  const convertedCount = slotAssignments.size;
  const keptCount = extras.length - convertedCount;

  const buildOptions = (): ElsConversionRequestOptions => {
    const clampedId = Math.max(1, Math.min(65535, Math.round(Number(sirenSettingId) || 1337)));
    const clampedBpm = Math.max(60, Math.min(1200, Math.round(Number(bpm) || 600)));
    const mappings = extras
      .filter(e => slotAssignments.has(e.bone))
      .map(e => {
        const targetSiren = slotAssignments.get(e.bone)!;
        return {
          sourceBone: e.bone,
          targetSiren,
          color: (boneColors[e.bone] || '#0000FF').toUpperCase(),
          sequencer: defaultSequencerForSiren(targetSiren),
          intensity: 3.5,
        };
      });
    return {
      sirenSettingId: clampedId,
      bpm: clampedBpm,
      scaleFactor: scaleHide ? 100 : 1,
      mappings,
    };
  };

  if (!extras.length && !elsVcf) return null;

  return (
    <details
      open={defaultExpanded}
      data-testid="els-to-nonels-section"
      className="rounded border border-[#4772B3]/60 bg-[#22262E] p-2 space-y-2"
    >
      <summary className="cursor-pointer select-none flex items-center gap-1.5 font-semibold text-[#E8EEF8]">
        <Wand2 size={13} className="text-[#FF8800] shrink-0" />
        <span className="flex-1">Convert ELS → Non-ELS</span>
        <span className="text-[10px] font-normal text-[#9DB8E0]">
          {extras.length} extra{extras.length === 1 ? '' : 's'}
        </span>
      </summary>

      <div className="space-y-2 pt-1">
        {elsVcf ? (
          <div
            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#1B222C] border border-[#4772B3]/40 text-[10px]"
            data-testid="loaded-els-vcf"
          >
            <span className="truncate text-[#C6DBF7] font-mono" title={elsVcf.name}>
              ELS VCF: {elsVcf.name} ({elsVcf.parsed.extras.length} entries)
            </span>
            {onRemoveElsVcf && (
              <button
                type="button"
                aria-label={`Remove ${elsVcf.name}`}
                disabled={disabled}
                onClick={onRemoveElsVcf}
                className="text-[#999999] hover:text-white disabled:opacity-40"
              >
                <X size={11} />
              </button>
            )}
          </div>
        ) : (
          <p className="text-[10px] text-[#9EB0C8]">
            Optional: import the vehicle ELS <span className="font-mono">.xml</span> to auto-fill LED colors. Unchecked bones remain normal working FiveM extras.
          </p>
        )}

        {extras.length > 0 && (
          <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5" aria-label="ELS extra bones">
            {extras.map(extra => {
              const checked = Boolean(selectedBones[extra.bone]);
              const targetSlot = slotAssignments.get(extra.bone);
              const color = boneColors[extra.bone] || '#0000FF';
              const tooltip = [
                extra.zone ? `Zone: ${extra.zone}` : null,
                extra.meshCount && extra.meshCount > 1 ? `${extra.meshCount} light pods` : null,
                extra.textures.length ? `Texture: ${extra.textures.join(', ')}` : null,
                `${extra.vertexCount} verts`,
              ].filter(Boolean).join(' · ');
              return (
                <div
                  key={extra.bone}
                  title={tooltip}
                  data-testid={`els-extra-row-${extra.bone.toLowerCase()}`}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] ${
                    checked
                      ? 'border-[#4772B3]/70 bg-[#283344]'
                      : 'border-[#3A3A3A] bg-[#1E1E1E] text-[#AAAAAA]'
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Convert ${extra.bone} to Non-ELS siren`}
                    checked={checked}
                    disabled={disabled}
                    onChange={e => setSelectedBones(prev => ({ ...prev, [extra.bone]: e.target.checked }))}
                    className="accent-[#4772B3]"
                  />
                  <span className="font-mono font-medium text-[#EEEEEE] shrink-0">{extra.bone}</span>
                  <span
                    className={`px-1 py-0.5 rounded text-[9px] shrink-0 ${
                      extra.emissive ? 'bg-[#3D2E18] text-[#FFB85C]' : 'bg-[#2E2E2E] text-[#9A9A9A]'
                    }`}
                  >
                    {extra.emissive ? (extra.zone ? `${extra.zone} LED` : 'LED') : (extra.zone || 'Mesh')}
                  </span>
                  {extra.meshCount && extra.meshCount > 1 && (
                    <span className="text-[9px] text-[#9EB8DC] shrink-0">×{extra.meshCount}</span>
                  )}
                  <span className="flex-1 truncate text-right font-mono">
                    {checked && targetSlot ? (
                      <span className="text-[#8FC0FF]">→ siren{targetSlot}</span>
                    ) : (
                      <span className="text-[#888888]">Keep extra</span>
                    )}
                  </span>
                  {checked && (
                    <input
                      type="color"
                      aria-label={`Color for ${extra.bone}`}
                      value={color}
                      disabled={disabled}
                      onChange={e => setBoneColors(prev => ({ ...prev, [extra.bone]: e.target.value.toUpperCase() }))}
                      className="w-5 h-5 bg-[#181818] border border-[#555555] rounded cursor-pointer shrink-0"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <label className="space-y-0.5 text-[10px] text-[#BBBBBB]">
            <span>Siren ID</span>
            <input
              type="number"
              aria-label="Non-ELS Siren Setting ID"
              min={1}
              max={65535}
              value={sirenSettingId}
              disabled={disabled}
              onChange={e => setSirenSettingId(Number(e.target.value))}
              className="w-full px-2 py-1 rounded bg-[#181818] border border-[#484848] text-[#EEEEEE] font-mono text-[11px]"
            />
          </label>
          <label className="space-y-0.5 text-[10px] text-[#BBBBBB]">
            <span>Tempo (BPM)</span>
            <input
              type="number"
              aria-label="Non-ELS Sequencer BPM"
              min={60}
              max={1200}
              step={20}
              value={bpm}
              disabled={disabled}
              onChange={e => setBpm(Number(e.target.value))}
              className="w-full px-2 py-1 rounded bg-[#181818] border border-[#484848] text-[#EEEEEE] font-mono text-[11px]"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-[10px] text-[#CCCCCC] cursor-pointer">
          <input
            type="checkbox"
            checked={scaleHide}
            disabled={disabled}
            onChange={e => setScaleHide(e.target.checked)}
            className="accent-[#4772B3]"
          />
          <span>Scale-hide LEDs when off (100× native Non-ELS flash)</span>
        </label>

        <p className="text-[10px] text-[#A8B8CC]">
          {convertedCount} → Non-ELS siren{convertedCount === 1 ? '' : 's'} · {keptCount} kept as working extra{keptCount === 1 ? '' : 's'}
        </p>

        <div className="flex gap-1.5">
          <button
            type="button"
            data-testid="els-convert-preview"
            disabled={disabled || convertedCount === 0}
            onClick={() => onConvert(buildOptions(), 'preview')}
            className="flex-1 px-2 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-medium flex items-center justify-center gap-1"
          >
            <Sparkles size={12} />
            {busy ? 'Converting…' : 'Convert & preview'}
          </button>
          <button
            type="button"
            data-testid="els-convert-download"
            disabled={disabled || convertedCount === 0}
            onClick={() => onConvert(buildOptions(), 'download')}
            className="px-2 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4B4B4B] disabled:opacity-40 text-[#EEEEEE] flex items-center justify-center gap-1"
            title="Download converted Non-ELS YFT + carcols.meta + carvariations.meta ZIP"
          >
            <Download size={12} />
            ZIP
          </button>
        </div>
      </div>
    </details>
  );
}
