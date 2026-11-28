import { useState } from "react";
import { useStore } from "../store/useStore";
import { loadBank, saveBank, type BankEntry } from "../store/persist";
import { noteNamesFor, scaleDef } from "../lib/theory";
import { GENRES } from "../lib/generators/genres";
import { inspireMe } from "../store/actions";
import { engine } from "../audio/engine";
import { Modal } from "./ui";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span>{t.text}</span>
          {t.action && (
            <button className="btn small" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>
          )}
          <button className="icon-btn" onClick={() => dismiss(t.id)} aria-label="Dismiss">✕</button>
        </div>
      ))}
    </div>
  );
}

export function IdeaBank() {
  const open = useStore((s) => s.bankOpen);
  const [entries, setEntries] = useState<BankEntry[]>(() => loadBank());
  if (!open) return null;
  const { set, toast, replaceProject } = useStore.getState();
  const close = () => set({ bankOpen: false });

  const persist = (list: BankEntry[]) => {
    if (saveBank(list)) setEntries(list);
    else toast("Couldn't save — browser storage is full", "error");
  };
  const save = () => {
    const project = useStore.getState().project;
    persist([{ id: crypto.randomUUID(), savedAt: Date.now(), project }, ...entries]);
    toast(`Saved “${project.name}”`, "success");
  };

  return (
    <Modal title="💡 Idea bank" onClose={close}>
      <p className="note-text">Save loops you like and come back to them. Ideas are stored in this browser.</p>
      <div className="save-row">
        <NameInput onSubmit={save} />
        <button className="btn primary" onClick={save}>Save</button>
      </div>
      <ul className="bank">
        {entries.length === 0 && <li className="empty">No saved ideas yet.</li>}
        {entries.map((e) => {
          const p = e.project;
          return (
            <li key={e.id}>
              <div className="bank-info">
                <strong>{p.name}</strong>
                <span>{GENRES[p.genre]?.emoji ?? "🎵"} {noteNamesFor(p.key, p.scale)[p.key]} {scaleDef(p.scale).name} · {p.bpm} BPM · {p.bars} bars</span>
                <time>{new Date(e.savedAt).toLocaleString()}</time>
              </div>
              <button className="btn small" onClick={() => { replaceProject(structuredClone(p)); close(); toast(`Loaded “${p.name}” (undo to go back)`); }}>Load</button>
              <button className="icon-btn" onClick={() => persist(entries.filter((x) => x.id !== e.id))} aria-label={`Delete ${p.name}`} title="Delete">🗑</button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function NameInput({ onSubmit }: { onSubmit: () => void }) {
  const name = useStore((s) => s.project.name);
  return (
    <input
      type="text"
      className="name-input"
      aria-label="Idea name"
      value={name}
      onChange={(e) => useStore.getState().update((p) => ({ ...p, name: e.target.value }))}
      onKeyDown={(e) => e.key === "Enter" && onSubmit()}
    />
  );
}

/** First visit: pick a genre and hear a loop immediately. */
export function Welcome() {
  const open = useStore((s) => s.welcomeOpen);
  if (!open) return null;
  const close = () => {
    localStorage.setItem("loopsmith:welcomed", "1");
    useStore.getState().set({ welcomeOpen: false });
  };
  const start = (genre: string) => {
    close();
    inspireMe(genre);
    engine.play();
  };
  return (
    <Modal title="👋 Welcome to Loopsmith" onClose={close}>
      <p className="welcome-lead">Make beats, basslines and melodies in seconds. No music theory needed.</p>
      <ol className="steps3">
        <li><strong>Pick a vibe</strong> below to hear a full loop</li>
        <li><strong>Click a track</strong> (Drums, Bass, Melody, Chords) and hit 🎲 Generate until you love it</li>
        <li><strong>Lock 🔒</strong> what you like, then drag it into your music software</li>
      </ol>
      <p className="picker-label">What are you making?</p>
      <div className="genre-cards">
        {Object.entries(GENRES).map(([id, g]) => (
          <button key={id} className="genre-card" onClick={() => start(id)}>
            <span className="genre-emoji">{g.emoji}</span>
            <span>{g.name}</span>
          </button>
        ))}
      </div>
      <button className="link-btn center" onClick={close}>I'll look around first</button>
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Space", "Play / stop"],
  ["Enter", "Generate the selected track"],
  ["V", "Variation of the selected track"],
  ["B", "Show 4 options to compare"],
  ["Esc", "Cancel the options picker"],
  ["I", "Inspire me (whole new loop)"],
  ["1 – 4", "Select drums / bass / melody / chords"],
  ["M", "Mute the selected track"],
  ["R", "Toggle recording"],
  ["A W S E D F T G Y H U J K", "Play notes like a piano"],
  ["Z / X", "Keyboard octave down / up"],
  ["⌘Z / ⇧⌘Z", "Undo / redo"],
];

export function HelpModal() {
  const open = useStore((s) => s.helpOpen);
  if (!open) return null;
  return (
    <Modal title="How Loopsmith works" onClose={() => useStore.getState().set({ helpOpen: false })}>
      <ol className="howto">
        <li><strong>Pick a genre and hit ✨ Inspire me</strong> for a full loop: chords, drums, bass and melody that fit together.</li>
        <li><strong>🎨 Mood</strong> sets how it feels (dark, happy, dreamy…). The key just moves everything higher or lower.</li>
        <li><strong>Lock 🔒 what you like</strong>, then Inspire again. Locked tracks stay put.</li>
        <li><strong>Select a track</strong> to edit it, tweak its style on the right, or press <kbd>Enter</kbd> for a new take. Every Generate tries dozens of takes and keeps the best-scoring one. Sliders re-shape the same idea.</li>
        <li><strong>Can't decide?</strong> 🔀 Show 4 options lets you audition takes in the loop, and ♥ More like this breeds variations of the one you like.</li>
        <li><strong>Chords drive everything.</strong> Click a chord name to swap it, then update bass &amp; melody to match.</li>
        <li><strong>On the grid,</strong> shaded rows are the notes of the chord playing at that moment: notes there always sound good. ⌂ marks the home note.</li>
        <li><strong>Simple / Pro</strong> (top right): Pro shows note names, chord theory and every tool.</li>
        <li><strong>Play along</strong> with your computer keyboard or a MIDI controller. Hit ● Rec while playing to record, or click <strong>🎤 Hum it</strong> to sing a melody.</li>
        <li><strong>Make it a song:</strong> click ✨ Arrange a song in the bar under the top bar, then switch between 🔁 Loop and 🎬 Song.</li>
        <li><strong>Take it to your DAW:</strong> drag a track's ⠿ MIDI handle out, or use Export.</li>
      </ol>
      <table className="shortcuts">
        <tbody>
          {SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}
        </tbody>
      </table>
    </Modal>
  );
}
