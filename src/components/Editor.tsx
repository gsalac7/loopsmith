import { useRef, useState } from "react";
import { useStore } from "../store/useStore";
import { importMidiFile, refitToChords } from "../store/actions";
import { DrumGrid } from "./DrumGrid";
import { SoundEditor } from "./SoundEditor";
import { HumPanel } from "./HumPanel";
import { PianoRoll } from "./PianoRoll";
import { Seg } from "./ui";
import { TRACK_META } from "../lib/trackMeta";

const LENGTHS = [
  { value: 1, label: "1/16" }, { value: 2, label: "1/8" }, { value: 4, label: "1/4" },
  { value: 8, label: "1/2" }, { value: 16, label: "1 bar" },
];

export function Editor() {
  const kind = useStore((s) => s.selected);
  const fold = useStore((s) => s.foldScale);
  const drawLen = useStore((s) => (kind === "drums" ? 0 : s.drawLen[kind]));
  const chordsDirty = useStore((s) => s.chordsDirty);
  const pro = useStore((s) => s.pro);
  const caption = useStore((s) => s.caption);
  const tab = useStore((s) => s.editorTab);
  const [humming, setHumming] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { set } = useStore.getState();

  return (
    <section className={`editor ${kind}`}>
      <div className="editor-head">
        <h2>{TRACK_META[kind].icon} {TRACK_META[kind].name}</h2>
        <div className="tabs" role="tablist" aria-label="Editor view">
          <button role="tab" aria-selected={tab === "notes"} className={tab === "notes" ? "on" : ""} onClick={() => set({ editorTab: "notes" })}>✏️ {kind === "drums" ? "Pattern" : "Notes"}</button>
          <button role="tab" aria-selected={tab === "sound"} className={tab === "sound" ? "on" : ""} onClick={() => set({ editorTab: "sound" })} title="Design this track's sound: synth knobs, presets, random sounds">🎛 Sound</button>
        </div>
        {tab === "notes" && kind !== "drums" && (
          <>
            {pro && <div className="field inline"><span>Draw</span>
              <Seg value={drawLen} options={LENGTHS} label="Note length for drawing"
                onChange={(v) => set({ drawLen: { ...useStore.getState().drawLen, [kind]: v } })} />
            </div>}
            <label className="check" title="Hide notes that would clash, so anything you draw sounds right">
              <input type="checkbox" checked={fold} onChange={(e) => set({ foldScale: e.target.checked })} /> Only show notes that fit
            </label>
          </>
        )}
        <div className="spacer" />
        {tab === "notes" && chordsDirty && kind !== "drums" && (
          <button className="btn refit" onClick={refitToChords} title="Rebuild bass & melody (same ideas) so they follow your new chords">
            ↻ Update bass &amp; melody to match
          </button>
        )}
        {tab === "notes" && (kind === "melody" || kind === "bass") && (
          <button className="btn small hum-btn" onClick={() => setHumming(true)} title="Hum or sing a line into your mic and it becomes notes">🎤 Hum it</button>
        )}
        {tab === "notes" && <button className="btn small" onClick={() => fileRef.current?.click()} title="Load a .mid file into this track">Import MIDI</button>}
        <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importMidiFile(f, kind);
          e.target.value = "";
        }} />
      </div>
      {caption && (caption.kind === kind || caption.kind === "all") && (
        <div className="caption" role="status">
          <span>{caption.text}</span>
          <button className="icon-btn" onClick={() => set({ caption: null })} aria-label="Dismiss">✕</button>
        </div>
      )}
      {humming && (kind === "melody" || kind === "bass") && <HumPanel kind={kind} onClose={() => setHumming(false)} />}
      {tab === "sound" ? <SoundEditor /> : kind === "drums" ? <DrumGrid /> : <PianoRoll key={kind} kind={kind} />}
    </section>
  );
}
