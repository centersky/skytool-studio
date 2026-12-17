import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Sparkles, Wand2, X } from 'lucide-react';
import {
  assignElsSirenSlots, defaultSequencerForSiren,
  type ElsExtraCandidate,
  type ElsExtraPickRequest,
  type ElsExtraPreview,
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
  active: boolean;
  defaultExpanded: boolean;
  viewportPick?: ElsExtraPickRequest | null;
  onViewportPickHandled?: (request: ElsExtraPickRequest) => void;
  onRemoveElsVcf?: () => void;
  onPreviewExtras?: (extras: ElsExtraPreview[]) => void;
  onConvert: (options: ElsConversionRequestOptions) => void;
}

export function ElsToNonElsConverterSection({
  extras,
  elsVcf,
  existingSirens,
  existingSirenSettingId,
  existingBpm,
  disabled,
  busy,
  active,
  defaultExpanded,
  viewportPick,
  onViewportPickHandled,
  onRemoveElsVcf,
  onPreviewExtras,
  onConvert,
}: ElsToNonElsConverterSectionProps) {
  const [selectedBones, setSelectedBones] = useState<Record<string, boolean>>({});
  const [boneColors, setBoneColors] = useState<Record<string, string>>({});
  const [sirenSettingId, setSirenSettingId] = useState(existingSirenSettingId || 1337);
  const [bpm, setBpm] = useState(existingBpm || 600);
  const [scaleHide, setScaleHide] = useState(true);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [focusedBone, setFocusedBone] = useState<string | null>(null);
  const focusedRow = useRef<HTMLDivElement | null>(null);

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
    setFocusedBone(null);
  }, [syncKey]);

  const slotAssignments = useMemo(() => assignElsSirenSlots(extras, existingSirens, selectedBones),
    [extras, existingSirens, selectedBones]);
  const tentativeSlot = focusedBone && !selectedBones[focusedBone]
    ? assignElsSirenSlots(extras, existingSirens, selectedBones, focusedBone).get(focusedBone) : undefined;

  useEffect(() => {
    if (!active) { setFocusedBone(null); return; }
    if (!viewportPick) return;
    setExpanded(true);
    setFocusedBone(viewportPick.bone);
    onViewportPickHandled?.(viewportPick);
  }, [active, viewportPick, onViewportPickHandled]);

  useEffect(() => {
    if (active && expanded && focusedBone) focusedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, expanded, focusedBone]);

  useEffect(() => {
    const preview = active && expanded ? extras
      .filter(extra => focusedBone ? extra.bone === focusedBone : selectedBones[extra.bone])
      .map(extra => {
        const tentative = extra.bone === focusedBone && tentativeSlot !== undefined;
        return { bone: extra.bone, targetSiren: tentative ? tentativeSlot : slotAssignments.get(extra.bone), tentative };
      }) : [];
    onPreviewExtras?.(preview);
  }, [active, expanded, extras, focusedBone, selectedBones, slotAssignments, tentativeSlot, onPreviewExtras]);

  useEffect(() => () => onPreviewExtras?.([]), [onPreviewExtras]);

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
      open={expanded}
      onToggle={event => setExpanded(event.currentTarget.open)}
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
              const focused = focusedBone === extra.bone;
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
                  ref={focused ? focusedRow : undefined}
                  aria-current={focused || undefined}
                  title={tooltip}
                  data-testid={`els-extra-row-${extra.bone.toLowerCase()}`}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] ${
                    focused ? 'border-[#FF8800]/75 bg-[#362B20]' : checked
                      ? 'border-[#4772B3]/70 bg-[#283344]'
                      : 'border-[#3A3A3A] bg-[#1E1E1E] text-[#AAAAAA]'
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Convert ${extra.bone} to Non-ELS siren`}
                    checked={checked}
                    disabled={disabled}
                    onChange={e => {
                      setFocusedBone(null);
                      setSelectedBones(prev => ({ ...prev, [extra.bone]: e.target.checked }));
                    }}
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
                    {targetSlot ? (
                      <span className="text-[#8FC0FF]">→ siren{targetSlot}</span>
                    ) : focused && tentativeSlot !== undefined ? (
                      <span className="text-[#FFB35C]" title={`Siren ${tentativeSlot} if this extra is checked for conversion`}>siren{tentativeSlot} if checked</span>
                    ) : checked || focused ? (
                      <span className="text-[#FFB35C]" title="All 20 siren slots are occupied">No free slot</span>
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
                  {onPreviewExtras && (
                    <button
                      type="button"
                      aria-label={`Locate ${extra.bone} in 3D`}
                      aria-pressed={focused}
                      disabled={disabled}
                      title={focused ? 'Show checked extras' : `Highlight only ${extra.bone}`}
                      onClick={() => setFocusedBone(focused ? null : extra.bone)}
                      className={`shrink-0 rounded border p-0.5 disabled:opacity-40 ${focused
                        ? 'border-[#FF8800]/60 bg-[#FF8800]/15 text-[#FFB35C]'
                        : 'border-transparent text-[#A6B8CF] hover:border-[#606875] hover:text-white'}`}
                    >
                      <Crosshair size={12} />
                    </button>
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
            onClick={() => onConvert(buildOptions())}
            className="flex-1 px-2 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-medium flex items-center justify-center gap-1"
          >
            <Sparkles size={12} />
            {busy ? 'Converting…' : 'Apply Non-ELS conversion'}
          </button>
        </div>
      </div>
    </details>
  );
}
