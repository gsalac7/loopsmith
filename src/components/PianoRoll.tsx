import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Note, NoteTrackKind, Project } from "../lib/types";
import { stepsPerBar } from "../lib/meter";
import { chordPcs, fittingPcs, inScale, isBlackKey, noteName, noteNamesFor, pc } from "../lib/theory";
import { useStore } from "../store/useStore";
import { setNotes } from "../store/actions";
import { engine } from "../audio/engine";
import { useElementSize } from "./useElementSize";
import { BeatLines, Playhead, StepRuler } from "./DrumGrid";
import { ChordStrip } from "./ChordStrip";
import { VelocityLane } from "./VelocityLane";
import { velocityItems } from "../lib/velocity";

const LABEL_W = 52;
const BASE_RANGE: Record<NoteTrackKind, [number, number]> = { bass: [24, 60], melody: [52, 96], chords: [40, 84] };

interface Drag {
  mode: "move" | "resize";
  index: number;
  orig: Note;
  x0: number;
  y0: number;
  row0: number;
  moved: boolean;
  before: Project;
  created: boolean;
}

/**
 * Click empty space to draw, click a note to delete, drag a note to move it, drag its right edge
 * to resize. On the bass track, right-click toggles a glide into the note.
 */
export function PianoRoll({ kind }: { kind: NoteTrackKind }) {
  const notes = useStore((s) => s.project.tracks[kind].notes);
  const bars = useStore((s) => s.project.bars);
  const meter = useStore((s) => s.project.meter);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const chords = useStore((s) => s.project.chords);
  const fold = useStore((s) => s.foldScale);
  const pro = useStore((s) => s.pro);
  const drawLen = useStore((s) => s.drawLen[kind]);
  const total = bars * stepsPerBar(meter);

  const [wrapRef, { width, height }] = useElementSize<HTMLDivElement>();
  const cellW = Math.max(12, Math.min(44, Math.floor((width - LABEL_W - 8) / total)));
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  // Rows: the track's natural range, widened to fit any existing notes.
  const rows = useMemo(() => {
    let [lo, hi] = BASE_RANGE[kind];
    for (const n of notes) {
      lo = Math.min(lo, n.pitch - 2);
      hi = Math.max(hi, n.pitch + 2);
    }
    // "Fits" = the scale plus the notes of the chords you're using (so borrowed chords' notes show).
    const fit = fittingPcs(key, scale, chords);
    const out: number[] = [];
    for (let p = hi; p >= lo; p--) if (!fold || fit.has(pc(p))) out.push(p);
    return out;
  }, [kind, notes, fold, key, scale, chords]);

  // Rows stretch to fill the panel (ruler 22 + chord strip 34 + hint/scrollbar ~34), within limits.
  const rowH = Math.max(fold ? 16 : 12, Math.min(fold ? 30 : 20, Math.floor((height - 22 - 34 - 34 - 64) / rows.length)));

  const rowOf = useMemo(() => {
    const index = new Map(rows.map((p, i) => [p, i]));
    return (pitch: number) => {
      const exact = index.get(pitch);
      if (exact !== undefined) return exact;
      let best = 0;
      rows.forEach((p, i) => { if (Math.abs(p - pitch) < Math.abs(rows[best] - pitch)) best = i; });
      return best;
    };
  }, [rows]);

  // Scroll so the notes are in view when switching tracks or scale lock, not on every edit.
  const scrolledFor = useRef("");
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const k = `${kind}:${fold}`;
    if (!el || scrolledFor.current === k) return;
    scrolledFor.current = k;
    const ps = notes.map((n) => rowOf(n.pitch));
    const mid = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : rows.length / 2;
    el.scrollTop = Math.max(0, mid * rowH - el.clientHeight / 2 + 40);
  }, [kind, fold, notes, rowOf, rows.length, rowH]);

  const locate = (clientX: number, clientY: number) => {
    const r = gridRef.current!.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    return { x, y, step: Math.floor(x / cellW), row: Math.max(0, Math.min(rows.length - 1, Math.floor(y / rowH))) };
  };

  const noteAt = (x: number, row: number) => {
    const s = x / cellW;
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (rowOf(n.pitch) === row && s >= n.start && s < n.start + n.dur) return i;
    }
    return -1;
  };

  const replace = (index: number, note: Note | null) =>
    useStore.getState().update((p) => {
      const list = p.tracks[kind].notes;
      return setNotes(p, kind, note ? list.map((n, i) => (i === index ? note : n)) : list.filter((_, i) => i !== index));
    });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return; // handled in onContextMenu
    e.preventDefault();
    const { x, y, step, row } = locate(e.clientX, e.clientY);
    if (step < 0 || step >= total) return;
    const before = useStore.getState().project;
    const hit = noteAt(x, row);
    if (hit >= 0) {
      const n = notes[hit];
      const edge = x > (n.start + n.dur) * cellW - Math.min(8, cellW / 2);
      drag.current = { mode: edge ? "resize" : "move", index: hit, orig: n, x0: x, y0: y, row0: row, moved: false, before, created: false };
      engine.audition(kind, n.pitch, n.vel);
      return;
    }
    const note: Note = { pitch: rows[row], start: step, dur: Math.max(1, Math.min(drawLen, total - step)), vel: 100 };
    useStore.getState().update((p) => setNotes(p, kind, [...p.tracks[kind].notes, note]));
    drag.current = { mode: "resize", index: notes.length, orig: note, x0: x, y0: y, row0: row, moved: false, before, created: true };
    engine.audition(kind, note.pitch, 100, note.dur);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || !gridRef.current) return;
      const { x, y } = locate(e.clientX, e.clientY);
      if (d.mode === "move") {
        const dStep = Math.round((x - d.x0) / cellW);
        const dRow = Math.round((y - d.y0) / rowH);
        if (dStep === 0 && dRow === 0 && !d.moved) return;
        const start = Math.max(0, Math.min(total - d.orig.dur, d.orig.start + dStep));
        const pitch = rows[Math.max(0, Math.min(rows.length - 1, d.row0 + dRow))];
        const cur = useStore.getState().project.tracks[kind].notes[d.index];
        if (cur && (cur.start !== start || cur.pitch !== pitch)) {
          if (cur.pitch !== pitch) engine.audition(kind, pitch, d.orig.vel);
          replace(d.index, { ...d.orig, start, pitch });
        }
        d.moved = true;
      } else {
        const end = Math.max(d.orig.start + 1, Math.min(total, Math.ceil(x / cellW)));
        const dur = d.created && Math.abs(x - d.x0) < cellW / 2 ? d.orig.dur : end - d.orig.start;
        const cur = useStore.getState().project.tracks[kind].notes[d.index];
        if (cur && cur.dur !== dur) replace(d.index, { ...cur, dur });
        d.moved = true;
      }
    };
    const up = () => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      if (d.mode === "move" && !d.moved) replace(d.index, null); // a plain click on a note deletes it
      useStore.getState().pushHistory(d.before);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  });

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const { x, row } = locate(e.clientX, e.clientY);
    const i = noteAt(x, row);
    if (i < 0) return;
    useStore.getState().commit((p) => {
      const list = p.tracks[kind].notes;
      if (kind === "bass") return setNotes(p, kind, list.map((n, j) => (j === i ? { ...n, slide: !n.slide } : n)));
      return setNotes(p, kind, list.filter((_, j) => j !== i));
    });
  };

  const gridW = total * cellW;
  const gridH = rows.length * rowH;
  const keyPc = pc(key);
  const names = noteNamesFor(key, scale);

  return (
    <div className="pianoroll" ref={wrapRef}>
      <div className="grid-scroll roll-scroll" ref={scrollRef}>
        <div className="roll-inner" style={{ width: LABEL_W + gridW }}>
          <div className="roll-sticky">
            <StepRuler bars={bars} meter={meter} cellW={cellW} labelW={LABEL_W} />
            <ChordStrip cellW={cellW} labelW={LABEL_W} />
          </div>
          <div className="roll-body" style={{ height: gridH }}>
            <div className="keys" style={{ width: LABEL_W }}>
              {rows.map((p) => (
                <button
                  key={p}
                  className={`key ${isBlackKey(p) ? "black" : "white"} ${pc(p) === keyPc ? "root" : ""}`}
                  style={{ height: rowH }}
                  onPointerDown={() => engine.audition(kind, p, 100, 4)}
                  tabIndex={-1}
                >
                  {pro ? (fold || pc(p) === 0 || pc(p) === keyPc ? noteName(p, names) : "") : pc(p) === keyPc ? `${names[keyPc]} ⌂` : pc(p) === 0 ? noteName(p, names) : ""}
                </button>
              ))}
            </div>
            <div
              className="roll-grid"
              ref={gridRef}
              style={{ left: LABEL_W, width: gridW, height: gridH }}
              onPointerDown={onPointerDown}
              onContextMenu={onContextMenu}
            >
              {rows.map((p, i) => (
                <div key={p} className={`roll-row ${isBlackKey(p) && !fold ? "black" : ""} ${pc(p) === keyPc ? "root" : ""} ${!fold && !inScale(p, key, scale) ? "out" : ""}`}
                  style={{ top: i * rowH, height: rowH }} />
              ))}
              {chords.flatMap((c, ci) => {
                const pcs = chordPcs(c);
                return rows.map((p, i) => (pcs.includes(pc(p)) ? (
                  <div key={`${ci}-${p}`} className={`ctone ${pc(p) === c.root ? "croot" : ""}`}
                    style={{ left: c.start * cellW, width: c.dur * cellW, top: i * rowH, height: rowH }} />
                ) : null));
              })}
              <BeatLines bars={bars} meter={meter} cellW={cellW} />
              {notes.map((n, i) => (
                <div
                  key={i}
                  className={`note ${n.slide ? "slide" : ""} ${fold && !rows.includes(n.pitch) ? "outside" : ""}`}
                  style={{ left: n.start * cellW + 1, top: rowOf(n.pitch) * rowH + 1, width: Math.max(4, n.dur * cellW - 2), height: rowH - 2, opacity: 0.45 + (n.vel / 127) * 0.55 }}
                  title={`${noteName(n.pitch, names)} · vel ${n.vel}${n.slide ? " · glide" : ""}`}
                >
                  {n.dur * cellW > 28 && <span>{noteName(n.pitch, names)}</span>}
                </div>
              ))}
            </div>
            <Playhead cellW={cellW} offset={LABEL_W} />
          </div>
          <VelocityLane
            items={velocityItems(notes, (n) => n.start)}
            total={total}
            cellW={cellW}
            labelW={LABEL_W}
            label=""
            onSet={(changes) => useStore.getState().update((p) => setNotes(p, kind, p.tracks[kind].notes.map((n) => (changes.has(n.start) ? { ...n, vel: changes.get(n.start)! } : n))))}
          />
        </div>
      </div>
      <p className="hint">
        <span className="legend"><i className="lg-chord" /> notes of the chord playing</span>
        <span className="legend"><i className="lg-home" /> ⌂ home note</span>
        Click to draw · click a note to delete · drag to move · drag its right edge to make it longer
        {kind === "bass" ? " · right-click a note to slide into it" : ""}
      </p>
    </div>
  );
}
