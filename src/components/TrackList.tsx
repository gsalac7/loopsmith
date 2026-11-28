import { memo } from "react";
import type { DrumHit, Note, TrackKind } from "../lib/types";
import { TRACK_KINDS, STEPS_PER_BAR } from "../lib/types";
import { useStore } from "../store/useStore";
import { patchTrack } from "../store/actions";
import { BASS_PRESETS, DRUM_KITS, POLY_PRESETS } from "../audio/presets";
import { midiFileName, projectToMidi, setDragMidi } from "../lib/midi";
import { DRUM_LANES } from "../lib/generators/drums";
import { TRACK_META } from "../lib/trackMeta";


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
  const selected = useStore((s) => s.selected === kind);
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
          title="Drag this clip into your DAW or desktop as a MIDI file"
          onDragStart={(e) => {
            const p = useStore.getState().project;
            setDragMidi(e.nativeEvent, projectToMidi(p, [kind]), midiFileName(p, kind));
          }}
          onClick={(e) => e.stopPropagation()}
        >⠿ MIDI</span>
      </div>
      <MiniPreview total={bars * STEPS_PER_BAR} hits={"hits" in track ? track.hits : undefined} notes={"notes" in track ? track.notes : undefined} />
      <div className="track-controls" onClick={(e) => e.stopPropagation()}>
        <button className={`tbtn ${track.mute ? "on mute" : ""}`} onClick={() => patchTrack(kind, { mute: !track.mute })} title="Mute (M)" aria-pressed={track.mute}>M</button>
        <button className={`tbtn ${track.solo ? "on solo" : ""}`} onClick={() => patchTrack(kind, { solo: !track.solo })} title="Solo" aria-pressed={track.solo}>S</button>
        <button className={`tbtn ${track.locked ? "on lock" : ""}`} onClick={() => patchTrack(kind, { locked: !track.locked })} title="Lock: Inspire me won't change this track" aria-pressed={track.locked}>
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
      {selected && <div className="track-controls sends" onClick={(e) => e.stopPropagation()}>
        <label title="Reverb send">Space<input type="range" min={0} max={1} step={0.01} value={track.reverb} onChange={(e) => patchTrack(kind, { reverb: Number(e.target.value) })} /></label>
        <label title="Echo (dotted-8th delay) send">Echo<input type="range" min={0} max={1} step={0.01} value={track.delay} onChange={(e) => patchTrack(kind, { delay: Number(e.target.value) })} /></label>
      </div>}
    </div>
  );
}

/** Small piano-roll thumbnail of the track's content. */
const MiniPreview = memo(function MiniPreview({ total, hits, notes }: { total: number; hits?: DrumHit[]; notes?: Note[] }) {
  const W = 200, H = 34;
  if (hits) {
    const lanes = DRUM_LANES.length;
    return (
      <svg className="mini" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        {hits.map((h, i) => (
          <rect key={i} x={(h.step / total) * W} y={(h.lane / lanes) * H} width={Math.max(1.5, W / total - 1)} height={H / lanes - 0.5} opacity={0.35 + (h.vel / 127) * 0.65} />
        ))}
      </svg>
    );
  }
  if (!notes || notes.length === 0) return <svg className="mini" viewBox={`0 0 ${W} ${H}`} aria-hidden />;
  const pitches = notes.map((n) => n.pitch);
  const lo = Math.min(...pitches) - 1, hi = Math.max(...pitches) + 1;
  const rowH = H / Math.max(1, hi - lo);
  return (
    <svg className="mini" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {notes.map((n, i) => (
        <rect key={i} x={(n.start / total) * W} y={((hi - n.pitch) / (hi - lo)) * H - rowH / 2} width={Math.max(1.5, (n.dur / total) * W - 0.5)} height={Math.max(1.5, rowH)} rx={1} />
      ))}
    </svg>
  );
});
