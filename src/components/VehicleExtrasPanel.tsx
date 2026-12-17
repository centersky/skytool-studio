import { useMemo } from 'react';
import { Layers } from 'lucide-react';
import type { VehiclePartSpec } from '../utils/rageFormats';
import type { ParsedYftPartGeometry } from '../utils/yftMeshParser';
import { collectVehicleExtras } from '../utils/vehicleExtras';

interface VehicleExtrasPanelProps {
  model: string | null;
  busy: boolean;
  parts: VehiclePartSpec[];
  geometries: ReadonlyMap<string, ParsedYftPartGeometry>;
  onVisibilityChange: (partIds: string[], visible: boolean) => void;
}

export function VehicleExtrasPanel({ model, busy, parts, geometries, onVisibilityChange }: VehicleExtrasPanelProps) {
  const extras = useMemo(() => collectVehicleExtras(geometries.values()), [geometries]);
  const visibility = new Map(parts.map(part => [part.id, part.visible]));
  const rows = extras.map(extra => {
    const partIds = extra.partIds.filter(id => visibility.has(id));
    const visibleCount = partIds.filter(id => visibility.get(id)).length;
    return { ...extra, partIds, checked: visibleCount === partIds.length, mixed: visibleCount > 0 && visibleCount < partIds.length };
  }).filter(extra => extra.partIds.length > 0);

  return <section aria-label="Vehicle extras" className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#282828] text-[#DDDDDD] text-[11px]">
    <header className="flex items-center gap-2 px-3 py-2 bg-[#303030] border-b border-[#181818] shrink-0">
      <Layers size={14} className="shrink-0 text-[#FF8800]" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <h2 className="font-semibold">Vehicle Extras</h2>
        {model && <p title={model} className="truncate text-[#AAAAAA]">{model}</p>}
      </div>
      {rows.length > 0 && (
        <button type="button" disabled={busy || rows.every(row => row.checked)}
          onClick={() => onVisibilityChange(rows.flatMap(row => row.partIds), true)}
          className="shrink-0 rounded px-2 py-1 bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">
          Show all
        </button>
      )}
    </header>
    <div className="flex-1 min-h-0 overflow-y-auto p-2">
      {rows.length === 0 ? (
        <p className="px-1 text-[#AAAAAA]">{busy ? 'Loading vehicle…' : model ? 'This model has no extra parts.' : 'Import a vehicle to see its extras.'}</p>
      ) : (
        <ul className="space-y-1">
          {rows.map(extra => (
            <li key={extra.number}>
              <label className="flex items-center gap-2 px-2 py-1.5 rounded border border-[#3D3D3D] bg-[#222222] hover:bg-[#303030] cursor-pointer">
                <input type="checkbox" aria-label={`Extra ${extra.number}`} checked={extra.checked} disabled={busy}
                  ref={input => { if (input) input.indeterminate = extra.mixed; }}
                  onChange={event => onVisibilityChange(extra.partIds, event.currentTarget.checked)}
                  className="shrink-0 accent-[#4772B3]" />
                <span className="font-medium shrink-0">Extra {extra.number}</span>
                <span className="min-w-0 flex-1 truncate text-right font-mono text-[#AAAAAA]">{[...extra.boneNames].join(', ')}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  </section>;
}
