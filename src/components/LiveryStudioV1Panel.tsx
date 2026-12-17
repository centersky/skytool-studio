import React from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Eye,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  VEHICLE_BODY_TYPES,
  type LiveryStudioConcept,
  type LiveryStudioPanelId,
  type LiveryStudioTargetValidation,
  type VehicleBodyType,
  type VehicleIdentity,
} from '../utils/liveryStudioV1';

const PANEL_SHORT_LABELS: Record<LiveryStudioPanelId, string> = {
  left_side: 'Left Side',
  right_side: 'Right Side',
  hood: 'Hood',
  roof: 'Roof',
  trunk: 'Trunk',
  bumper_front: 'Front Bumper',
  bumper_rear: 'Rear Bumper',
};

export interface LiveryStudioV1PanelProps {
  vehicleFilename: string | null;
  validation: LiveryStudioTargetValidation;
  availableTargets: string[];
  activeTarget: string | null;
  onSelectTarget: (target: string) => void;
  onImportVehicle: () => void;
  captures: { front: string; side: string; rear: string } | null;
  identity: VehicleIdentity | null;
  identifying: boolean;
  onIdentifyVehicle: () => void;
  onUpdateIdentity: (patch: Partial<VehicleIdentity>) => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  references: { photos: File[]; emblem: File | null };
  onChangeReferences: (references: { photos: File[]; emblem: File | null }) => void;
  alignedPhotoWrap?: React.ReactNode;
  generating: boolean;
  photoWrapBusy: boolean;
  onGenerateConcepts: () => void;
  onCancelGeneration: () => void;
  concepts: LiveryStudioConcept[];
  conceptSource: string | null;
  previewConceptId: string | null;
  bakingConceptId: string | null;
  previewWarnings: string[];
  hasPendingPreview: boolean;
  onPreviewConcept: (concept: LiveryStudioConcept) => void;
  onApplyPreview: () => void;
  onCancelPreview: () => void;
  error: string;
}

