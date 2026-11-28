import { useState, type ReactNode } from "react";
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

const usePro = () => useStore((s) => s.pro);

export function GeneratePanel() {
  const kind = useStore((s) => s.selected);
  const meta = TRACK_META[kind];
  return (
    <aside className={`genpanel ${kind}`} aria-label={`${meta.name} generator`}>
      <div className="gen-head">
        <h2><span className="dot" /> {meta.name}</h2>
        <div className="gen-main">
          <button className="btn primary big" onClick={() => generate(kind)} title="Makes a brand-new idea for this track: tries dozens of takes and keeps the best (Enter)">🎲 Generate</button>
          <button className="btn big" onClick={() => variation(kind)} title="Keeps what you have but changes a few details (V)">Variation</button>
        </div>
        <button className="btn options-btn" onClick={() => showOptions(kind)} title="Can't decide? Hear 4 different takes and pick one (B)">🔀 Show me 4 options</button>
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

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="gen-section">
      <h3>{title}</h3>
      {hint && <p className="note-text">{hint}</p>}
      {children}
    </section>
  );
}

type Tool = [label: string, title: string, run: () => void, pro?: boolean];

function Tools({ items }: { items: Tool[] }) {
  const pro = usePro();
  return (
    <div className="tools">
      {items.filter(([, , , onlyPro]) => pro || !onlyPro).map(([label, title, run]) => (
        <button key={label} className="tool" title={title} onClick={run}>{label}</button>
      ))}
    </div>
  );
}

/** Higher/lower control. Pro mode shows the actual note. */
function OctaveControl({ value, onChange, label = "Higher / lower" }: { value: number; onChange: (v: number) => void; label?: string }) {
  const pro = usePro();
  return (
    <div className="field octave">
      <span>{label}</span>
      <div className="stepper">
        <button onClick={() => onChange(value - 12)} aria-label="Lower" title="An octave lower">▼</button>
        <span className="mono">{pro ? noteName(value) : value < 48 ? "Low" : value < 66 ? "Mid" : value < 78 ? "High" : "Very high"}</span>
        <button onClick={() => onChange(value + 12)} aria-label="Higher" title="An octave higher">▲</button>
      </div>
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
        <Slider label="Busyness" ends={["Simple", "Busy"]} value={s.complexity} onChange={(complexity) => patchSettings("drums", { complexity })}
          title="How many extra hits: ghost notes, extra kicks, hi-hat rolls" />
        <Slider label="Change between bars" ends={["Same every bar", "Keeps changing"]} value={s.variation} onChange={(variation) => patchSettings("drums", { variation })} />
        <label className="check" title="A short drum roll at the end of the loop that leads back to the start">
          <input type="checkbox" checked={s.fills} onChange={(e) => patchSettings("drums", { fills: e.target.checked })} /> Drum fill at the end
        </label>
      </Section>
      <Section title="Quick edits">
        <Tools items={[
          ["Add fill", "Drop a drum fill at the end", () => transformDrums("fill")],
          ["Humanize", "Make hits slightly uneven, like a real drummer", () => transformDrums("humanize")],
          ["Copy bar 1", "Repeat the first bar across the whole loop", () => transformDrums("repeat"), true],
          ["← Nudge", "Move everything one step earlier", () => transformDrums("left"), true],
          ["Nudge →", "Move everything one step later", () => transformDrums("right"), true],
          ["Clear", "Remove all hits", () => transformDrums("clear")],
        ]} />
      </Section>
    </>
  );
}

function NoteTools({ kind }: { kind: NoteTrackKind }) {
  return (
    <Section title="Quick edits">
      <Tools items={[
        ["▲ Octave", "Move everything up an octave", () => transformNotes(kind, "octUp")],
        ["▼ Octave", "Move everything down an octave", () => transformNotes(kind, "octDown")],
        ["▲ Step", "Up one note in the scale", () => transformNotes(kind, "up"), true],
        ["▼ Step", "Down one note in the scale", () => transformNotes(kind, "down"), true],
        ["← Nudge", "Move everything one step earlier", () => transformNotes(kind, "left"), true],
        ["Nudge →", "Move everything one step later", () => transformNotes(kind, "right"), true],
        ...(kind === "chords" ? [] : ([
          ["Reverse", "Play it backwards", () => transformNotes(kind, "reverse")],
          ["Flip", "Turn the melody upside down", () => transformNotes(kind, "invert"), true],
          ["2× speed", "Double time", () => transformNotes(kind, "double"), true],
          ["½ speed", "Half time", () => transformNotes(kind, "half"), true],
        ] as Tool[])),
        ["Humanize", "Make velocities slightly uneven, like a real player", () => transformNotes(kind, "humanize")],
        ["Fix wrong notes", "Snap every note into the key", () => transformNotes(kind, "fit"), true],
        ["Copy bar 1", "Repeat the first bar across the whole loop", () => transformNotes(kind, "repeat"), true],
        ["Clear", "Remove all notes", () => transformNotes(kind, "clear")],
      ]} />
    </Section>
  );
}

