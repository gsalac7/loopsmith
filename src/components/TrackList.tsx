import type { TrackKind } from "../lib/types";
import { TRACK_KINDS } from "../lib/types";
import { stepsPerBar } from "../lib/meter";
import { useStore } from "../store/useStore";
import { patchTrack } from "../store/actions";
import { BASS_PRESETS, DRUM_KITS, POLY_PRESETS } from "../audio/presets";
import { midiFileName, projectToMidi, setDragMidi } from "../lib/midi";
import { TRACK_META } from "../lib/trackMeta";
import { MiniPreview } from "./MiniPreview";


const presetsFor = (k: TrackKind) => (k === "drums" ? DRUM_KITS : k === "bass" ? BASS_PRESETS : POLY_PRESETS);

export function TrackList() {
  return (
    <aside className="tracklist" aria-label="Tracks">
      {TRACK_KINDS.map((k) => <TrackRow key={k} kind={k} />)}
    </aside>
  );
}

function TrackRow({ kind }: { kind: TrackKind }) {
  const track = useStore((s) => s.project.tracks[kind]);
  const bars = useStore((s) => s.project.bars);
  const meter = useStore((s) => s.project.meter);
  const selected = useStore((s) => s.selected === kind);
  const pro = useStore((s) => s.pro);
  const select = () => useStore.getState().set({ selected: kind });
  const meta = TRACK_META[kind];
  const presets = presetsFor(kind);

  return (
    <div className={`track ${kind} ${selected ? "selected" : ""}`} onClick={select}>
      <div className="track-head">
        <button className="track-name" onClick={select} title={`Edit ${meta.name} (${meta.key})`}>
          <span className="dot" aria-hidden /> {meta.name}
        </button>
        <span
          className="drag-handle"
          draggable
          title="Drag this into your music software (or the desktop) to get the notes as a MIDI file"
          onDragStart={(e) => {
            const p = useStore.getState().project;
            setDragMidi(e.nativeEvent, projectToMidi(p, [kind]), midiFileName(p, kind));
          }}
          onClick={(e) => e.stopPropagation()}
        >⠿ MIDI</span>
      </div>
      <MiniPreview total={bars * stepsPerBar(meter)} hits={"hits" in track ? track.hits : undefined} notes={"notes" in track ? track.notes : undefined} />
      <div className="track-controls" onClick={(e) => e.stopPropagation()}>
        <button className={`tbtn ${track.mute ? "on mute" : ""}`} onClick={() => patchTrack(kind, { mute: !track.mute })} title="Mute: silence this track (M)" aria-pressed={track.mute}>M</button>
        <button className={`tbtn ${track.solo ? "on solo" : ""}`} onClick={() => patchTrack(kind, { solo: !track.solo })} title="Solo: hear only this track" aria-pressed={track.solo}>S</button>
        <button className={`tbtn ${track.locked ? "on lock" : ""}`} onClick={() => patchTrack(kind, { locked: !track.locked })} title={track.locked ? "Locked: Inspire me keeps this track. Click to unlock." : "Lock this track so Inspire me keeps it"} aria-pressed={track.locked}>
          {track.locked ? "🔒" : "🔓"}
        </button>
        <input className="vol" type="range" min={0} max={1} step={0.01} value={track.volume} aria-label={`${meta.name} volume`}
          onChange={(e) => patchTrack(kind, { volume: Number(e.target.value) })} />
      </div>
      <div className="track-controls" onClick={(e) => e.stopPropagation()}>
        <select value={track.preset} aria-label={`${meta.name} sound`} onChange={(e) => patchTrack(kind, { preset: e.target.value })}>
          {Object.entries(presets).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {selected && pro && <div className="track-controls sends" onClick={(e) => e.stopPropagation()}>
        <label title="Reverb: makes it sound like it's in a room or hall">Reverb<input type="range" min={0} max={1} step={0.01} value={track.reverb} onChange={(e) => patchTrack(kind, { reverb: Number(e.target.value) })} /></label>
        <label title="Echo: repeats notes in time with the beat">Echo<input type="range" min={0} max={1} step={0.01} value={track.delay} onChange={(e) => patchTrack(kind, { delay: Number(e.target.value) })} /></label>
      </div>}
    </div>
  );
}
