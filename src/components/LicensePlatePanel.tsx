import { useEffect, useState } from 'react';
import { Check, Download, Focus, Loader2, RotateCcw, X } from 'lucide-react';
import { plateBone, PLATE_SIDES, SK_PLATE_SIZE, type PlateInspection, type PlateMount, type PlateSide, type PlateVector } from '../utils/licensePlates';
import { inspectLicensePlates } from '../utils/licensePlatesClient';
import type { OriginalVehicleAsset } from '../utils/readyToPaint';
import type { PlatePreview, PlateSurface } from '../three/licensePlatePreview';

const button = 'rounded border border-[#454545] px-2.5 py-1.5 text-xs hover:bg-[#373737] disabled:opacity-40 disabled:hover:bg-transparent';
const sideLabel = { front: 'Front', rear: 'Rear' };
const input = 'w-full min-w-0 rounded border border-[#454545] bg-[#191919] px-1.5 py-1 text-right text-[#ddd]';
type Draft = Partial<Record<PlateSide, PlateMount>>;
type SurfaceHandler = (surface: PlateSurface) => boolean;

interface Props {
  model: OriginalVehicleAsset | undefined;
  assets: OriginalVehicleAsset[];
  onClose: () => void;
  onImport: () => void;
  onPreview: (preview: PlatePreview | null) => void;
  onView: (side: PlateSide) => void;
  onPick: (handler: SurfaceHandler | null) => void;
  onApply: (mounts: PlateMount[]) => Promise<void>;
  onExportVehicle: () => void;
  vehicleBusy: boolean;
  blocker: string;
  previewError: string;
}

