import { useStore } from "../store/useStore";
import { engine } from "../audio/engine";
import { KEY_TO_SEMITONE } from "../audio/input";
import { inScale, isBlackKey, pc } from "../lib/theory";
import { DRUM_LANES } from "../lib/generators/drums";
import { TRACK_META } from "../lib/trackMeta";

const SEMITONE_TO_KEY = Object.fromEntries(Object.entries(KEY_TO_SEMITONE).map(([k, s]) => [s, k.toUpperCase()]));
const DRUM_KEY_NAMES: Record<number, string> = { 0: DRUM_LANES[0].name, 2: DRUM_LANES[1].name, 4: DRUM_LANES[2].name, 5: "Hat", 7: "Open", 9: "Ride", 11: "Tom L", 1: "Tom M", 3: "Tom H" };

export function KeyboardBar() {
  const octave = useStore((s) => s.keyboardOctave);
  const active = useStore((s) => s.activeNotes);
  const recording = useStore((s) => s.recording);
  const playing = useStore((s) => s.playing);
  const midi = useStore((s) => s.midiInputs);
  const selected = useStore((s) => s.selected);
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const { set } = useStore.getState();

  const base = (octave + 1) * 12;
  const keys = Array.from({ length: 29 }, (_, i) => base - 5 + i); // G below .. B above
  const whites = keys.filter((p) => !isBlackKey(p));
  const whiteW = 100 / whites.length;

  return (
    <footer className="keyboardbar">
      <div className="kb-controls">
        <div className="kb-row">
        <button className={`btn rec ${recording ? "on" : ""}`} onClick={() => set({ recording: !recording })} title="Record what you play into the selected track while the loop plays (R)" aria-pressed={recording}>
          ● Rec
        </button>
        <span className="kb-target">into <strong>{TRACK_META[selected].name}</strong>{recording && !playing ? " · press play" : ""}</span>
        </div>
        <div className="kb-row">
        <div className="stepper">
          <button onClick={() => set({ keyboardOctave: Math.max(0, octave - 1) })} title="Octave down (Z)" aria-label="Octave down">−</button>
          <span className="mono">C{octave}</span>
          <button onClick={() => set({ keyboardOctave: Math.min(7, octave + 1) })} title="Octave up (X)" aria-label="Octave up">+</button>
        </div>
        <span className="midi-status" title={midi.length ? midi.join(", ") : "Plug in a MIDI keyboard to play and record"}>{midi.length ? `🎛 ${midi[0]}${midi.length > 1 ? ` +${midi.length - 1}` : ""}` : "🎛 No MIDI device"}</span>
        </div>
      </div>
      <div className="piano" role="group" aria-label="Keyboard">
        {keys.map((p) => {
          const black = isBlackKey(p);
          const whiteIndex = whites.indexOf(black ? p - 1 : p);
          const left = black ? (whiteIndex + 1) * whiteW - whiteW * 0.3 : whiteIndex * whiteW;
          const label = SEMITONE_TO_KEY[p - base];
          const drumName = selected === "drums" ? DRUM_KEY_NAMES[pc(p)] : undefined;
          return (
            <button
              key={p}
              className={`pkey ${black ? "black" : "white"} ${active.includes(p) ? "down" : ""} ${selected !== "drums" && inScale(p, key, scale) ? "inscale" : ""} ${pc(p) === key ? "tonic" : ""}`}
              style={{ left: `${left}%`, width: `${black ? whiteW * 0.6 : whiteW}%` }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); engine.noteOn(p, 100); }}
              onPointerUp={() => engine.noteOff(p)}
              onPointerCancel={() => engine.noteOff(p)}
              tabIndex={-1}
              aria-label={`Note ${p}`}
            >
              {drumName && <span className="drum-name">{drumName}</span>}
              {label && <span className="kbd-label">{label}</span>}
            </button>
          );
        })}
      </div>
    </footer>
  );
}
