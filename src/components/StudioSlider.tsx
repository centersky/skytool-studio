import React, { useState } from 'react';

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

  const safeValue = Number.isFinite(value) ? value : min;
  const clamped = Math.max(min, Math.min(max, safeValue));
  const span = max - min;
  const pct = span > 0 ? Math.max(0, Math.min(100, ((clamped - min) / span) * 100)) : 0;
  const displayValue = formatValue ? formatValue(clamped) : clamped.toFixed(2);
  const canReset =
    !disabled && defaultValue !== undefined && Math.abs(clamped - defaultValue) > step * 0.5;

  const commitDraft = () => {
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      onChange(Math.max(min, Math.min(max, parsed)));
    }
    setEditingNumber(false);
  };

  if (editingNumber && !disabled) {
    return (
      <div className={`h-6 rounded bg-[#141518] border border-[#4772B3] flex items-center px-2 gap-2 ${className}`}>
        <span className="text-[10px] font-medium text-[#A8B0BE] truncate">{label}</span>
        <input
          type="number"
          aria-label={ariaLabel || label}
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
          className="ml-auto w-20 bg-transparent text-right font-mono text-[10px] text-white focus:outline-none"
        />
      </div>
    );
  }

  return (
    <div
      title={disabled ? undefined : `${label}: ${displayValue} (Drag to adjust · Double-click to type)`}
      onDoubleClick={() => {
        if (disabled) return;
        setDraft(String(clamped));
        setEditingNumber(true);
      }}
      className={`group relative h-6 rounded bg-[#17181C] border border-[#30343D] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] overflow-hidden flex items-center justify-between px-2 select-none transition-colors ${
        disabled
          ? 'opacity-45 cursor-not-allowed'
          : 'hover:border-[#4C5364] focus-within:border-[#5C89D1]'
      } ${className}`}
    >
      {/* Proportional value fill bar */}
      <div
        aria-hidden="true"
        style={{
          width: `${pct}%`,
          background: `linear-gradient(90deg, ${accentColor}30 0%, ${accentColor}6E 100%)`,
        }}
        className="absolute inset-y-0 left-0 pointer-events-none transition-[width] duration-75 ease-out"
      />
      {/* Bright leading edge tick */}
      {pct > 0.5 && (
        <div
          aria-hidden="true"
          style={{ left: `calc(${pct}% - 2px)`, backgroundColor: accentColor }}
          className="absolute inset-y-[2px] w-[2px] rounded-full opacity-85 group-hover:opacity-100 pointer-events-none"
        />
      )}

      <span className="relative z-10 text-[10px] font-medium text-[#C5CBD6] group-hover:text-white truncate pr-2 pointer-events-none">
        {label}
      </span>

      <div className="relative z-30 flex items-center gap-1 shrink-0">
        {canReset && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Reset ${label}`}
            title={`Reset ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(defaultValue!);
            }}
            className="w-2 h-2 rounded-full bg-[#FF8800]/80 hover:bg-[#FF8800] opacity-70 group-hover:opacity-100 transition-opacity"
          />
        )}
        <span className="text-[10px] font-mono text-white tabular-nums pointer-events-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
          {displayValue}
        </span>
      </div>

      <input
        type="range"
        aria-label={ariaLabel || label}
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider-input absolute inset-0 z-20 w-full h-full opacity-0 cursor-ew-resize disabled:cursor-not-allowed"
      />
    </div>
  );
};
