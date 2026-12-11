export interface SliderFillGeometry {
  pct: number;
  leftPct: number;
  widthPct: number;
  zeroPct: number | null;
}

export function clampSliderValue(value: number, min: number, max: number): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin;
  if (!Number.isFinite(value)) return safeMin;
  return Math.max(safeMin, Math.min(safeMax, value));
}

export function stepPrecision(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2;
  const normalized = step.toString().toLowerCase();
  if (normalized.includes('e-')) {
    const exp = parseInt(normalized.split('e-')[1] || '0', 10);
    return Number.isFinite(exp) ? Math.min(6, Math.max(0, exp)) : 2;
  }
  const dot = normalized.indexOf('.');
  return dot === -1 ? 0 : Math.min(6, normalized.length - dot - 1);
}

export function snapSliderValue(
  value: number,
  min: number,
  max: number,
  step: number
): number {
  const clamped = clampSliderValue(value, min, max);
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const precision = stepPrecision(step);
  const steps = Math.round((clamped - min) / step);
  const snapped = clampSliderValue(min + steps * step, min, max);
  const fixed = Number(snapped.toFixed(precision));
  return Object.is(fixed, -0) ? 0 : fixed;
}

export function sliderPercent(value: number, min: number, max: number): number {
  const clamped = clampSliderValue(value, min, max);
  const span = max - min;
  if (!Number.isFinite(span) || span <= 0) return 0;
  return Math.max(0, Math.min(100, ((clamped - min) / span) * 100));
}

export function sliderFillGeometry(
  value: number,
  min: number,
  max: number
): SliderFillGeometry {
  const pct = sliderPercent(value, min, max);
  if (min < 0 && max > 0) {
    const zeroPct = sliderPercent(0, min, max);
    return {
      pct,
      leftPct: Math.min(zeroPct, pct),
      widthPct: Math.abs(pct - zeroPct),
      zeroPct,
    };
  }
  return {
    pct,
    leftPct: 0,
    widthPct: pct,
    zeroPct: null,
  };
}

export function isSliderModified(
  value: number,
  defaultValue: number | undefined,
  step: number
): boolean {
  if (defaultValue === undefined || !Number.isFinite(defaultValue) || !Number.isFinite(value)) {
    return false;
  }
  const tolerance = Number.isFinite(step) && step > 0 ? step * 0.45 : 1e-4;
  return Math.abs(value - defaultValue) > tolerance;
}

export function stepSliderValue(
  value: number,
  deltaSteps: number,
  min: number,
  max: number,
  step: number
): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0.01;
  return snapSliderValue(clampSliderValue(value, min, max) + deltaSteps * safeStep, min, max, safeStep);
}

export function formatSliderValue(
  value: number,
  step: number,
  formatValue?: (v: number) => string
): string {
  if (formatValue) return formatValue(value);
  const precision = Math.min(3, stepPrecision(step));
  const text = value.toFixed(precision);
  return text === '-0' || text === '-0.0' || text === '-0.00' ? text.slice(1) : text;
}
