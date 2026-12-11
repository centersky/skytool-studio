import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  clampSliderValue,
  formatSliderValue,
  isSliderModified,
  sliderFillGeometry,
  sliderPercent,
  snapSliderValue,
} from '../utils/studioSliderMath';

export interface StudioSliderProps {
  label: string;
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  accentColor?: string;
  disabled?: boolean;
  defaultValue?: number;
  className?: string;
}

export const StudioSlider: React.FC<StudioSliderProps> = ({
  label,
  ariaLabel,
  value,
  min,
  max,
  step,
  onChange,
  formatValue,
  accentColor = '#4772B3',
  disabled = false,
  defaultValue,
  className = '',
}) => {
  const [editingNumber, setEditingNumber] = useState(false);
  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const clamped = clampSliderValue(value, min, max);
  const { pct, leftPct, widthPct, zeroPct } = sliderFillGeometry(clamped, min, max);
  const displayValue = formatSliderValue(clamped, step, formatValue);
  const canReset = !disabled && isSliderModified(clamped, defaultValue, step);
  const defaultPct =
    defaultValue !== undefined && Number.isFinite(defaultValue)
      ? sliderPercent(defaultValue, min, max)
      : null;
  const activeInteraction = (isDragging || isFocused) && !disabled;

  const openNumberEdit = () => {
    if (disabled) return;
    setDraft(String(snapSliderValue(clamped, min, max, step)));
    setEditingNumber(true);
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      onChange(clampSliderValue(parsed, min, max));
    }
    setEditingNumber(false);
  };

  return (
    <div
      data-testid="studio-slider"
      title={
        disabled
          ? undefined
          : `${label}: ${displayValue} (Drag to adjust · Click value to type)`
      }
      onDoubleClick={openNumberEdit}
      className={`group/slider relative rounded-md bg-[#191B20] border px-2.5 py-1.5 select-none transition-colors duration-150 ${
        disabled
          ? 'opacity-45 border-[#272A33] cursor-not-allowed'
          : activeInteraction
            ? 'border-[#4772B3] bg-[#1E2129]'
            : 'border-[#2A2E38] hover:border-[#3F4554] hover:bg-[#1D2026]'
      } ${className}`}
    >
      {/* Header Row: Label + Reset Affordance + Click-to-Type Value Readout */}
      <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
        <span
          className={`text-[10.5px] font-medium truncate leading-none transition-colors duration-150 ${
            activeInteraction
              ? 'text-white'
              : 'text-[#B9C1CF] group-hover/slider:text-[#F1F5F9]'
          }`}
        >
          {label}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {canReset && !editingNumber && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Reset ${label}`}
              title={`Reset ${label} to default`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(defaultValue!);
              }}
              className="w-4 h-4 rounded flex items-center justify-center text-[#FF9D33]/85 hover:text-white hover:bg-[#FF8800]/25 transition-colors duration-150"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
          )}

          {editingNumber && !disabled ? (
            <input
              type="number"
              aria-label={`Edit ${ariaLabel || label}`}
              autoFocus
              min={min}
              max={max}
              step={step}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingNumber(false);
                }
              }}
              className="w-16 px-1.5 py-[2px] rounded bg-[#0F1115] border border-[#4772B3] text-right font-mono tabular-nums text-[10px] text-white focus:outline-none leading-none"
            />
          ) : (
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                openNumberEdit();
              }}
              title={disabled ? undefined : `Click to enter exact value for ${label}`}
              className={`px-1.5 py-[2px] rounded bg-[#121419] border font-mono tabular-nums text-[10px] leading-none transition-colors duration-150 ${
                disabled
                  ? 'border-[#252831] text-[#848C9C] cursor-not-allowed'
                  : activeInteraction
                    ? 'border-[#4772B3] text-white cursor-text'
                    : 'border-[#2A2E39] hover:border-[#4772B3]/80 text-[#E6EBF3] hover:text-white cursor-text'
              }`}
            >
              {displayValue}
            </button>
          )}
        </div>
      </div>

      {/* Track Row: Recessed Groove + Precision Scale Ticks + Glowing Fill + Sculpted Thumb */}
      <div className="relative h-3.5 flex items-center">
        {/* Subtle Quarter-Scale Ruler Ticks */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1.5 top-1/2 -translate-y-1/2 flex justify-between pointer-events-none"
        >
          <span className="w-[1px] h-2 bg-transparent" />
          <span className="w-[1px] h-[7px] bg-[#363B48]/70 rounded-full" />
          <span className="w-[1px] h-[9px] bg-[#464D5E]/80 rounded-full" />
          <span className="w-[1px] h-[7px] bg-[#363B48]/70 rounded-full" />
          <span className="w-[1px] h-2 bg-transparent" />
        </div>

        {/* Recessed Track Rail */}
        <div
          aria-hidden="true"
          className="relative w-full h-[5px] rounded-full bg-[#0E1014] border border-[#272B35] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)] overflow-hidden pointer-events-none"
        >
          {/* Active Proportional Fill */}
          <div
            style={{
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              background: `linear-gradient(90deg, ${accentColor}99 0%, ${accentColor} 100%)`,
              boxShadow:
                widthPct > 0
                  ? `0 0 8px ${accentColor}45, inset 0 1px 0 rgba(255,255,255,0.28)`
                  : 'none',
            }}
            className="absolute inset-y-0 rounded-full transition-[width,left] duration-75 ease-out"
          />
        </div>

        {/* Bipolar Zero-Origin Marker */}
        {zeroPct !== null && (
          <div
            aria-hidden="true"
            style={{ left: `calc(${zeroPct}% - 1px)` }}
            className="absolute top-1/2 -translate-y-1/2 w-[1.5px] h-2.5 rounded-full bg-[#7A8499]/85 pointer-events-none"
          />
        )}

        {/* Default Value Reference Tick */}
        {defaultPct !== null && defaultPct > 2 && defaultPct < 98 && zeroPct === null && (
          <div
            aria-hidden="true"
            style={{ left: `calc(${defaultPct}% - 1px)` }}
            className="absolute top-1/2 -translate-y-1/2 w-[1.5px] h-2.5 rounded-full bg-[#687285]/75 pointer-events-none"
          />
        )}

        {/* Precision Machined Metallic Thumb Knob */}
        <div
          aria-hidden="true"
          style={{
            left: `calc(${pct}% - ${(pct / 100) * 12}px)`,
            background: 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 100%)',
            boxShadow: activeInteraction
              ? `0 0 0 3px ${accentColor}4A, 0 1px 4px rgba(0,0,0,0.9)`
              : '0 1px 4px rgba(0,0,0,0.9)',
          }}
          className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border border-[#0C0E13] flex items-center justify-center pointer-events-none transition-transform duration-100 ease-out ${
            activeInteraction
              ? 'scale-115'
              : disabled
                ? ''
                : 'group-hover/slider:scale-110'
          }`}
        >
          <span
            style={{ backgroundColor: accentColor }}
            className="w-[5px] h-[5px] rounded-full shadow-[inset_0_0.5px_1px_rgba(0,0,0,0.45)]"
          />
        </div>

        {/* Accessible Native Range Input */}
        <input
          type="range"
          aria-label={ariaLabel || label}
          min={min}
          max={max}
          step={step}
          value={clamped}
          disabled={disabled}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onPointerDown={() => setIsDragging(true)}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="studio-slider-input absolute -inset-y-1 inset-x-0 z-10 w-full opacity-0 cursor-ew-resize disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );
};
