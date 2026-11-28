import { useEffect, useMemo, useRef, useState } from "react";
import type { DrumHit, Project } from "../lib/types";
import { beatOf, isBeat, meterGrid } from "../lib/meter";
import { DRUM_LANES } from "../lib/generators/drums";
import { usePlayhead, useStore } from "../store/useStore";
import { setHits } from "../store/actions";
import { engine } from "../audio/engine";
import { useElementSize } from "./useElementSize";
import { VelocityLane } from "./VelocityLane";
import { velocityItems } from "../lib/velocity";

const LABEL_W = 92;

/**
 * Click to toggle, drag to paint. Shift = accent, Alt/Option = ghost note.
 * Right-click a hit to cycle rolls (x2, x3, x4) for trap hi-hats.
 */
export function DrumGrid() {
  const hits = useStore((s) => s.project.tracks.drums.hits);
  const bars = useStore((s) => s.project.bars);
  const meter = useStore((s) => s.project.meter);
  const grid = meterGrid(meter);
  const total = bars * grid.spb;
  const [wrapRef, { width, height }] = useElementSize<HTMLDivElement>();
  const cellW = Math.max(16, Math.min(44, Math.floor((width - LABEL_W - 8) / total)));
  // Rows grow to fill the panel (minus ruler, hint and a horizontal scrollbar's worth).
  const rowH = Math.max(24, Math.min(44, Math.floor((height - 22 - 30 - 12 - 64) / DRUM_LANES.length)));
  // Which drum the velocity lane shows: the last one you clicked or painted (hats by default).
  const [velLane, setVelLane] = useState(3);
  const drag = useRef<{ mode: "add" | "remove"; vel: number; before: Project; touched: Set<string> } | null>(null);

  const byCell = useMemo(() => {
    const m = new Map<string, DrumHit>();
    for (const h of hits) m.set(`${h.lane}:${h.step}`, h);
    return m;
  }, [hits]);

  useEffect(() => {
    const up = () => {
      if (drag.current) useStore.getState().pushHistory(drag.current.before);
      drag.current = null;
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  const apply = (lane: number, step: number) => {
    const d = drag.current;
    if (!d) return;
    const key = `${lane}:${step}`;
    if (d.touched.has(key)) return;
    d.touched.add(key);
    useStore.getState().update((p) => {
      const rest = p.tracks.drums.hits.filter((h) => !(h.lane === lane && h.step === step));
      return setHits(p, d.mode === "add" ? [...rest, { lane, step, vel: d.vel }] : rest);
    });
    if (d.mode === "add") engine.audition("drums", lane, d.vel);
    setVelLane(lane);
  };

  const onDown = (e: React.PointerEvent, lane: number, step: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    const existing = byCell.get(`${lane}:${step}`);
    const vel = e.shiftKey ? 127 : e.altKey ? 55 : 100;
    drag.current = { mode: existing ? "remove" : "add", vel, before: useStore.getState().project, touched: new Set() };
    apply(lane, step);
  };

  const cycleRoll = (e: React.MouseEvent, lane: number, step: number) => {
    e.preventDefault();
    const hit = byCell.get(`${lane}:${step}`);
    if (!hit) return;
    const next = ((hit.ratchet ?? 1) % 4) + 1;
    useStore.getState().commit((p) => setHits(p, p.tracks.drums.hits.map((h) => (h === hit ? { ...h, ratchet: next === 1 ? undefined : next } : h))));
  };

  return (
    <div className="drumgrid" ref={wrapRef}>
      <div className="grid-scroll">
        <div className="drum-rows" style={{ width: LABEL_W + total * cellW }}>
          <StepRuler bars={bars} meter={meter} cellW={cellW} labelW={LABEL_W} />
          {DRUM_LANES.map((lane, li) => (
            <div className="drum-row" key={lane.id} style={{ height: rowH }}>
              <button className="lane-label" style={{ width: LABEL_W }} onClick={() => { engine.audition("drums", li, 110); setVelLane(li); }} title="Click to hear (and edit its velocity below)">
                {lane.name}
              </button>
              {Array.from({ length: total }, (_, step) => {
                const h = byCell.get(`${li}:${step}`);
                const pos = step % grid.spb;
                const cls = ["cell", isBeat(grid, step) ? "beat" : "", pos === 0 ? "bar" : "", beatOf(grid, pos).beat % 2 ? "alt" : "", h ? "on" : ""].join(" ");
                return (
                  <button
                    key={step}
                    className={cls}
                    style={{ width: cellW }}
                    aria-label={`${lane.name} step ${step + 1}${h ? " on" : ""}`}
                    aria-pressed={!!h}
                    onPointerDown={(e) => onDown(e, li, step)}
                    onPointerEnter={() => drag.current && apply(li, step)}
                    onContextMenu={(e) => cycleRoll(e, li, step)}
                  >
                    {h && (
                      <span className="hit" style={{ opacity: 0.35 + (h.vel / 127) * 0.65 }}>
                        {h.ratchet && h.ratchet > 1 && <span className="roll">{"•".repeat(h.ratchet)}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
          <Playhead cellW={cellW} offset={LABEL_W} />
          <VelocityLane
            items={velocityItems(hits.filter((h) => h.lane === velLane), (h) => h.step)}
            total={total}
            cellW={cellW}
            labelW={LABEL_W}
            label={DRUM_LANES[velLane].name}
            onSet={(changes) => useStore.getState().update((p) => setHits(p, p.tracks.drums.hits.map((h) => (h.lane === velLane && changes.has(h.step) ? { ...h, vel: changes.get(h.step)! } : h))))}
          />
        </div>
      </div>
      <p className="hint">Click/drag to paint · <kbd>Shift</kbd> accent · <kbd>Alt</kbd> ghost · right-click a hit for rolls</p>
    </div>
  );
}

/** Bar and beat numbers, following the meter's beat grouping (e.g. 7/8 = 2+2+3). */
export function StepRuler({ bars, meter, cellW, labelW }: { bars: number; meter: string; cellW: number; labelW: number }) {
  const grid = meterGrid(meter);
  return (
    <div className="ruler" style={{ paddingLeft: labelW }}>
      {Array.from({ length: bars }, (_, bar) =>
        grid.meter.beats.map((len, beat) => (
          <span key={`${bar}-${beat}`} className={beat === 0 ? "bar" : ""} style={{ width: cellW * len }}>
            {beat === 0 ? bar + 1 : `·${beat + 1}`}
          </span>
        )),
      )}
    </div>
  );
}

/** Bar and beat lines over a grid, positioned from the meter (CSS gradients can't do 2+2+3). */
export function BeatLines({ bars, meter, cellW }: { bars: number; meter: string; cellW: number }) {
  const grid = meterGrid(meter);
  const lines: { x: number; bar: boolean }[] = [];
  for (let b = 0; b < bars; b++) grid.beatStarts.forEach((s, i) => lines.push({ x: (b * grid.spb + s) * cellW, bar: i === 0 }));
  return (
    <div className="gridlines" style={{ ["--cw" as string]: `${cellW}px` }} aria-hidden>
      {lines.map((l) => <i key={l.x} className={l.bar ? "bar-line" : "beat-line"} style={{ left: l.x }} />)}
    </div>
  );
}

export function Playhead({ cellW, offset }: { cellW: number; offset: number }) {
  const step = usePlayhead((s) => s.step);
  if (step < 0) return null;
  return <div className="playhead" style={{ transform: `translateX(${offset + step * cellW}px)`, width: cellW }} aria-hidden />;
}
