import { useRef, useState } from "react";
import { useStore } from "../store/useStore";
import { engine } from "../audio/engine";
import { exportMidi, exportSongMidi, exportSongWav, exportWav, inspireMe, setBars, setMeter, setMood } from "../store/actions";
import { METERS } from "../lib/meter";
import { GENRES } from "../lib/generators/genres";
import { noteNamesFor, SCALES, scaleDef } from "../lib/theory";
import { Menu, Seg, Select } from "./ui";

export function TopBar() {
  const project = useStore((s) => s.project);
  const playing = useStore((s) => s.playing);
  const pro = useStore((s) => s.pro);
  const hasSong = useStore((s) => (s.project.song?.sections.length ?? 0) > 0);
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
        <label className="field compact" title="Swing makes the rhythm bounce. 50% is straight, ~60% feels like lo-fi / hip-hop, 66% is a full shuffle">
          <span>Swing</span>
          <input type="range" min={50} max={75} step={1} value={project.swing} onChange={(e) => update((p) => ({ ...p, swing: Number(e.target.value) }))} />
          {pro && <span className="mono val">{project.swing}%</span>}
        </label>
      </div>

      <div className="group">
        <MoodPicker />
        <Select className="meter-select" title="Time signature: how beats are grouped in each bar. 4/4 is standard; 3/4 waltz; 6/8 swaying; 5/4 and 7/8 odd meters." value={project.meter}
          onChange={setMeter} options={Object.values(METERS).map((m) => ({ value: m.id, label: pro ? m.id : `${m.id} ${m.name.toLowerCase()}` }))} />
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
              {hasSong && <>
                <hr />
                <button onClick={() => { exportSongMidi(); close(); }}>🎬 Full song — MIDI</button>
                <button onClick={() => { exportSongWav(); close(); }}>🎬 Full song — WAV</button>
              </>}
              <p className="menu-hint">Tip: drag a track's ⠿ handle straight into your DAW.</p>
            </>
          )}
        </Menu>
        <ModeToggle />
        <button className="icon-btn" onClick={() => set({ helpOpen: true })} title="How it works & shortcuts (?)" aria-label="Help">?</button>
      </div>
    </header>
  );
}

function Bpm() {
  const bpm = useStore((s) => s.project.bpm);
  const pro = useStore((s) => s.pro);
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
      {pro && <button className="btn small" onClick={tap} title="Tap tempo: click in time with the beat">Tap</button>}
    </div>
  );
}

/** Key + scale as one plain-language "mood" choice. */
function MoodPicker() {
  const key = useStore((s) => s.project.key);
  const scale = useStore((s) => s.project.scale);
  const genre = useStore((s) => s.project.genre);
  const pro = useStore((s) => s.pro);
  const names = noteNamesFor(key, scale);
  const def = scaleDef(scale);
  const recommended = GENRES[genre]?.scales ?? [];
  const ordered = [...recommended, ...Object.keys(SCALES).filter((s) => !recommended.includes(s))];
  return (
    <Menu className="mood-menu" label={<><span className="mood-vibe">🎨 {def.vibe}</span><span className="mood-key">{names[key]} {def.name.toLowerCase()}</span></>}>
      {(close) => (
        <div className="mood-pop">
          <p className="menu-title">Mood</p>
          {ordered.map((id, i) => {
            const s = SCALES[id];
            return (
              <div key={id}>
                {i === 0 && recommended.length > 0 && <p className="menu-sub">Best for {GENRES[genre]?.name}</p>}
                {i === recommended.length && recommended.length > 0 && <p className="menu-sub">More moods</p>}
                <button className={`mood-option ${id === scale ? "on" : ""}`} onClick={() => { setMood(key, id); close(); }}>
                  <strong>{s.vibe}</strong>
                  <span>{s.desc}</span>
                  {pro && <em>{s.name}</em>}
                </button>
              </div>
            );
          })}
          <p className="menu-title">Key</p>
          <div className="key-grid">
            {names.map((n, k) => (
              <button key={k} className={`chip small ${k === key ? "on" : ""}`} onClick={() => setMood(k, scale)}>{n}</button>
            ))}
          </div>
          <p className="menu-hint">The key just moves everything higher or lower. Any key works; match it to a sample or a vocalist's range.</p>
        </div>
      )}
    </Menu>
  );
}

function ModeToggle() {
  const pro = useStore((s) => s.pro);
  return (
    <label className="pro-switch" title={pro ? "Pro mode: note names, chord theory, every tool. Switch off for the simple view." : "Switch on Pro mode for note names, chord theory and every tool"}>
      <input type="checkbox" role="switch" checked={pro} onChange={(e) => useStore.getState().set({ pro: e.target.checked })} />
      <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
      Pro
    </label>
  );
}
