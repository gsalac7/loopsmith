import { useEffect, useRef, useState } from "react";
import { useStore } from "../store/useStore";
import { editChord } from "../store/actions";
import { CHORD_QUALITIES, chordName, diatonicChord, noteNamesFor, romanNumeral, scaleDef } from "../lib/theory";

/** Chord names lined up above the piano roll. Click a chord to change it. */
export function ChordStrip({ cellW, labelW }: { cellW: number; labelW: number }) {
  const chords = useStore((s) => s.project.chords);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const names = noteNamesFor(key, scale);
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="chordstrip" style={{ paddingLeft: labelW }}>
      {chords.map((c, i) => (
        <div key={i} className="chord-slot" style={{ left: labelW + c.start * cellW, width: c.dur * cellW }}>
          <button className={`chord-chip ${open === i ? "open" : ""}`} onClick={() => setOpen(open === i ? null : i)} title="Change this chord">
            <strong>{chordName(c, names)}</strong>
            {c.dur * cellW > 70 && <span className="roman">{romanNumeral(c, key)}</span>}
          </button>
          {open === i && <ChordPicker index={i} onClose={() => setOpen(null)} />}
        </div>
      ))}
    </div>
  );
}

function ChordPicker({ index, onClose }: { index: number; onClose: () => void }) {
  const chord = useStore((s) => s.project.chords[index]);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const ext = useStore((s) => s.project.tracks.chords.settings.ext);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    setTimeout(() => window.addEventListener("mousedown", close));
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  if (!chord) return null;
  const names = noteNamesFor(key, scale);
  const degrees = scaleDef(scale).chordParent ? 7 : scaleDef(scale).intervals.length;
  const diatonic = Array.from({ length: degrees }, (_, d) => diatonicChord(key, scale, d, ext));
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

  return (
    <div className="chord-picker" ref={ref} onPointerDown={(e) => e.stopPropagation()}>
      <p className="picker-label">In key</p>
      <div className="chip-row">
        {diatonic.map((c, d) => (
          <button key={d} className={`chip ${c.root === chord.root && same(c.intervals, chord.intervals) ? "on" : ""}`} onClick={() => editChord(index, c)}>
            <strong>{chordName(c, names)}</strong>
            <span className="roman">{romanNumeral(c, key)}</span>
          </button>
        ))}
      </div>
      <p className="picker-label">Flavor</p>
      <div className="chip-row">
        {CHORD_QUALITIES.map((q) => (
          <button key={q.id} className={`chip small ${same(q.intervals, chord.intervals) ? "on" : ""}`} onClick={() => editChord(index, { root: chord.root, intervals: q.intervals })}>
            {q.label}
          </button>
        ))}
      </div>
      <p className="picker-label">Root</p>
      <div className="chip-row">
        {names.map((n, r) => (
          <button key={n} className={`chip small ${r === chord.root ? "on" : ""}`} onClick={() => editChord(index, { root: r, intervals: chord.intervals })}>{n}</button>
        ))}
      </div>
    </div>
  );
}
