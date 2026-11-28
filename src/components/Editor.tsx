import { useRef } from "react";
import { useStore } from "../store/useStore";
import { importMidiFile, refitToChords } from "../store/actions";
import { DrumGrid } from "./DrumGrid";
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
  const fileRef = useRef<HTMLInputElement>(null);
  const { set } = useStore.getState();

  return (
    <section className={`editor ${kind}`}>
      <div className="editor-head">
        <h2>{TRACK_META[kind].icon} {TRACK_META[kind].name}</h2>
        {kind !== "drums" && (
          <>
            <div className="field inline"><span>Draw</span>
              <Seg value={drawLen} options={LENGTHS} label="Note length for drawing"
                onChange={(v) => set({ drawLen: { ...useStore.getState().drawLen, [kind]: v } })} />
            </div>
            <label className="check" title="Only show notes in the key, so every note you draw fits">
              <input type="checkbox" checked={fold} onChange={(e) => set({ foldScale: e.target.checked })} /> Scale lock
            </label>
          </>
        )}
        <div className="spacer" />
        {chordsDirty && kind !== "drums" && (
          <button className="btn refit" onClick={refitToChords} title="Regenerate bass & melody (same ideas) so they follow the new chords">
            ↻ Re-fit bass &amp; melody to chords
          </button>
        )}
        <button className="btn small" onClick={() => fileRef.current?.click()} title="Load a .mid file into this track">Import MIDI</button>
        <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importMidiFile(f, kind);
          e.target.value = "";
        }} />
      </div>
      {kind === "drums" ? <DrumGrid /> : <PianoRoll key={kind} kind={kind} />}
    </section>
  );
}
