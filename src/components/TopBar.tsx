import { useRef, useState } from "react";
import { useStore } from "../store/useStore";
import { engine } from "../audio/engine";
import { exportMidi, exportWav, inspireMe, setBars, setKey, setScale } from "../store/actions";
import { GENRES } from "../lib/generators/genres";
import { KEYS, SCALES } from "../lib/theory";
import { Menu, Seg, Select } from "./ui";

export function TopBar() {
  const project = useStore((s) => s.project);
  const playing = useStore((s) => s.playing);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { undo, redo, update, set } = useStore.getState();
  const [genre, setGenre] = useState(project.genre || "trap");

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo" aria-hidden>◆</span>
        <span className="brand-name">Loopsmith</span>
      </div>

      <div className="group transport">
        <button className={`play ${playing ? "on" : ""}`} onClick={() => engine.toggle()} title="Play / stop (Space)" aria-label={playing ? "Stop" : "Play"}>
          {playing ? "■" : "▶"}
        </button>
        <Bpm />
        <label className="field compact" title="Swing: 50% is straight, ~66% is a triplet shuffle">
          <span>Swing</span>
          <input type="range" min={50} max={75} step={1} value={project.swing} onChange={(e) => update((p) => ({ ...p, swing: Number(e.target.value) }))} />
          <span className="mono val">{project.swing}%</span>
        </label>
      </div>

      <div className="group">
        <Select title="Key" value={project.key} options={KEYS} onChange={setKey} />
        <Select title="Scale" value={project.scale} options={Object.entries(SCALES).map(([value, s]) => ({ value, label: s.name }))} onChange={setScale} />
        <Seg label="Loop length in bars" value={project.bars} onChange={setBars}
          options={[1, 2, 4, 8].map((b) => ({ value: b, label: `${b}`, title: `Loop length: ${b} bar${b > 1 ? "s" : ""}` }))} />
        <span className="unit">bars</span>
      </div>

      <div className="group inspire">
        <Select title="Genre" value={genre} onChange={setGenre}
          options={Object.entries(GENRES).map(([value, g]) => ({ value, label: `${g.emoji} ${g.name}` }))} />
        <button className="btn primary" onClick={() => inspireMe(genre)} title="Generate a whole new loop in this genre (I). Locked tracks are kept.">
          ✨ Inspire me
        </button>
      </div>

      <div className="group right">
        <button className="icon-btn" disabled={!canUndo} onClick={undo} title="Undo (⌘Z)" aria-label="Undo">↶</button>
        <button className="icon-btn" disabled={!canRedo} onClick={redo} title="Redo (⇧⌘Z)" aria-label="Redo">↷</button>
        <button className="btn" onClick={() => set({ bankOpen: true })} title="Save and recall ideas">💡 Ideas</button>
        <Menu label="⇩ Export">
          {(close) => (
            <>
              <button onClick={() => { exportMidi(["drums", "bass", "melody", "chords"]); close(); }}>MIDI — all tracks</button>
              <button onClick={() => { exportMidi(["drums"]); close(); }}>MIDI — drums</button>
              <button onClick={() => { exportMidi(["bass"]); close(); }}>MIDI — bass</button>
              <button onClick={() => { exportMidi(["melody"]); close(); }}>MIDI — melody</button>
              <button onClick={() => { exportMidi(["chords"]); close(); }}>MIDI — chords</button>
              <hr />
              <button onClick={() => { exportWav(); close(); }}>WAV audio (2 loops)</button>
              <p className="menu-hint">Tip: drag a track's ⠿ handle straight into your DAW.</p>
            </>
          )}
        </Menu>
        <button className="icon-btn" onClick={() => set({ helpOpen: true })} title="Shortcuts & tips (?)" aria-label="Help">?</button>
      </div>
    </header>
  );
}

function Bpm() {
  const bpm = useStore((s) => s.project.bpm);
  const update = useStore.getState().update;
  const taps = useRef<number[]>([]);
  // While typing, the field shows the draft; otherwise it shows the live tempo.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (v: number) => {
    if (Number.isFinite(v) && v > 0) update((p) => ({ ...p, bpm: Math.max(40, Math.min(220, Math.round(v))) }));
  };
  const tap = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 2500), now].slice(-6);
    if (taps.current.length >= 3) {
      const gaps = taps.current.slice(1).map((t, i) => t - taps.current[i]);
      commit(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
    }
  };
  return (
    <div className="bpm">
      <input
        className="mono"
        aria-label="Tempo (BPM)"
        value={draft ?? String(bpm)}
        onFocus={() => setDraft(String(bpm))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== null) commit(Number(draft)); setDraft(null); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "ArrowUp") { e.preventDefault(); commit(bpm + (e.shiftKey ? 10 : 1)); }
          if (e.key === "ArrowDown") { e.preventDefault(); commit(bpm - (e.shiftKey ? 10 : 1)); }
        }}
        onWheel={(e) => { e.currentTarget.blur(); commit(bpm + (e.deltaY < 0 ? 1 : -1)); }}
      />
      <span className="unit">BPM</span>
      <button className="btn small" onClick={tap} title="Tap tempo">Tap</button>
    </div>
  );
}
