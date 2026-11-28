import { useState } from "react";
import { useStore } from "../store/useStore";
import { loadBank, saveBank, type BankEntry } from "../store/persist";
import { noteNamesFor, scaleDef } from "../lib/theory";
import { GENRES } from "../lib/generators/genres";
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
        <li><strong>Lock 🔒 what you like</strong>, then Inspire again. Locked tracks stay put.</li>
        <li><strong>Select a track</strong> to edit it, tweak its style on the right, or press <kbd>Enter</kbd> for a new take. Every Generate tries dozens of takes and keeps the best-scoring one. Sliders re-shape the same idea.</li>
        <li><strong>Can't decide?</strong> 🔀 Show 4 options lets you audition takes in the loop, and ♥ More like this breeds variations of the one you like.</li>
        <li><strong>Chords drive everything.</strong> Click a chord name to swap it, then re-fit bass &amp; melody.</li>
        <li><strong>Play along</strong> with your computer keyboard or a MIDI controller. Hit ● Rec while playing to record.</li>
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
