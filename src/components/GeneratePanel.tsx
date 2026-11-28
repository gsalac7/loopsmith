import type { ReactNode } from "react";
import type { BassStyle, ChordExt, ChordRhythm, DrumGenre, HarmonicRhythm, MelodyStyle, NoteTrackKind, TrackKind } from "../lib/types";
import { useStore, type AiStatus } from "../store/useStore";
import { AI_MODEL_FOR, generate, patchSettings, runAi, showOptions, transformDrums, transformNotes, variation, type AiAction } from "../store/actions";
import { OptionsPicker } from "./OptionsPicker";
import { DRUM_GENRES } from "../lib/generators/drums";
import { BASS_STYLES } from "../lib/generators/bass";
import { MELODY_STYLES } from "../lib/generators/melody";
import { CHORD_RHYTHM_NAMES, MOODS } from "../lib/generators/chords";
import { noteName, scaleDef } from "../lib/theory";
import { Seg, Select, Slider } from "./ui";
import { TRACK_META } from "../lib/trackMeta";

export function GeneratePanel() {
  const kind = useStore((s) => s.selected);
  const meta = TRACK_META[kind];
  return (
    <aside className={`genpanel ${kind}`} aria-label={`${meta.name} generator`}>
      <div className="gen-head">
        <h2><span className="dot" /> {meta.name}</h2>
        <div className="gen-main">
          <button className="btn primary big" onClick={() => generate(kind)} title="Tries dozens of takes and keeps the best one (Enter)">🎲 Generate</button>
          <button className="btn big" onClick={() => variation(kind)} title="Keep the feel, change some details (V)">Variation</button>
        </div>
        <button className="btn options-btn" onClick={() => showOptions(kind)} title="Compare 4 different takes while the loop plays (B)">🔀 Show 4 options</button>
      </div>
      <OptionsPicker />
      {kind === "drums" && <DrumControls />}
      {kind === "bass" && <BassControls />}
      {kind === "melody" && <MelodyControls />}
      {kind === "chords" && <ChordControls />}
      <AiSection kind={kind} />
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="gen-section"><h3>{title}</h3>{children}</section>;
}

function Tools({ items }: { items: [string, string, () => void][] }) {
  return (
    <div className="tools">
      {items.map(([label, title, run]) => <button key={label} className="tool" title={title} onClick={run}>{label}</button>)}
    </div>
  );
}

function DrumControls() {
  const s = useStore((st) => st.project.tracks.drums.settings);
  return (
    <>
      <Section title="Style">
        <Select label="Groove" value={s.genre} onChange={(genre: DrumGenre) => patchSettings("drums", { genre })}
          options={Object.entries(DRUM_GENRES).map(([value, g]) => ({ value: value as DrumGenre, label: g.name }))} />
        <Slider label="Complexity" value={s.complexity} onChange={(complexity) => patchSettings("drums", { complexity })} title="How many optional hits (ghost notes, extra kicks, hat rolls)" />
        <Slider label="Bar-to-bar variation" value={s.variation} onChange={(variation) => patchSettings("drums", { variation })} />
        <label className="check"><input type="checkbox" checked={s.fills} onChange={(e) => patchSettings("drums", { fills: e.target.checked })} /> Fill at the end of the loop</label>
      </Section>
      <Section title="Tools">
        <Tools items={[
          ["← Shift", "Nudge everything one step earlier", () => transformDrums("left")],
          ["Shift →", "Nudge everything one step later", () => transformDrums("right")],
          ["Humanize", "Randomize velocities a little", () => transformDrums("humanize")],
          ["Copy bar 1", "Repeat the first bar across the loop", () => transformDrums("repeat")],
          ["Add fill", "Drop a fill at the end", () => transformDrums("fill")],
          ["Clear", "Remove all hits", () => transformDrums("clear")],
        ]} />
      </Section>
    </>
  );
}

function NoteTools({ kind }: { kind: NoteTrackKind }) {
  return (
    <Section title="Tools">
      <Tools items={[
        ["▲ Step", "Up one scale step", () => transformNotes(kind, "up")],
        ["▼ Step", "Down one scale step", () => transformNotes(kind, "down")],
        ["▲ Oct", "Up an octave", () => transformNotes(kind, "octUp")],
        ["▼ Oct", "Down an octave", () => transformNotes(kind, "octDown")],
        ["← Shift", "Nudge one step earlier", () => transformNotes(kind, "left")],
        ["Shift →", "Nudge one step later", () => transformNotes(kind, "right")],
        ...(kind === "chords" ? [] : ([
          ["Reverse", "Play it backwards", () => transformNotes(kind, "reverse")],
          ["Invert", "Flip the melody upside down", () => transformNotes(kind, "invert")],
          ["2× speed", "Double time", () => transformNotes(kind, "double")],
          ["½ speed", "Half time", () => transformNotes(kind, "half")],
        ] as [string, string, () => void][])),
        ["Humanize", "Randomize velocities a little", () => transformNotes(kind, "humanize")],
        ["Fit scale", "Snap every note into the key", () => transformNotes(kind, "fit")],
        ["Copy bar 1", "Repeat the first bar across the loop", () => transformNotes(kind, "repeat")],
        ["Clear", "Remove all notes", () => transformNotes(kind, "clear")],
      ]} />
    </Section>
  );
}

function OctaveControl({ value, onChange, label = "Register" }: { value: number; onChange: (v: number) => void; label?: string }) {
  return (
    <div className="field octave">
      <span>{label}</span>
      <div className="stepper">
        <button onClick={() => onChange(value - 12)} aria-label="Octave down">−</button>
        <span className="mono">{noteName(value)}</span>
        <button onClick={() => onChange(value + 12)} aria-label="Octave up">+</button>
      </div>
    </div>
  );
}

function BassControls() {
  const s = useStore((st) => st.project.tracks.bass.settings);
  return (
    <>
      <Section title="Style">
        <Select label="Bassline" value={s.style} onChange={(style: BassStyle) => patchSettings("bass", { style })}
          options={Object.entries(BASS_STYLES).map(([value, label]) => ({ value: value as BassStyle, label }))} />
        <OctaveControl value={s.octave} onChange={(octave) => patchSettings("bass", { octave: Math.max(24, Math.min(60, octave)) })} />
        <Slider label="Busyness" value={s.density} onChange={(density) => patchSettings("bass", { density })} />
        <Slider label="Glides" value={s.slides} onChange={(slides) => patchSettings("bass", { slides })} title="How often notes slide into each other (808 & acid styles)" />
        {s.style === "followKick" && <p className="note-text">Plays on every kick drum hit, so bass and drums lock together.</p>}
      </Section>
      <NoteTools kind="bass" />
    </>
  );
}

function MelodyControls() {
  const s = useStore((st) => st.project.tracks.melody.settings);
  return (
    <>
      <Section title="Style">
        <Select label="Melody" value={s.style} onChange={(style: MelodyStyle) => patchSettings("melody", { style })}
          options={Object.entries(MELODY_STYLES).map(([value, label]) => ({ value: value as MelodyStyle, label }))} />
        <OctaveControl value={s.octave} onChange={(octave) => patchSettings("melody", { octave: Math.max(48, Math.min(96, octave)) })} />
        <Slider label="Note density" value={s.density} onChange={(density) => patchSettings("melody", { density })} />
        <Slider label="Range" value={s.range} min={7} max={24} step={1} format={(v) => `${v} st`} onChange={(range) => patchSettings("melody", { range })} title="How wide the melody can move, in semitones" />
        <Slider label="Leaps" value={s.movement} onChange={(movement) => patchSettings("melody", { movement })} title="Stepwise (low) vs. jumpy (high)" />
        <Slider label="Repetition" value={s.repetition} onChange={(repetition) => patchSettings("melody", { repetition })} title="How strongly the motif repeats. Catchy hooks repeat a lot." />
      </Section>
      <NoteTools kind="melody" />
    </>
  );
}

function ChordControls() {
  const s = useStore((st) => st.project.tracks.chords.settings);
  const family = useStore((st) => scaleDef(st.project.scale).family);
  const moods = Object.entries(MOODS).filter(([id, m]) => id === "random" || m.family === family);
  const other = Object.entries(MOODS).filter(([id, m]) => id !== "random" && m.family !== family);
  return (
    <>
      <Section title="Progression">
        <Select label="Mood" value={s.mood} onChange={(mood: string) => patchSettings("chords", { mood, ...(MOODS[mood]?.ext ? { ext: MOODS[mood].ext } : {}) })}
          options={[...moods, ...other].map(([value, m]) => ({ value, label: m.family !== family && value !== "random" ? `${m.name} (borrowed)` : m.name }))} />
        <div className="field"><span>Color</span>
          <Seg value={s.ext} onChange={(ext: ChordExt) => patchSettings("chords", { ext })}
            options={[{ value: "triad", label: "Triads" }, { value: "7th", label: "7ths" }, { value: "9th", label: "9ths" }]} />
        </div>
        <div className="field"><span>Change every</span>
          <Seg value={s.harmonicRhythm} onChange={(harmonicRhythm: HarmonicRhythm) => patchSettings("chords", { harmonicRhythm })}
            options={[{ value: "half", label: "½ bar" }, { value: "bar", label: "1 bar" }, { value: "twoBars", label: "2 bars" }]} />
        </div>
        <Select label="Rhythm" value={s.rhythm} onChange={(rhythm: ChordRhythm) => patchSettings("chords", { rhythm })}
          options={Object.entries(CHORD_RHYTHM_NAMES).map(([value, label]) => ({ value: value as ChordRhythm, label }))} />
        <OctaveControl label="Voicing" value={s.centre} onChange={(centre) => patchSettings("chords", { centre: Math.max(48, Math.min(76, centre)) })} />
        <p className="note-text">Click any chord name above the grid to swap it. Bass and melody can re-fit to your changes.</p>
      </Section>
      <NoteTools kind="chords" />
    </>
  );
}

const AI_BUTTONS: Record<TrackKind, { action: AiAction; label: string; title: string }[]> = {
  drums: [
    { action: "drums", label: "AI groove", title: "A brand-new groove from a neural network trained on real drummers" },
    { action: "drumsSimilar", label: "AI: similar", title: "Keeps your groove's DNA and generates a close cousin" },
    { action: "trio", label: "AI band (trio)", title: "Writes melody, bass and drums together" },
  ],
  bass: [{ action: "trio", label: "AI band (trio)", title: "Writes melody, bass and drums together" }],
  melody: [
    { action: "melody", label: "AI melody", title: "A fresh 2-bar melody, moved into your key" },
    { action: "melodySimilar", label: "AI: similar", title: "A variation that keeps your melody's character" },
    { action: "improvise", label: "AI over chords", title: "Improvises a line that follows your exact chords" },
    { action: "continue", label: "AI continue", title: "Keeps bar 1 and writes what comes next" },
    { action: "trio", label: "AI band (trio)", title: "Writes melody, bass and drums together" },
  ],
  chords: [],
};

function AiSection({ kind }: { kind: TrackKind }) {
  const buttons = AI_BUTTONS[kind];
  const temperature = useStore((s) => s.temperature);
  const busy = useStore((s) => s.aiBusy);
  const status = useStore((s) => s.ai);
  if (buttons.length === 0) return null;
  return (
    <Section title="AI (Magenta)">
      <div className="ai-buttons">
        {buttons.map((b) => {
          const st: AiStatus = status[AI_MODEL_FOR[b.action]] ?? "idle";
          return (
            <button key={b.action} className={`btn ai ${st}`} disabled={busy} title={b.title} onClick={() => runAi(b.action)}>
              {st === "loading" ? "Downloading…" : b.label}
              {st === "ready" && <span className="ready-dot" aria-label="loaded" />}
            </button>
          );
        })}
      </div>
      <Slider label="Creativity" value={temperature} min={0.3} max={1.8} step={0.05} format={(v) => v.toFixed(2)}
        onChange={(t) => useStore.getState().set({ temperature: t })} title="Low = safe and predictable, high = wild" />
      <p className="note-text">Models download once (6–19 MB) and run on your machine.</p>
    </Section>
  );
}
