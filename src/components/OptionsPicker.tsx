import type { TrackKind } from "../lib/types";
import { stepsPerBar } from "../lib/meter";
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

const TAGS: Record<string, string> = {
  "Chord fit": "Fits the chords", Catchiness: "Catchy", "Smooth motion": "Smooth", Shape: "Nice shape",
  Resolution: "Resolves", "Leap recovery": "Singable", "Bass interplay": "Leaves room",
  "Root on chord": "Solid", "Kick lock": "Locks to kick", "Voice leading": "Flows", Groove: "Steady",
  Downbeat: "Punchy", Clarity: "Clean", Bounce: "Bouncy", Consistency: "Steady", "Kick flow": "Tight",
};

const sizeOf = (c: Candidate) => c.hits?.length ?? c.notes?.length ?? 0;

/**
 * What makes this option stand out from the others, in plain words: busier/sparser than the rest,
 * plus the qualities where it beats the group average. Identical strengths aren't worth a tag.
 */
function tags(c: Candidate, all: Candidate[]): string[] {
  const out: string[] = [];
  const sizes = all.map(sizeOf);
  const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  if (sizeOf(c) >= avg * 1.15) out.push("Busier");
  else if (sizeOf(c) <= avg * 0.85) out.push("Sparser");
  // How it sounds compared with the others: register and how much it moves.
  if (c.notes && c.notes.length > 1 && !c.chords) {
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const pitch = (o: Candidate) => mean((o.notes ?? []).map((n) => n.pitch));
    const motion = (o: Candidate) => {
      const ps = [...(o.notes ?? [])].sort((x, y) => x.start - y.start).map((n) => n.pitch);
      return mean(ps.slice(1).map((p, i) => Math.abs(p - ps[i])));
    };
    const groupPitch = mean(all.map(pitch)), groupMotion = mean(all.map(motion));
    if (pitch(c) >= groupPitch + 1.5) out.push("Higher");
    else if (pitch(c) <= groupPitch - 1.5) out.push("Lower");
    if (motion(c) >= groupMotion * 1.2) out.push("Jumpier");
    else if (motion(c) <= groupMotion * 0.8) out.push("Smoother");
  }
  const standouts = Object.entries(c.score.metrics)
    .filter(([k, v]) => TAGS[k] && v >= 0.6)
    .map(([k, v]) => {
      const mean = all.reduce((s, o) => s + (o.score.metrics[k] ?? 0), 0) / all.length;
      return [TAGS[k], v - mean] as const;
    })
    .filter(([, lead]) => lead > 0.03)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
  for (const t of standouts) if (!out.includes(t)) out.push(t);
  // Always say something: fall back to the option's single strongest quality.
  if (out.length === 0) {
    const best = Object.entries(c.score.metrics).filter(([k]) => TAGS[k]).sort((a, b) => b[1] - a[1])[0];
    if (best) out.push(TAGS[best[0]]);
  }
  return out.slice(0, 2);
}

export function OptionsPicker() {
  const picker = useStore((s) => s.picker);
  const selected = useStore((s) => s.selected);
  const bars = useStore((s) => s.project.bars);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const pro = useStore((s) => s.pro);
  if (!picker || picker.kind !== selected) return null;
  const names = noteNamesFor(key, scale);
  const total = bars * stepsPerBar(useStore.getState().project.meter);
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
                {pro && picker.kind !== "chords" && <span className="score" title="Musical quality score (hover the card for details)">{Math.round(c.score.total * 100)}</span>}
              </span>
              <span className="option-desc">{describe(c, picker.kind, bars, names)}</span>
              {picker.kind !== "chords" && <span className="option-tags">{tags(c, picker.candidates).map((t) => <span key={t} className="tag">{t}</span>)}</span>}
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