const BASS_HINTS: Partial<Record<BassStyle, string>> = {
  followKick: "Plays a note on every kick drum hit, so bass and drums punch together.",
  "808": "Long, booming notes that slide between pitches. The trap/drill sound.",
  acid: "Squelchy, bouncing 16th notes. The classic techno/house acid line.",
  walking: "Moves one note per beat, stepping toward each new chord. Jazzy.",
};

function BassControls() {
  const s = useStore((st) => st.project.tracks.bass.settings);
  return (
    <>
      <Section title="Style" hint={BASS_HINTS[s.style]}>
        <Select label="Bassline" value={s.style} onChange={(style: BassStyle) => patchSettings("bass", { style })}
          options={Object.entries(BASS_STYLES).map(([value, label]) => ({ value: value as BassStyle, label }))} />
        <OctaveControl value={s.octave} onChange={(octave) => patchSettings("bass", { octave: Math.max(24, Math.min(60, octave)) })} />
        <Slider label="How many notes" ends={["Fewer", "More"]} value={s.density} onChange={(density) => patchSettings("bass", { density })} />
        <Slider label="Slides" ends={["None", "Lots"]} value={s.slides} onChange={(slides) => patchSettings("bass", { slides })}
          title="Notes sliding into each other (808 and acid styles)" />
      </Section>
      <NoteTools kind="bass" />
    </>
  );
}

function MelodyControls() {
  const s = useStore((st) => st.project.tracks.melody.settings);
  const pro = usePro();
  return (
    <>
      <Section title="Style">
        <Select label="Melody" value={s.style} onChange={(style: MelodyStyle) => patchSettings("melody", { style })}
          options={Object.entries(MELODY_STYLES).map(([value, label]) => ({ value: value as MelodyStyle, label }))} />
        <OctaveControl value={s.octave} onChange={(octave) => patchSettings("melody", { octave: Math.max(48, Math.min(96, octave)) })} />
        <Slider label="How many notes" ends={["Fewer", "More"]} value={s.density} onChange={(density) => patchSettings("melody", { density })} />
        <Slider label="Movement" ends={["Smooth", "Jumpy"]} value={s.movement} onChange={(movement) => patchSettings("melody", { movement })}
          title="Small steps between notes, or big jumps" />
        <Slider label="Catchiness" ends={["Keeps changing", "Repeats (catchy)"]} value={s.repetition} onChange={(repetition) => patchSettings("melody", { repetition })}
          title="Hooks get stuck in your head because they repeat" />
        {pro && <Slider label="Range" value={s.range} min={7} max={24} step={1} format={(v) => `${v} semitones`} onChange={(range) => patchSettings("melody", { range })}
          title="How far up and down the melody can travel" />}
      </Section>
      <NoteTools kind="melody" />
    </>
  );
}

