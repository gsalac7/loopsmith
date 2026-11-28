import { useEffect, useRef, useState, type ReactNode } from "react";

export function Slider({ label, value, min = 0, max = 1, step = 0.01, onChange, format, title, ends, showValue }: {
  label: string; value: number; min?: number; max?: number; step?: number;
  onChange: (v: number) => void; format?: (v: number) => string; title?: string;
  /** Plain-language ends, e.g. ["Fewer notes", "More notes"], shown instead of a percentage. */
  ends?: [string, string];
  showValue?: boolean;
}) {
  const value100 = `${Math.round(((value - min) / (max - min)) * 100)}%`;
  const showNumber = showValue ?? !ends;
  return (
    <label className="slider" title={title}>
      <span className="slider-top">
        <span>{label}</span>
        {showNumber && <span className="mono">{format ? format(value) : value100}</span>}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {ends && <span className="slider-ends"><span>{ends[0]}</span><span>{ends[1]}</span></span>}
    </label>
  );
}

export function Select<T extends string | number>({ label, value, options, onChange, title, className }: {
  label?: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; title?: string; className?: string;
}) {
  const sel = (
    <select
      value={String(value)}
      title={title}
      className={className}
      onChange={(e) => {
        const raw = e.target.value;
        const match = options.find((o) => String(o.value) === raw);
        if (match) onChange(match.value);
      }}
    >
      {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
    </select>
  );
  if (!label) return sel;
  return <label className="field"><span>{label}</span>{sel}</label>;
}

export function Seg<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} title={o.title} className={o.value === value ? "on" : ""} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Menu({ label, children, className }: { label: ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className={`menu ${className ?? ""}`} ref={ref}>
      <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div className="menu-pop">{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
