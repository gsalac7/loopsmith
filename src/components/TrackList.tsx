import type { TrackKind } from "../lib/types";
import { TRACK_KINDS } from "../lib/types";
import { stepsPerBar } from "../lib/meter";
import { useStore } from "../store/useStore";
import { choosePreset, patchTrack } from "../store/actions";
import { DRUM_KITS, PRESET_CATEGORIES, SYNTH_PRESETS } from "../audio/patches";
import { midiFileName, projectToMidi, setDragMidi } from "../lib/midi";
import { TRACK_META } from "../lib/trackMeta";
import { MiniPreview } from "./MiniPreview";


/** Sound choices grouped like a synth's preset browser; each track lists its natural category first. */
export function SoundOptions({ kind }: { kind: TrackKind }) {
  if (kind === "drums") {
    const synth = Object.entries(DRUM_KITS).filter(([, k]) => k.synth);
    const samples = Object.entries(DRUM_KITS).filter(([, k]) => !k.synth);
    return (
      <>
        <optgroup label="Synthesized kits">{synth.map(([id, k]) => <option key={id} value={id}>{k.name.replace(" (synth)", "")}</option>)}</optgroup>
        <optgroup label="Sample kits">{samples.map(([id, k]) => <option key={id} value={id}>{k.name.replace(" (samples)", "")}</option>)}</optgroup>
      </>
    );
  }
  const first = kind === "bass" ? ["Bass"] : kind === "chords" ? ["Pad", "Keys"] : ["Lead", "Pluck", "Bell"];
  const order = [...first, ...PRESET_CATEGORIES.filter((c) => !first.includes(c))];
  return (
    <>
      {order.map((cat) => (
        <optgroup key={cat} label={cat}>
          {Object.values(SYNTH_PRESETS).filter((x) => x.category === cat).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </optgroup>
      ))}
    </>
  );
}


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
  const edited = "patch" in track ? !!track.patch : "drumPatch" in track ? !!track.drumPatch : false;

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
        <select value={track.preset} aria-label={`${meta.name} sound`} title={edited ? "Edited sound. Pick a preset to start over, or open the Sound tab." : "Sound"} onChange={(e) => choosePreset(kind, e.target.value)}>
          <SoundOptions kind={kind} />
        </select>
        {edited && <span className="edited-dot" title="This sound has been edited">✎</span>}
      </div>
      {selected && kind !== "drums" && (
        <div className="track-controls sends" onClick={(e) => e.stopPropagation()}>
          <label title="Sidechain pump: the track ducks every time the kick hits, then swells back. The classic house/EDM 'breathing' sound.">
            Pump{(track.pump ?? 0) > 0 ? ` ${Math.round((track.pump ?? 0) * 100)}%` : ""}
            <input type="range" min={0} max={0.95} step={0.01} value={track.pump ?? 0} onChange={(e) => patchTrack(kind, { pump: Number(e.target.value) })} />
          </label>
        </div>
      )}
      {selected && pro && <div className="track-controls sends" onClick={(e) => e.stopPropagation()}>
        <label title="Reverb: makes it sound like it's in a room or hall">Reverb<input type="range" min={0} max={1} step={0.01} value={track.reverb} onChange={(e) => patchTrack(kind, { reverb: Number(e.target.value) })} /></label>
        <label title="Echo: repeats notes in time with the beat">Echo<input type="range" min={0} max={1} step={0.01} value={track.delay} onChange={(e) => patchTrack(kind, { delay: Number(e.target.value) })} /></label>
      </div>}
    </div>
  );
}