function ChordControls() {
  const s = useStore((st) => st.project.tracks.chords.settings);
  const family = useStore((st) => scaleDef(st.project.scale).family);
  const pro = usePro();
  const moods = Object.entries(MOODS).filter(([id, m]) => id === "random" || m.family === family);
  const other = Object.entries(MOODS).filter(([id, m]) => id !== "random" && m.family !== family);
  // Simple mode shows mood names without the roman numerals.
  const label = (name: string) => (pro ? name : name.split(" (")[0]);
  return (
    <>
      <Section title="Chord progression" hint="The chords set the mood. Bass and melody are built on top of them.">
        <Select label="Feel" value={s.mood} onChange={(mood: string) => patchSettings("chords", { mood, ...(MOODS[mood]?.ext ? { ext: MOODS[mood].ext } : {}) })}
          options={[...moods, ...other].map(([value, m]) => ({ value, label: m.family !== family && value !== "random" ? `${label(m.name)} (borrowed)` : label(m.name) }))} />
        <div className="field"><span>Richness</span>
          <Seg value={s.ext} onChange={(ext: ChordExt) => patchSettings("chords", { ext })}
            options={[{ value: "triad", label: "Simple", title: "3-note chords (triads)" }, { value: "7th", label: "Jazzy", title: "4-note chords (7ths)" }, { value: "9th", label: "Lush", title: "5-note chords (9ths)" }]} />
        </div>
        <div className="field"><span>Change chords every</span>
          <Seg value={s.harmonicRhythm} onChange={(harmonicRhythm: HarmonicRhythm) => patchSettings("chords", { harmonicRhythm })}
            options={[{ value: "half", label: "½ bar" }, { value: "bar", label: "1 bar" }, { value: "twoBars", label: "2 bars" }]} />
        </div>
        <Select label="Rhythm" value={s.rhythm} onChange={(rhythm: ChordRhythm) => patchSettings("chords", { rhythm })}
          options={Object.entries(CHORD_RHYTHM_NAMES).map(([value, l]) => ({ value: value as ChordRhythm, label: l }))} />
        {pro && <OctaveControl label="Voicing" value={s.centre} onChange={(centre) => patchSettings("chords", { centre: Math.max(48, Math.min(76, centre)) })} />}
        <p className="note-text">Tip: click any chord name above the grid to swap it for another chord that fits.</p>
      </Section>
      <NoteTools kind="chords" />
    </>
  );
}

const AI_BUTTONS: Record<TrackKind, { action: AiAction; label: string; desc: string }[]> = {
  drums: [
    { action: "drums", label: "AI groove", desc: "A new beat from an AI trained on real drummers" },
    { action: "drumsSimilar", label: "AI: similar", desc: "Same vibe as your beat, slightly different" },
    { action: "trio", label: "AI band", desc: "AI writes drums, bass and melody together" },
  ],
  bass: [{ action: "trio", label: "AI band", desc: "AI writes drums, bass and melody together" }],
  melody: [
    { action: "melody", label: "AI melody", desc: "A melody idea from AI, moved into your key" },
    { action: "melodySimilar", label: "AI: similar", desc: "Same character as yours, slightly different" },
    { action: "improvise", label: "AI over chords", desc: "AI plays along with your exact chords" },
    { action: "continue", label: "AI continue", desc: "Keeps your first bar, AI writes the rest" },
    { action: "trio", label: "AI band", desc: "AI writes drums, bass and melody together" },
  ],
  chords: [],
};

function AiSection({ kind }: { kind: TrackKind }) {
  const buttons = AI_BUTTONS[kind];
  const temperature = useStore((s) => s.temperature);
  const busy = useStore((s) => s.aiBusy);
  const status = useStore((s) => s.ai);
  const pro = usePro();
  const [open, setOpen] = useState(false);
  if (buttons.length === 0) return null;
  return (
    <section className="gen-section">
      <button className="section-toggle" onClick={() => setOpen(!open)} aria-expanded={open || pro}>
        <h3>🤖 AI ideas <span className="optional">(optional)</span></h3>
        {!pro && <span aria-hidden>{open ? "▾" : "▸"}</span>}
      </button>
      {(open || pro) && (
        <>
          <div className="ai-list">
            {buttons.map((b) => {
              const st: AiStatus = status[AI_MODEL_FOR[b.action]] ?? "idle";
              return (
                <button key={b.action} className={`ai-item ${st}`} disabled={busy} onClick={() => runAi(b.action)}>
                  <span className="ai-label">{st === "loading" ? "Downloading…" : b.label}{st === "ready" && <span className="ready-dot" aria-label="ready" />}</span>
                  <span className="ai-desc">{b.desc}</span>
                </button>
              );
            })}
          </div>
          <Slider label="AI creativity" ends={["Safe", "Wild"]} showValue={pro} value={temperature} min={0.3} max={1.8} step={0.05} format={(v) => v.toFixed(2)}
            onChange={(t) => useStore.getState().set({ temperature: t })} />
          <p className="note-text">Each AI model downloads once (6–19 MB) and then runs on your computer.</p>
        </>
      )}
    </section>
  );
}