export const LiveryStudioV1Panel: React.FC<LiveryStudioV1PanelProps> = ({
  vehicleFilename,
  validation,
  availableTargets,
  activeTarget,
  onSelectTarget,
  onImportVehicle,
  captures,
  identity,
  identifying,
  onIdentifyVehicle,
  onUpdateIdentity,
  prompt,
  onChangePrompt,
  references,
  onChangeReferences,
  alignedPhotoWrap,
  generating,
  photoWrapBusy,
  onGenerateConcepts,
  onCancelGeneration,
  concepts,
  conceptSource,
  previewConceptId,
  bakingConceptId,
  previewWarnings,
  hasPendingPreview,
  onPreviewConcept,
  onApplyPreview,
  onCancelPreview,
  error,
}) => {
  const busy = identifying || generating || photoWrapBusy || Boolean(bakingConceptId);
  const fromPhotos = references.photos.length > 0;
  const canGenerate = Boolean(vehicleFilename) && validation.canBake && (fromPhotos || prompt.trim().length > 0) && !busy && !hasPendingPreview;
  const generate = (
    <button
      type="button"
      data-testid="livery-v1-generate-btn"
      disabled={!canGenerate}
      onClick={onGenerateConcepts}
      className={`w-full px-3 py-1.5 rounded disabled:opacity-40 text-white font-semibold inline-flex items-center justify-center gap-1.5 ${fromPhotos ? 'bg-[#3D3D3D] hover:bg-[#555555]' : 'bg-[#4772B3] hover:bg-[#5684C4]'}`}
    >
      <Sparkles size={12} />
      {fromPhotos ? (generating ? 'Generating concept…' : 'Generate Photo Concept')
        : (generating ? 'Generating 3 concepts…' : 'Generate 3 Concepts')}
    </button>
  );

  return (
    <section
      aria-label="Livery Studio V1"
      data-testid="livery-studio-v1-panel"
      className="h-full min-h-0 flex flex-col bg-[#282828] text-[#DDDDDD] text-[11px] select-none"
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-2.5 py-2 bg-[#303030] border-b border-[#181818] shrink-0">
        <Paintbrush size={13} className="text-[#FF8800] shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="font-semibold text-[#F2F2F2] leading-tight">Livery Studio</h2>
            <span className="px-1 py-0.2 rounded bg-[#3D3D3D] text-[9px] text-[#FFB35C] font-medium">V1</span>
          </div>
          <p className="text-[10px] text-[#9A9A9A] truncate leading-tight">
            {vehicleFilename
              ? `${vehicleFilename}${validation.targetTextureName ? ` · ${validation.targetTextureName} (${validation.width}×${validation.height})` : ''}`
              : 'Import a vehicle (.yft / .ytd) to start'}
          </p>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
        {error && (
          <div
            role="alert"
            data-testid="livery-v1-error"
            className="rounded border border-amber-500/50 bg-amber-950/30 px-2.5 py-2 text-[10px] text-amber-200 flex items-start gap-1.5"
          >
            <AlertTriangle size={13} className="shrink-0 mt-0.5 text-amber-300" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {!vehicleFilename && (
          <div className="rounded border border-[#3D3D3D] bg-[#222222] p-3 space-y-2">
            <p className="text-[#CCCCCC] leading-relaxed">
              Import a native vehicle with authored UVs to identify the vehicle from front, side, and rear renders and project clean stripes and lettering directly onto its UV triangles.
            </p>
            <button
              type="button"
              onClick={onImportVehicle}
              className="w-full px-2.5 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Upload size={12} />
              Import vehicle (.YFT / .YTD)
            </button>
          </div>
        )}

        {vehicleFilename && (
          <>
            {/* 1. Vehicle Identification (Gemini Vision + Manual Correction) */}
            <div className="rounded border border-[#3D3D3D] bg-[#222222] p-2.5 space-y-2" data-testid="livery-v1-identity-card">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Camera size={12} className="text-[#FF8800]" />
                  <span className="font-semibold text-[#EFEFEF]">1. Vehicle Identification</span>
                </div>
                <button
                  type="button"
                  data-testid="livery-v1-identify-btn"
                  disabled={busy}
                  onClick={onIdentifyVehicle}
                  className="px-2 py-0.5 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40 text-[10px] text-[#EEEEEE] inline-flex items-center gap-1"
                >
                  <RefreshCw size={10} className={identifying ? 'animate-spin' : ''} />
                  {identifying ? 'Identifying…' : captures ? 'Re-scan' : 'Identify'}
                </button>
              </div>

              {/* 3 Captured Views (Front, Side, Rear) */}
              <div className="grid grid-cols-3 gap-1.5">
                {(['front', 'side', 'rear'] as const).map((view) => (
                  <div key={view} className="rounded overflow-hidden border border-[#383838] bg-[#181818]">
                    {captures?.[view] ? (
                      <img
                        src={captures[view]}
                        alt={`${view} capture`}
                        className="w-full h-12 object-cover block"
                      />
                    ) : (
                      <div className="w-full h-12 flex items-center justify-center text-[9px] text-[#777777] uppercase">
                        {view}
                      </div>
                    )}
                    <div className="px-1 py-0.5 text-[9px] text-[#A0A0A0] text-center uppercase tracking-wider bg-[#1E1E1E] border-t border-[#2E2E2E]">
                      {view}
                    </div>
                  </div>
                ))}
              </div>

              {/* Editable Make / Model / Body Type */}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#A0A0A0]">Make</span>
                  <input
                    type="text"
                    aria-label="Vehicle make"
                    data-testid="livery-v1-make-input"
                    value={identity?.make ?? ''}
                    disabled={generating || Boolean(bakingConceptId)}
                    placeholder="e.g. Škoda"
                    onChange={(e) => onUpdateIdentity({ make: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-[#181818] border border-[#444444] focus:border-[#4772B3] focus:outline-none text-[#F0F0F0] text-[11px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#A0A0A0]">Model</span>
                  <input
                    type="text"
                    aria-label="Vehicle model"
                    data-testid="livery-v1-model-input"
                    value={identity?.model ?? ''}
                    disabled={generating || Boolean(bakingConceptId)}
                    placeholder="e.g. Kodiaq"
                    onChange={(e) => onUpdateIdentity({ model: e.target.value })}
                    className="w-full px-2 py-1 rounded bg-[#181818] border border-[#444444] focus:border-[#4772B3] focus:outline-none text-[#F0F0F0] text-[11px]"
                  />
                </label>
              </div>

              <div className="flex items-end gap-2">
                <label className="flex-1 space-y-0.5">
                  <span className="text-[10px] text-[#A0A0A0]">Body type</span>
                  <select
                    aria-label="Vehicle body type"
                    data-testid="livery-v1-bodytype-select"
                    value={identity?.bodyType ?? 'unknown'}
                    disabled={generating || Boolean(bakingConceptId)}
                    onChange={(e) => onUpdateIdentity({ bodyType: e.target.value as VehicleBodyType })}
                    className="w-full px-2 py-1 rounded bg-[#181818] border border-[#444444] focus:border-[#4772B3] focus:outline-none text-[#F0F0F0] text-[11px]"
                  >
                    {VEHICLE_BODY_TYPES.map((bt) => (
                      <option key={bt.id} value={bt.id}>{bt.label}</option>
                    ))}
                  </select>
                </label>
                {identity && (
                  <span
                    data-testid="livery-v1-identity-badge"
                    className={`px-1.5 py-1 rounded text-[9px] border shrink-0 ${
                      identity.source === 'gemini_vision'
                        ? 'border-[#4772B3]/70 bg-[#233247] text-[#B8D4FA]'
                        : identity.source === 'manual'
                        ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-300'
                        : 'border-[#555555] bg-[#2D2D2D] text-[#BBBBBB]'
                    }`}
                  >
                    {identity.source === 'gemini_vision'
                      ? `Gemini · ${identity.confidence}`
                      : identity.source === 'manual'
                      ? 'Manual'
                      : `Filename hint · ${identity.confidence}`}
                  </span>
                )}
              </div>

              {identity?.notes && (
                <p className="text-[10px] text-[#9EB0C8] leading-snug">{identity.notes}</p>
              )}
            </div>

            {/* 2. Verified UV Target & Panel Readiness */}
            <div className="rounded border border-[#3D3D3D] bg-[#222222] p-2.5 space-y-1.5" data-testid="livery-v1-uv-status">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#EFEFEF]">Verified UV Target</span>
                <span className="text-[10px] font-mono text-[#A8C7FA]">
                  {validation.width}×{validation.height}
                </span>
              </div>

              {availableTargets.length > 1 && (
                <select
                  aria-label="Livery texture target"
                  value={activeTarget || validation.targetTextureName || ''}
                  disabled={busy || hasPendingPreview}
                  onChange={(e) => onSelectTarget(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#181818] border border-[#444444] text-[10px] text-[#E5E5E5]"
                >
                  {availableTargets.map((target) => (
                    <option key={target} value={target}>{target}</option>
                  ))}
                </select>
              )}

              {validation.canBake ? (
                <>
                  <div className="flex flex-wrap gap-1">
                    {validation.availablePanels.map((panel) => {
                      const canText = validation.textEligiblePanels.includes(panel as Exclude<LiveryStudioPanelId, 'bumper_front'>);
                      return (
                        <span
                          key={panel}
                          className="px-1.5 py-0.5 rounded bg-[#2B3645] border border-[#4772B3]/40 text-[9px] text-[#CFE2FF]"
                          title={canText ? 'Verified for stripes & upright text' : 'Verified for stripes'}
                        >
                          {PANEL_SHORT_LABELS[panel]}
                        </span>
                      );
                    })}
                  </div>
                  {validation.warnings.map((warning) => (
                    <p key={warning} className="text-[9px] text-[#C6B89C] leading-snug">{warning}</p>
                  ))}
                  {validation.rejectedPanels.length > 0 && (
                    <div className="rounded border border-amber-500/40 bg-amber-950/20 p-1.5 text-[10px] text-amber-200 space-y-0.5">
                      <div className="font-medium flex items-center gap-1">
                        <ShieldAlert size={11} className="shrink-0" />
                        Skipped ambiguous/shared UV panels:
                      </div>
                      {validation.rejectedPanels.map((item) => (
                        <div key={item.panel} className="text-[9px] text-amber-200/90 pl-4">
                          {PANEL_SHORT_LABELS[item.panel]}: {item.reason}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div
                  data-testid="livery-v1-uv-blocker"
                  className="rounded border border-amber-500/50 bg-amber-950/30 p-2 text-[10px] text-amber-200 space-y-1"
                >
                  <div className="font-medium flex items-center gap-1">
                    <ShieldAlert size={12} className="shrink-0" />
                    UV mapping rejected
                  </div>
                  {validation.blockers.map((blocker, idx) => (
                    <p key={idx} className="leading-snug">{blocker}</p>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Prompt & Generate 3 Concepts */}
            <div className="rounded border border-[#3D3D3D] bg-[#222222] p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#EFEFEF]">2. Design Prompt</span>
                <span className="text-[9px] text-[#9A9A9A]">{fromPhotos ? 'Optional with photos' : 'Stripes · Colors · Text'}</span>
              </div>
              <textarea
                aria-label="Livery design prompt"
                data-testid="livery-v1-prompt"
                rows={3}
                value={prompt}
                disabled={busy}
                onChange={(e) => onChangePrompt(e.target.value)}
                placeholder="e.g. Modern Slovak police livery in silver with continuous blue and neon yellow diagonal stripes and POLÍCIA text on doors and hood"
                className="w-full px-2 py-1.5 rounded bg-[#181818] border border-[#444444] focus:border-[#4772B3] focus:outline-none text-[#F0F0F0] text-[11px] resize-none leading-snug"
              />
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[#BBB]">Reference photos (up to 6)</span>
                <span className={`relative flex items-center gap-2 rounded border border-[#444444] bg-[#282828] px-2 py-1.5 focus-within:border-[#4772B3] ${busy || hasPendingPreview ? 'opacity-40' : 'hover:border-[#4772B3]'}`}>
                  <Upload size={12} />
                  <span>{fromPhotos ? 'Replace reference photos' : 'Choose reference photos'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Choose reference photos"
                    data-testid="livery-v1-reference-photos"
                    disabled={busy || hasPendingPreview}
                    onChange={(event) => {
                      if (event.currentTarget.files?.length) {
                        onChangeReferences({ ...references, photos: Array.from(event.currentTarget.files) });
                      }
                      event.currentTarget.value = '';
                    }}
                    className="absolute inset-0 w-full cursor-pointer opacity-0 disabled:cursor-default"
                  />
                </span>
              </label>
              {fromPhotos && (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#BBB]" title={references.photos.map(photo => photo.name).join('\n')}>
                      {references.photos.length} {references.photos.length === 1 ? 'photo' : 'photos'} selected
                    </span>
                    <button
                      type="button"
                      disabled={busy || hasPendingPreview}
                      onClick={() => onChangeReferences({ photos: [], emblem: null })}
                      className="text-[10px] text-[#A8C7FA] disabled:opacity-40"
                    >Clear photos</button>
                  </div>
                  {alignedPhotoWrap}
                  <details className="space-y-2 rounded border border-[#3D3D3D] p-2">
                    <summary className="cursor-pointer text-[#C4DBFA]">Photo concept options</summary>
                    <p className="text-[10px] text-[#AAA]">Create an editable design draft. If photo analysis is unavailable, the draft uses sampled colors.</p>
                    <label className="block space-y-0.5">
                    <span className="text-[10px] text-[#BBB]">Emblem artwork (optional transparent PNG)</span>
                    <input
                      type="file"
                      accept="image/png"
                      data-testid="livery-v1-reference-emblem"
                      disabled={busy || hasPendingPreview}
                      onChange={(event) => onChangeReferences({ ...references, emblem: event.currentTarget.files?.[0] ?? null })}
                      className="block w-full text-[10px] text-[#A8C7FA] file:mr-1.5 file:rounded file:border-0 file:bg-[#3D3D3D] file:px-1.5 file:py-1 file:text-[#EEE] disabled:opacity-40"
                    />
                    </label>
                    {generate}
                    {generating && <button type="button" onClick={onCancelGeneration}
                      className="px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#555555]">Cancel concept</button>}
                  </details>
                </>
              )}
              {!fromPhotos && generate}
            </div>

            {/* 4. Generated Concepts (3 cards with Preview) */}
            {concepts.length > 0 && (
              <div className="space-y-1.5" data-testid="livery-v1-concepts-list">
                <div className="flex items-center justify-between px-0.5">
                  <span className="font-semibold text-[#EFEFEF]">
                    {fromPhotos ? '3. Photo Concept' : `3. Concepts (${concepts.length})`}
                  </span>
                  {conceptSource && (
                    <span className="text-[9px] text-[#9A9A9A]">
                      {conceptSource}
                    </span>
                  )}
                </div>

                {concepts.map((concept, idx) => {
                  const isPreviewed = previewConceptId === concept.id;
                  const isBaking = bakingConceptId === concept.id;
                  return (
                    <div
                      key={concept.id}
                      data-testid={`livery-v1-concept-${idx}`}
                      className={`rounded border p-2 space-y-1.5 transition-colors ${
                        isPreviewed
                          ? 'border-[#4772B3] bg-[#253042]'
                          : 'border-[#3D3D3D] bg-[#222222]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#F2F2F2] leading-tight truncate">{concept.title}</div>
                          <div className="text-[10px] text-[#A8B8CC] leading-snug">{concept.subtitle}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 pt-0.5" title="Base / Accent / Secondary">
                          {[concept.baseColor, concept.accentColor, concept.secondaryColor].map((hex, cIdx) => (
                            <span
                              key={cIdx}
                              className="w-3.5 h-3.5 rounded-sm border border-white/25"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>

                      <p className="text-[10px] text-[#B0B0B0] leading-snug">{concept.rationale}</p>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[9px] text-[#9A9A9A]">
                          {concept.stripes.length} stripe{concept.stripes.length === 1 ? '' : 's'} · {concept.texts.length} text{concept.texts.length === 1 ? '' : 's'}
                        </span>
                        <button
                          type="button"
                          data-testid={`livery-v1-preview-${idx}`}
                          disabled={busy || !validation.canBake}
                          onClick={() => onPreviewConcept(concept)}
                          className={`px-2.5 py-1 rounded text-[10px] font-medium inline-flex items-center gap-1 disabled:opacity-40 ${
                            isPreviewed
                              ? 'bg-[#4772B3] text-white'
                              : 'bg-[#3D3D3D] hover:bg-[#4772B3] text-[#EFEFEF]'
                          }`}
                        >
                          <Eye size={11} />
                          {isBaking ? 'Projecting…' : isPreviewed ? 'Previewing' : 'Preview'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {previewWarnings.length > 0 && (
              <div className="rounded border border-amber-500/40 bg-amber-950/20 p-2 text-[10px] text-amber-200 space-y-0.5">
                {previewWarnings.map((warning, idx) => (
                  <p key={idx} className="leading-snug">{warning}</p>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer: Reversible Apply & Cancel controls */}
      <div className="border-t border-[#3D3D3D] bg-[#242424] px-2.5 py-2 space-y-1.5 shrink-0">
        {hasPendingPreview && (
          <div className="text-[10px] text-[#A8C7FA]">
            Live texture preview active — YFT geometry &amp; UVs untouched.
          </div>
        )}
        <div className="flex gap-1.5">
          <button
            type="button"
            data-testid="livery-v1-cancel-btn"
            disabled={!hasPendingPreview || busy}
            onClick={onCancelPreview}
            className="flex-1 px-2.5 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] disabled:opacity-40 text-[#E6E6E6] font-medium inline-flex items-center justify-center gap-1"
          >
            <RotateCcw size={11} />
            Cancel
          </button>
          <button
            type="button"
            data-testid="livery-v1-apply-btn"
            disabled={!hasPendingPreview || busy}
            onClick={onApplyPreview}
            className="flex-1 px-2.5 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-semibold inline-flex items-center justify-center gap-1"
          >
            <Check size={12} />
            Apply
          </button>
        </div>
      </div>
    </section>
  );
};
