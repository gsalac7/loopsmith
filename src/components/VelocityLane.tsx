import { useEffect, useRef } from "react";
import type { Project } from "../lib/types";
import { useStore } from "../store/useStore";
import type { VelocityItem } from "../lib/velocity";

const LANE_H = 64;

/**
 * Bars showing how hard each note/hit plays. Click or drag across to paint velocities
 * (dragging draws a line, great for hi-hat roll swells). One drag = one undo step.
 */
export function VelocityLane({ items, total, cellW, labelW, label, onSet }: {
  items: VelocityItem[];
  total: number;
  cellW: number;
  labelW: number;
  label: string;
  /** Set velocity for everything starting at these steps (called during the drag, no history). */
  onSet: (changes: Map<number, number>) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ before: Project; last: { step: number; vel: number } | null } | null>(null);
  const steps = new Set(items.map((i) => i.step));

  const at = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    const step = Math.floor((clientX - r.left) / cellW);
    const vel = Math.round(Math.max(1, Math.min(127, (1 - (clientY - r.top) / LANE_H) * 127)));
    return { step, vel };
  };

  const paint = (to: { step: number; vel: number }) => {
    const d = drag.current;
    if (!d) return;
    const from = d.last ?? to;
    const changes = new Map<number, number>();
    const [a, b] = from.step <= to.step ? [from, to] : [to, from];
    for (let s = Math.max(0, a.step); s <= Math.min(total - 1, b.step); s++) {
      if (!steps.has(s)) continue;
      const t = b.step === a.step ? 1 : (s - a.step) / (b.step - a.step);
      changes.set(s, Math.round(a.vel + (b.vel - a.vel) * t));
    }
    if (changes.size) onSet(changes);
    d.last = to;
  };

  useEffect(() => {
    const move = (e: PointerEvent) => drag.current && ref.current && paint(at(e.clientX, e.clientY));
    const up = () => {
      if (drag.current) useStore.getState().pushHistory(drag.current.before);
      drag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  return (
    <div className="vel-lane" style={{ height: LANE_H }}>
      <div className="vel-label" style={{ width: labelW }} title="How hard each note plays. Drag across the bars to change it.">
        <span>Velocity</span>
        <em>{label}</em>
      </div>
      <div
        ref={ref}
        className="vel-area"
        style={{ width: total * cellW, height: LANE_H }}
        onPointerDown={(e) => {
          e.preventDefault();
          drag.current = { before: useStore.getState().project, last: null };
          paint(at(e.clientX, e.clientY));
        }}
      >
        {items.map((i) => (
          <div key={i.step} className="vel-bar" style={{ left: i.step * cellW + cellW * 0.25, width: Math.max(3, cellW * 0.5), height: (i.vel / 127) * (LANE_H - 6) }} title={`Velocity ${i.vel}`} />
        ))}
      </div>
    </div>
  );
}
