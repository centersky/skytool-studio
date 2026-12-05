import React, { useEffect, useRef, useState } from 'react';
import { fitPhotoFrame } from '../utils/photoStudio';

const STORAGE_PREFIX = 'fivem-studio:layout:v1:';
const RESET_EVENT = 'fivem-studio:reset-layout';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function resetPanelLayout() {
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch { /* Storage can be disabled. */ }
  window.dispatchEvent(new Event(RESET_EVENT));
}

export function usePanelSize(key: string, defaultValue: number | null) {
  const read = () => {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      const value = raw === null ? NaN : Number(raw);
      return Number.isFinite(value) && value >= 0 && value <= 4000 ? value : defaultValue;
    } catch { return defaultValue; }
  };
  const [value, setValue] = useState(read);
  // The key may change when switching between stacked and side-by-side layouts.
  useEffect(() => { setValue(read()); }, [key]);
  useEffect(() => {
    const reset = () => {
      try { window.localStorage.removeItem(STORAGE_PREFIX + key); } catch { /* Storage can be disabled. */ }
      setValue(defaultValue);
    };
    window.addEventListener(RESET_EVENT, reset);
    return () => window.removeEventListener(RESET_EVENT, reset);
  }, [key, defaultValue]);
  const update = (next: number | null) => {
    setValue(next);
    try {
      if (next === null) window.localStorage.removeItem(STORAGE_PREFIX + key);
      else window.localStorage.setItem(STORAGE_PREFIX + key, String(next));
    } catch { /* Resizing also works without persistent storage. */ }
  };
  return [value, update] as const;
}

export function useElementSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

interface ResizeHandleProps {
  label: string;
  axis: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  onReset: () => void;
  getValue?: () => number;
  reverse?: boolean;
  className?: string;
}

export function ResizeHandle({ label, axis, value, min, max, onChange, onReset, getValue, reverse = false, className = '' }: ResizeHandleProps) {
  const drag = useRef<{ pointer: number; start: number; value: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const finish = () => { drag.current = null; setDragging(false); };
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(clamp(value, min, max))}
      tabIndex={0}
      title={`${label} · Drag or use arrow keys · Double-click to reset`}
      className={`panel-resize-handle panel-resize-${axis} ${dragging ? 'is-dragging' : ''} ${className}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, start: axis === 'x' ? event.clientX : event.clientY, value: getValue?.() ?? value };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (!drag.current || drag.current.pointer !== event.pointerId) return;
        event.preventDefault(); event.stopPropagation();
        const delta = (axis === 'x' ? event.clientX : event.clientY) - drag.current.start;
        onChange(clamp(drag.current.value + delta * (reverse ? -1 : 1), min, max));
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        event.currentTarget.releasePointerCapture(event.pointerId);
        finish();
      }}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation(); onReset(); }}
      onKeyDown={(event) => {
        const decrease = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
        const increase = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
        if (event.key === 'Home') { event.preventDefault(); onReset(); }
        if (event.key !== decrease && event.key !== increase) return;
        event.preventDefault(); event.stopPropagation();
        const delta = (event.key === increase ? 1 : -1) * (reverse ? -1 : 1) * (event.shiftKey ? 40 : 10);
        onChange(clamp((getValue?.() ?? value) + delta, min, max));
      }}
    />
  );
}

/** Shares the available workspace with neighboring panels and the 3D viewport. */
export function WorkspacePanel({ id, label, defaultWidth, side = 'left', concealed = false, children }: {
  id: string; label: string; defaultWidth: string; side?: 'left' | 'right'; concealed?: boolean; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const changed = () => setStacked(media.matches);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  const parentRef = useRef<HTMLElement | null>(null);
  useEffect(() => { parentRef.current = ref.current?.parentElement ?? null; });
  // Observe the workspace as well as the panel so browser resizing updates limits.
  const ownSize = useElementSize(ref);
  const parentSize = useElementSize(parentRef);
  const [preferred, setPreferred] = usePanelSize(`${id}-${stacked ? 'height' : 'width'}`, null);
  const parentLength = stacked ? parentSize.height : parentSize.width;
  const fraction = Number(ref.current?.parentElement?.dataset.sidePanels || 1);
  const max = Math.max(0, parentLength * .8 / fraction);
  const min = Math.min(stacked ? 100 : 240, max);
  const actual = stacked ? ownSize.height : ownSize.width;
  return (
    <div ref={ref} data-workspace-panel={id} className="workspace-panel" style={{
      display: concealed ? 'none' : undefined,
      '--panel-width': preferred !== null && !stacked ? `${clamp(preferred, min, max)}px` : defaultWidth,
      '--panel-height': preferred !== null && stacked ? `${clamp(preferred, min, max)}px` : '45%',
    } as React.CSSProperties}>
      {children}
      <ResizeHandle label={label} axis={stacked ? 'y' : 'x'} value={actual} min={min} max={max}
        getValue={() => { const rect = ref.current!.getBoundingClientRect(); return stacked ? rect.height : rect.width; }}
        reverse={!stacked && side === 'right'} onChange={setPreferred} onReset={() => setPreferred(null)}
        className={stacked ? 'panel-edge-bottom' : side === 'right' ? 'panel-edge-left' : 'panel-edge-right'} />
    </div>
  );
}

/** Keep the same mounted viewport while fitting the actual photographic composition. */
export function ViewportFrame({ aspect, children }: { aspect: number | null; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), size = useElementSize(ref);
  const fitted = aspect ? fitPhotoFrame(size.width, size.height, aspect) : size;
  return <div ref={ref} className="absolute inset-0 flex items-center justify-center" style={{ background: aspect ? '#11151B' : undefined }}>
    <div data-testid="viewport-frame" className="relative min-w-0 min-h-0" style={{ width: aspect ? fitted.width : '100%', height: aspect ? fitted.height : '100%' }}>{children}</div>
  </div>;
}

/** A scrollable properties subsection whose resize pushes following controls down. */
export function ResizableSection({ id, label, defaultHeight, children, className = '' }: {
  id: string; label: string; defaultHeight: number; children: React.ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = usePanelSize(id, defaultHeight);
  const size = useElementSize(ref);
  return (
    <div className="resizable-section" ref={ref}>
      <div className={className} style={{ height: clamp(height ?? defaultHeight, 56, 720) }}>
        {children}
      </div>
      <ResizeHandle label={label} axis="y" min={56} max={720} value={size.height - 6}
        getValue={() => ref.current!.getBoundingClientRect().height - 6}
        onChange={setHeight} onReset={() => setHeight(defaultHeight)} />
    </div>
  );
}
