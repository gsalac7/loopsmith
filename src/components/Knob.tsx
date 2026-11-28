import { useRef } from "react";

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Logarithmic feel for frequencies and times. */
  log?: boolean;
  /** Snap to whole numbers (unison voices, semitones). */
  integer?: boolean;
  defaultValue?: number;
  format?: (v: number) => string;
  title?: string;
  size?: number;
}

const ARC = 270; // degrees of travel

/**
 * Synth-style rotary knob. Drag up/down (Shift = fine), mouse wheel, arrow keys,
 * double-click to reset. Exposed to screen readers as a slider.
 */
export function Knob({ label, value, min, max, onChange, log, integer, defaultValue, format, title, size = 44 }: KnobProps) {
  const drag = useRef<{ y: number; norm: number } | null>(null);
  const lo = log ? Math.log(Math.max(min, 1e-4)) : min;
  const hi = log ? Math.log(max) : max;
  const toNorm = (v: number) => ((log ? Math.log(Math.max(v, 1e-4)) : v) - lo) / (hi - lo);
  const fromNorm = (n: number) => {
    const c = Math.max(0, Math.min(1, n));
    const v = log ? Math.exp(lo + c * (hi - lo)) : lo + c * (hi - lo);
    // Keep stored values tidy (no 0.45000000000000007): 4 significant digits is plenty for sound.
    return integer ? Math.round(v) : Number(v.toPrecision(4));
  };
  const norm = Math.max(0, Math.min(1, toNorm(value)));
  const set = (n: number) => {
    const v = fromNorm(n);
    if (v !== value) onChange(v);
  };

  const r = size / 2 - 4;
  const c = size / 2;
  const angle = (t: number) => ((-ARC / 2 + t * ARC - 90) * Math.PI) / 180;
  const point = (t: number, rad = r) => [c + rad * Math.cos(angle(t)), c + rad * Math.sin(angle(t))];
  const arc = (t0: number, t1: number) => {
    const [x0, y0] = point(t0);
    const [x1, y1] = point(t1);
    const large = (t1 - t0) * ARC > 180 ? 1 : 0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
  };
  const [px, py] = point(norm, r - 6);
  const shown = format ? format(value) : integer ? String(Math.round(value)) : value.toFixed(2);

  return (
    <div className="knob" title={title}>
      <svg
        width={size}
        height={size}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(3))}
        aria-valuetext={shown}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, norm };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const sensitivity = e.shiftKey ? 600 : 160;
          set(drag.current.norm + (drag.current.y - e.clientY) / sensitivity);
        }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => defaultValue !== undefined && onChange(defaultValue)}
        onWheel={(e) => set(norm + (e.deltaY < 0 ? 1 : -1) * (integer ? 1 / (hi - lo) : 0.02))}
        onKeyDown={(e) => {
          const stepN = integer ? 1 / (hi - lo) : e.shiftKey ? 0.05 : 0.01;
          if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); set(norm + stepN); }
          if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); set(norm - stepN); }
        }}
      >
        <path d={arc(0, 1)} className="knob-track" />
        {norm > 0.001 && <path d={arc(0, norm)} className="knob-value" />}
        <circle cx={c} cy={c} r={r - 7} className="knob-cap" />
        <line x1={c} y1={c} x2={px} y2={py} className="knob-pointer" />
      </svg>
      <span className="knob-label">{label}</span>
      <span className="knob-readout mono">{shown}</span>
    </div>
  );
}

/** Small ADSR picture so envelopes are visible, not just numbers. */
export function EnvelopeView({ a, d, s, r }: { a: number; d: number; s: number; r: number }) {
  const W = 120, H = 40;
  const total = a + d + 0.35 + r;
  const x = (t: number) => (t / total) * W;
  const pts = [[0, H], [x(a), 2], [x(a + d), H - s * (H - 4)], [x(a + d + 0.35), H - s * (H - 4)], [W, H]];
  return (
    <svg className="env-view" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts.map((p) => p.join(",")).join(" ")} />
    </svg>
  );
}
