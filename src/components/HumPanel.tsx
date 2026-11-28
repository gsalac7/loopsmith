import { useEffect, useRef, useState } from "react";
import type { Note, NoteTrackKind } from "../lib/types";
import { totalSteps } from "../lib/types";
import { framesToNotes, type PitchFrame } from "../lib/pitch";
import { noteName, noteNamesFor } from "../lib/theory";
import { useStore } from "../store/useStore";
import { setNotes } from "../store/actions";
import { startHum, type HumLive, type HumSession } from "../audio/hum";
import { MiniPreview } from "./MiniPreview";
import { Modal } from "./ui";

type State =
  | { step: "intro" }
  | { step: "live"; live: HumLive | null }
  | { step: "review"; notes: Note[]; frames: PitchFrame[] }
  | { step: "error"; message: string };

/** Hum or sing a line; it becomes notes on the grid, in time and in key. */
export function HumPanel({ kind, onClose }: { kind: NoteTrackKind; onClose: () => void }) {
  const [state, setState] = useState<State>({ step: "intro" });
  const [fit, setFit] = useState(true);
  const session = useRef<HumSession | null>(null);
  const project = useStore((s) => s.project);
  const names = noteNamesFor(project.key, project.scale);
  const register = kind === "bass" ? project.tracks.bass.settings.octave : kind === "melody" ? project.tracks.melody.settings.octave : 64;

  useEffect(() => () => session.current?.cancel(), []);

  const toNotes = (frames: PitchFrame[], fitToScale: boolean) =>
    framesToNotes(frames, { bpm: project.bpm, totalSteps: totalSteps(project), key: project.key, scale: project.scale, register, fitToScale });

  const start = async () => {
    setState({ step: "live", live: null });
    session.current = await startHum(kind, {
      onLive: (live) => setState({ step: "live", live }),
      onDone: (frames) => setState({ step: "review", frames, notes: toNotes(frames, fit) }),
      onError: (message) => setState({ step: "error", message }),
    });
  };

  const keep = (notes: Note[]) => {
    useStore.getState().commit((p) => setNotes(p, kind, notes));
    useStore.getState().set({ caption: { kind, text: `🎤 Turned your humming into ${notes.length} notes, lined up to the beat${fit ? " and snapped into the key" : ""}. Hit play to hear it on the ${kind === "bass" ? "bass" : "melody"} sound.` } });
    onClose();
  };

  const cancel = () => {
    session.current?.cancel();
    onClose();
  };

  return (
    <Modal title="🎤 Hum a melody" onClose={cancel}>
      {state.step === "intro" && (
        <>
          <p className="welcome-lead">Hum, sing or whistle a line. Loopsmith turns it into notes, in time and in key.</p>
          <ol className="steps3">
            <li>The loop plays <strong>once</strong> so you can feel the beat</li>
            <li>When it says <strong>Hum now</strong>, hum along for one loop</li>
            <li>Keep the result, or try again</li>
          </ol>
          <p className="note-text">Tip: use headphones so the beat doesn't leak into your mic. Simple "da-da-da" sounds work best.</p>
          <label className="check"><input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} /> Snap notes into the key ({names[project.key]} {project.scale})</label>
          <button className="btn primary big" onClick={start}>🎙 Start</button>
        </>
      )}

      {state.step === "live" && (
        <div className={`hum-live ${state.live?.phase ?? "countin"}`}>
          <p className="hum-status">
            {!state.live ? "Getting the mic ready…" : state.live.phase === "countin" ? `Get ready… ${Math.max(1, Math.ceil((1 - state.live.progress) * 4))}` : "🔴 Hum now!"}
          </p>
          <div className="hum-pitch" aria-live="polite">
            {state.live?.midi != null ? noteName(Math.round(state.live.midi), names) : "—"}
          </div>
          <div className="hum-meter" aria-hidden>
            <div style={{ width: `${(state.live?.progress ?? 0) * 100}%` }} />
          </div>
          <button className="btn" onClick={cancel}>Cancel</button>
        </div>
      )}

      {state.step === "review" && (
        <>
          {state.notes.length === 0 ? (
            <p className="welcome-lead">I didn't catch any notes. Try humming a bit louder, closer to the mic, with clear "da" sounds.</p>
          ) : (
            <>
              <p className="welcome-lead">Heard <strong>{state.notes.length} notes</strong>: {state.notes.slice(0, 8).map((n) => noteName(n.pitch, names)).join(" · ")}{state.notes.length > 8 ? " …" : ""}</p>
              <MiniPreview total={totalSteps(project)} notes={state.notes} className="hum-preview" />
              <label className="check"><input type="checkbox" checked={fit} onChange={(e) => {
                setFit(e.target.checked);
                setState({ ...state, notes: toNotes(state.frames, e.target.checked) });
              }} /> Snap notes into the key</label>
            </>
          )}
          <div className="picker-actions">
            {state.notes.length > 0 && <button className="btn primary" onClick={() => keep(state.notes)}>Keep it</button>}
            <button className="btn" onClick={start}>Try again</button>
            <button className="btn" onClick={cancel}>Cancel</button>
          </div>
        </>
      )}

      {state.step === "error" && (
        <>
          <p className="welcome-lead">{state.message}</p>
          <div className="picker-actions">
            <button className="btn primary" onClick={start}>Try again</button>
            <button className="btn" onClick={cancel}>Close</button>
          </div>
        </>
      )}
    </Modal>
  );
}
