// iOS-style scroll wheel (scroll-snap). Used by the Hebrew date wheel picker.
import { useEffect, useRef } from 'preact/hooks';

const ROW = 52;

export function Wheel<T extends string | number>({ items, value, onChange, label }: { items: { v: T; l: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = Math.max(0, items.findIndex(i => i.v === value));
  const settling = useRef<number | undefined>(undefined);
  useEffect(() => { const el = ref.current; if (el && Math.round(el.scrollTop / ROW) !== idx) el.scrollTo({ top: idx * ROW }); }, [idx, items.length]);
  const onScroll = () => {
    clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      const el = ref.current; if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
      if (items[i] && items[i].v !== value) onChange(items[i].v);
    }, 120);
  };
  return (
    <div class="wheel" role="listbox" aria-label={label} tabIndex={0}
      onKeyDown={e => { if (e.key === 'ArrowDown' && idx < items.length - 1) onChange(items[idx + 1].v); if (e.key === 'ArrowUp' && idx > 0) onChange(items[idx - 1].v); }}>
      <div class="wheel-scroll" ref={ref} onScroll={onScroll}>
        <div class="wheel-pad" />
        {items.map((it, i) => <div class={`wheel-item ${i === idx ? 'on' : ''}`} role="option" aria-selected={i === idx} onClick={() => onChange(it.v)}>{it.l}</div>)}
        <div class="wheel-pad" />
      </div>
      <div class="wheel-lines" aria-hidden="true" />
    </div>
  );
}