export function LicensePlatePanel({ model, assets, onClose, onImport, onPreview, onView, onPick, onApply, onExportVehicle, vehicleBusy, blocker, previewError }: Props) {
  const [inspection, setInspection] = useState<PlateInspection | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [anchors, setAnchors] = useState<Draft>({});
  const [enabled, setEnabled] = useState<Record<PlateSide, boolean>>({ front: true, rear: true });
  const [side, setSide] = useState<PlateSide>('front');
  const [picking, setPicking] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scanRevision, setScanRevision] = useState(0);
  const chosen = draft[side];
  const anchor = anchors[side];
  const hasYtd = assets.some(asset => /\.ytd$/i.test(asset.name));
  const selected = PLATE_SIDES.flatMap(key => enabled[key] && draft[key] ? [draft[key]] : []);

  useEffect(() => {
    const operation = new AbortController();
    setInspection(null);
    setDraft({});
    setAnchors({});
    setEnabled({ front: true, rear: true });
    onPick(null);
    setPicking(false);
    setError('');
    setSaving(false);
    if (model) {
      setDetecting(true);
      void inspectLicensePlates(model, operation.signal).then(inspection => {
        if (operation.signal.aborted) return;
        setInspection(inspection);
        const suggested = Object.fromEntries(inspection.mounts.map(mount => [mount.side, mount]));
        setDraft(suggested);
        setAnchors(suggested);
        const firstSide = inspection.mounts[0]?.side || 'front';
        setSide(firstSide);
        if (!inspection.alreadyInstalled) onView(firstSide);
      }).catch(error => { if (!operation.signal.aborted) setError(error instanceof Error ? error.message : 'Mount detection failed.'); })
        .finally(() => { if (!operation.signal.aborted) setDetecting(false); });
    } else setDetecting(false);
    return () => { operation.abort(); onPick(null); };
  }, [model, scanRevision, onPick, onView]);

  useEffect(() => {
    const mounts = PLATE_SIDES.flatMap(key => enabled[key] && draft[key] ? [draft[key]] : []);
    onPreview(inspection && !blocker && mounts.length ? { mounts, sourceSpace: inspection.sourceSpace } : null);
    return () => onPreview(null);
  }, [onPreview, inspection, draft, enabled, blocker]);

  const selectSide = (next: PlateSide) => {
    onPick(null);
    setPicking(false);
    setSide(next);
    onView(next);
  };
  const updateMount = (mount: PlateMount) => {
    setDraft(previous => ({ ...previous, [mount.side]: mount }));
  };
  const pickSurface = () => {
    if (!inspection) return;
    setPicking(true);
    setError('');
    onPick(surface => {
      const direction = side === 'front' ? 1 : -1;
      const orientation = surface.normal[2] * direction;
      if (Math.abs(orientation) < .31) {
        setError(`Click a surface facing the ${side} of the vehicle.`);
        return false;
      }
      const normal = surface.normal.map(value => value * (orientation < 0 ? -1 : 1)) as PlateVector;
      const { offset, scale } = inspection.sourceSpace;
      if (direction * surface.center[2] < .25) {
        setError(`Click the ${side} end of the vehicle.`);
        return false;
      }
      const center = surface.center.map((value, i) => (value - offset[i]) / scale) as PlateVector;
      const mount: PlateMount = { side, center, normal, width: chosen?.width ?? SK_PLATE_SIZE.width,
        height: chosen?.height ?? SK_PLATE_SIZE.height, bone: plateBone(surface.bone, inspection.bones), source: 'manual' };
      setEnabled(previous => ({ ...previous, [side]: true }));
      setAnchors(previous => ({ ...previous, [side]: mount }));
      updateMount(mount);
      setError('');
      setPicking(false);
      return true;
    });
  };

  const apply = async () => {
    if (!model || !selected.length || saving || vehicleBusy || blocker) return;
    onPick(null);
    setPicking(false);
    setSaving(true);
    setError('');
    try {
      await onApply(selected);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not apply the license plates.');
    } finally { setSaving(false); }
  };
  const number = (label: string, value: number, min: number, max: number, change: (value: number) => void) => (
    <label key={label} className="grid gap-1">
      <span>{label}</span>
      <input className={input} type="number" step={1} min={min} max={max} value={value}
        onChange={event => {
          if (event.currentTarget.value === '') return;
          const next = event.currentTarget.valueAsNumber;
          if (Number.isFinite(next)) change(Math.max(min, Math.min(max, next)));
        }} />
    </label>
  );
  const canEdit = !!inspection && !inspection.alreadyInstalled && !saving && !blocker;
  return (
    <section aria-label="Slovak license plates" className="flex h-full flex-col overflow-y-auto bg-[#262626] text-[12px] text-[#c8c8c8]">
      <header className="flex items-start justify-between gap-2 border-b border-[#3b3b3b] p-3">
        <div><h2 className="font-semibold text-white">Slovak license plates</h2><p className="mt-1 text-[11px] text-[#aaa]">{model?.name || 'EČV / BY SKY'}</p></div>
        <button className="rounded p-1 hover:bg-[#383838]" type="button" aria-label="Cancel license plate preview" onClick={onClose}><X size={15} /></button>
      </header>
      <div className="flex-1 space-y-3 p-3">
        {!model && <button className={button} type="button" onClick={onImport}>Import YFT + YTD</button>}
        {detecting && <p role="status" className="flex items-center gap-2"><Loader2 size={13} className="animate-spin" /> Detecting plate mounts…</p>}
        {error && <p role="alert" className="text-[#ffca82]">{error}</p>}
        {blocker && <p role="status" className="text-[#ffca82]">{blocker}</p>}
        {previewError && <p role="alert" className="text-[#ffca82]">{previewError}</p>}
        {inspection?.alreadyInstalled && <p>BY SKY plates are already installed. Import the original YFT to change their mounting position.</p>}
        {canEdit && <>
          <div className="grid grid-cols-2 gap-2">
            {PLATE_SIDES.map(key => <button key={key} type="button" className={`${button} ${side === key ? 'bg-[#3a547b] text-white' : ''}`}
              aria-pressed={side === key} onClick={() => selectSide(key)}>{sideLabel[key]}</button>)}
          </div>
          <div className="rounded border border-[#414141] p-2.5">
            <label className="flex items-center gap-2 font-medium text-white">
              <input type="checkbox" checked={enabled[side] && Boolean(chosen)} disabled={!chosen}
                onChange={event => { setEnabled(previous => ({ ...previous, [side]: event.target.checked })); }} />
              Install {side} plate
            </label>
            <p className="my-2 text-[11px] text-[#aaa]">
              {chosen ? ({ original: 'Original plate mount detected', surface: 'Suggested position · check in 3D', manual: 'Custom 3D position' }[chosen.source])
                : 'No confident match. Pick a mounting surface in 3D.'}
            </p>
            <button type="button" className={`${button} flex w-full items-center justify-center gap-1.5`} aria-pressed={picking}
              onClick={picking ? () => { onPick(null); setPicking(false); } : pickSurface}>
              <Focus size={13} /> {picking ? 'Click the bumper or tailgate' : 'Pick surface in 3D'}
            </button>
            {chosen && anchor && <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-2 text-[11px]">
              {(['Horizontal', 'Height', 'Depth'] as const).map((label, axis) => {
                const sign = axis === 2 && side === 'rear' ? -1 : 1;
                return number(label + ' (mm)', Math.round(sign * (chosen.center[axis] - anchor.center[axis]) * 1000), -240, 240, value => {
                  const center = [...chosen.center] as PlateVector;
                  center[axis] = anchor.center[axis] + sign * value / 1000;
                  updateMount({ ...chosen, center });
                });
              })}
              {number('Tilt (°)', Math.round(Math.asin(chosen.normal[1]) * 180 / Math.PI), -45, 45, degrees => {
                const pitch = degrees * Math.PI / 180;
                const yaw = Math.atan2(chosen.normal[0], chosen.normal[2]);
                updateMount({ ...chosen, normal: [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)] });
              })}
              {number('Plate width (mm)', Math.round(chosen.width * 1000), 180, 850, value => updateMount({ ...chosen, width: value / 1000 }))}
              {number('Plate height (mm)', Math.round(chosen.height * 1000), 45, 270, value => updateMount({ ...chosen, height: value / 1000 }))}
            </div>}
          </div>
          <button type="button" className={`${button} inline-flex items-center gap-1.5`} onClick={() => setScanRevision(value => value + 1)}>
            <RotateCcw size={12} /> Reset placement
          </button>
          {!hasYtd && <p role="status" className="text-[#ffca82]">Import the matching original YTD to export.</p>}
          <p className="text-[11px] text-[#aaa]">BY SKY | EDITING PROHIBITED. FiveM supplies the registration text.</p>
        </>}
      </div>
      {model && <footer className="grid gap-2 border-t border-[#3b3b3b] p-3">
        {inspection?.alreadyInstalled ? (
          <button type="button" className={`${button} flex items-center justify-center gap-2`} disabled={vehicleBusy} onClick={onExportVehicle}>
            <Download size={14} /> Export vehicle
          </button>
        ) : (
          <button type="button" className="flex items-center justify-center gap-2 rounded bg-[#4772b3] p-2 font-medium text-white hover:bg-[#5381c4] disabled:opacity-40"
            disabled={!canEdit || !selected.length || !hasYtd || vehicleBusy || Boolean(previewError)} onClick={() => void apply()}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {saving ? 'Applying plates…' : 'Apply plates to vehicle'}
          </button>
        )}
      </footer>}
    </section>
  );
}
