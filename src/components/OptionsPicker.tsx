import type { TrackKind } from "../lib/types";
import { STEPS_PER_BAR } from "../lib/types";
import type { Candidate } from "../lib/generators/candidates";
import { chordName, noteNamesFor } from "../lib/theory";
import { MOODS } from "../lib/generators/chords";
import { BASS_STYLES } from "../lib/generators/bass";
import { MELODY_STYLES } from "../lib/generators/melody";
import { useStore } from "../store/useStore";
import { cancelOptions, keepOption, moreLikeThis, newOptions, previewOption } from "../store/actions";
import { MiniPreview } from "./MiniPreview";

/** One-line summary of what makes an option different. */
function describe(c: Candidate, kind: TrackKind, bars: number, names: string[]): string {
  const m = c.score.metrics;
  const pct = (x: number | undefined) => `${Math.round((x ?? 0) * 100)}%`;
  switch (kind) {
    case "drums": return `${Math.round((c.hits?.length ?? 0) / bars)} hits/bar`;
    case "bass": return "Kick lock" in m ? `${Math.round((c.notes?.length ?? 0) / bars)}/bar · kick ${pct(m["Kick lock"])}` : `${Math.round((c.notes?.length ?? 0) / bars)} notes/bar`;
    case "melody": return `${Math.round((c.notes?.length ?? 0) / bars)} notes/bar · fit ${pct(m["Chord fit"])}`;
    case "chords": {
      // Show each distinct chord once, in order (a 4-chord loop repeated over 8 bars reads as 4 names).
      const seq: string[] = [];
      for (const ch of c.chords ?? []) {
        const n = chordName(ch, names);
        if (seq[seq.length - 1] !== n) seq.push(n);
      }
      return seq.slice(0, 4).join(" · ");
    }
  }
}

export function OptionsPicker() {
  const picker = useStore((s) => s.picker);
  const selected = useStore((s) => s.selected);
  const bars = useStore((s) => s.project.bars);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  if (!picker || picker.kind !== selected) return null;
  const names = noteNamesFor(key, scale);
  const total = bars * STEPS_PER_BAR;
  const bred = picker.candidates.some((c) => c.parent);
  const styleNames: Record<string, string> = picker.kind === "bass" ? BASS_STYLES : picker.kind === "melody" ? MELODY_STYLES : {};
  const label = (c: Candidate, i: number) => {
    if (c.parent) return "Your pick";
    if (picker.kind === "chords" && c.mood) return MOODS[c.mood]?.name.split(" (")[0] ?? `Option ${i + 1}`;
    if (c.style && c.style !== picker.original.style) return styleNames[c.style] ?? `Option ${i + 1}`;
    return `Option ${i + 1}`;
  };

  return (
    <section className="picker" aria-label="Options">
      <div className="picker-head">
        <h3>{bred ? "More like this" : "Options"} <span>· click to hear</span></h3>
        <button className="link-btn" onClick={newOptions} title="A fresh set of options">↻ New set</button>
      </div>
      <div className="option-grid">
        {picker.candidates.map((c, i) => (
          <div key={i} className={`option ${picker.active === i ? "active" : ""}`}>
            <button className="option-main" onClick={() => previewOption(i)} aria-pressed={picker.active === i}
              title={Object.entries(c.score.metrics).map(([k, v]) => `${k}: ${Math.round(v * 100)}%`).join("\n")}>
              <MiniPreview total={total} hits={c.hits} notes={c.notes} className="option-mini" />
              <span className="option-meta">
                <span className="option-label">{label(c, i)}</span>
                {picker.kind !== "chords" && <span className="score" title="Musical quality score (hover the card for details)">{Math.round(c.score.total * 100)}</span>}
              </span>
              <span className="option-desc">{describe(c, picker.kind, bars, names)}</span>
            </button>
            <button className="link-btn breed" onClick={() => moreLikeThis(i)} title="Breed three variations of this one">♥ More like this</button>
          </div>
        ))}
      </div>
      <div className="picker-actions">
        <button className="btn primary" disabled={picker.active === null} onClick={keepOption}>Keep this</button>
        <button className="btn" onClick={cancelOptions}>Cancel</button>
      </div>
    </section>
  );
}
