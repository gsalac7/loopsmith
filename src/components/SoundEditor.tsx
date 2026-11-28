import type { ReactNode } from "react";
import type { TrackKind } from "../lib/types";
import { useStore } from "../store/useStore";
import { choosePreset, editDrumPatch, editPatch, randomSound } from "../store/actions";
import { DRUM_KITS, kitPatch, presetPatch, SYNTH_PRESETS, type LfoTarget, type SynthPatch, type Wave } from "../audio/patches";
import { DRUM_LANES } from "../lib/generators/drums";
import { engine } from "../audio/engine";
import { EnvelopeView, Knob } from "./Knob";
import { Seg } from "./ui";
import { SoundOptions } from "./TrackList";

type NoteKind = Exclude<TrackKind, "drums">;

const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`) + " Hz";
const sec = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const db = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;

const WAVES: { value: Wave; label: string; title: string }[] = [
  { value: "sine", label: "∿", title: "Sine: pure, round (subs, whistles)" },
  { value: "triangle", label: "△", title: "Triangle: soft, mellow" },
  { value: "sawtooth", label: "⩘", title: "Saw: bright, buzzy (leads, pads, basses)" },
  { value: "square", label: "⊓", title: "Square: hollow, retro (chiptune, plucks)" },
];

export function SoundEditor() {
  const kind = useStore((s) => s.selected);
  return kind === "drums" ? <DrumKitEditor /> : <SynthEditor kind={kind} />;
}

function Panel({ title, children, wide, note }: { title: string; children: ReactNode; wide?: boolean; note?: string }) {
  return (
    <section className={`synth-panel ${wide ? "wide" : ""}`}>
      <h3>{title}</h3>
      {note && <p className="note-text">{note}</p>}
      <div className="knob-row">{children}</div>
    </section>
  );
}

function PreviewButton({ kind }: { kind: TrackKind }) {
  const play = () => {
    if (kind === "drums") [0, 3, 1, 3, 0, 4].forEach((lane, i) => setTimeout(() => engine.audition("drums", lane, 110), i * 160));
    else {
      const root = kind === "bass" ? 36 : 60;
      const seq = kind === "chords" ? [[0, 4, 7]] : [[0], [7], [12], [7]];
      seq.forEach((chord, i) => setTimeout(() => chord.forEach((n) => engine.audition(kind, root + n, 105, kind === "chords" ? 12 : 3)), i * 220));
    }
  };
  return <button className="btn" onClick={play} title="Hear the sound (or play your computer keyboard: A–K keys)">▶ Preview</button>;
}

function SynthEditor({ kind }: { kind: NoteKind }) {
  const track = useStore((s) => s.project.tracks[kind]);
  const pro = useStore((s) => s.pro);
  const patch: SynthPatch = track.patch ?? presetPatch(track.preset);
  const preset = SYNTH_PRESETS[track.preset];
  const set = (param: string, fn: (p: SynthPatch) => void) => editPatch(kind, param, (p) => { fn(p); return p; });
  const isSampler = patch.engine === "sampler";
  const isFm = patch.engine === "fm";

  return (
    <div className="sound-editor">
      <div className="sound-head">
        <label className="field inline"><span>Preset</span>
          <select value={track.preset} onChange={(e) => choosePreset(kind, e.target.value)}><SoundOptions kind={kind} /></select>
        </label>
        {track.patch && <span className="tag edited">Edited from {preset?.name ?? "preset"}</span>}
        <button className="btn primary" onClick={() => randomSound(kind)} title="Design a brand-new sound with code">🎲 New random sound</button>
        {track.patch && <button className="btn" onClick={() => choosePreset(kind, track.preset)} title="Undo all edits to this sound">Reset</button>}
        <PreviewButton kind={kind} />
        <div className="spacer" />
        {!isSampler && (
          <Seg label="Voice mode" value={patch.poly ? "poly" : "mono"} onChange={(v) => set("poly", (p) => { p.poly = v === "poly"; })}
            options={[{ value: "mono", label: "Mono", title: "One note at a time, with glide. Basses and leads." }, { value: "poly", label: "Poly", title: "Plays chords. Pads, keys, plucks." }]} />
        )}
        {!isSampler && pro && (
          <Seg label="Engine" value={patch.engine} onChange={(v) => set("engine", (p) => { p.engine = v; })}
            options={[{ value: "analog", label: "Analog", title: "Subtractive: oscillators through a filter" }, { value: "fm", label: "FM", title: "Frequency modulation: bells, electric pianos, growls" }]} />
        )}
      </div>

      {!pro ? (
        <div className="synth-grid">
          <Panel title="Shape the sound" wide note={isSampler ? "This is a recorded instrument, so you can shape its tone and envelope but not its oscillators." : "Switch on Pro (top right) for the full synth: oscillators, filter, envelopes, LFO."}>
            <Knob label="Brightness" value={patch.filter.cutoff} min={80} max={14000} log defaultValue={presetPatch(track.preset).filter.cutoff} format={hz}
              onChange={(v) => set("cutoff", (p) => { p.filter.cutoff = v; })} title="Dark ↔ bright (filter cutoff)" />
            <Knob label="Attack" value={patch.amp.a} min={0.001} max={2} log defaultValue={0.005} format={sec}
              onChange={(v) => set("attack", (p) => { p.amp.a = v; })} title="How fast the sound fades in: punchy ↔ swelling" />
            <Knob label="Length" value={patch.amp.r} min={0.02} max={3} log defaultValue={presetPatch(track.preset).amp.r} format={sec}
              onChange={(v) => set("length", (p) => { p.amp.r = v; p.amp.d = Math.max(0.05, v * 1.2); })} title="How long notes ring out" />
            {!isSampler && <Knob label="Width" value={patch.detune} min={0} max={60} defaultValue={presetPatch(track.preset).detune} format={(v) => `${Math.round(v)} ct`}
              onChange={(v) => set("width", (p) => { p.detune = v; if (v > 2 && p.unison < 2) p.unison = 3; p.chorus = Math.min(0.7, v / 80); })} title="Thin ↔ wide and lush (stacked, detuned voices)" />}
            <Knob label="Grit" value={patch.drive} min={0} max={1} defaultValue={0} format={pct}
              onChange={(v) => set("drive", (p) => { p.drive = v; })} title="Clean ↔ distorted" />
            {!isSampler && <Knob label="Wobble" value={patch.lfo.target === "off" ? 0 : patch.lfo.depth} min={0} max={1} defaultValue={0} format={pct}
              onChange={(v) => set("wobble", (p) => { p.lfo = v < 0.02 ? { ...p.lfo, target: "off" } : { target: p.lfo.target === "off" ? "filter" : p.lfo.target, rate: p.lfo.rate || 3, depth: v }; })} title="Movement: the sound sweeps and wobbles" />}
            {!patch.poly && !isSampler && <Knob label="Glide" value={patch.glide} min={0} max={0.3} defaultValue={0} format={sec}
              onChange={(v) => set("glide", (p) => { p.glide = v; })} title="Notes slide into each other (mono)" />}
            <Knob label="Volume" value={patch.volume} min={-36} max={6} defaultValue={presetPatch(track.preset).volume} format={db}
              onChange={(v) => set("volume", (p) => { p.volume = v; })} />
          </Panel>
        </div>
      ) : (
        <div className="synth-grid">
          {!isSampler && (
            <Panel title={isFm ? "Oscillator · FM" : "Oscillator"}>
              <div className="wave-pick">
                <Seg label="Waveform" value={patch.wave} options={WAVES} onChange={(w) => set("wave", (p) => { p.wave = w; })} />
              </div>
              {isFm ? (
                <>
                  <Knob label="Ratio" value={patch.fm.ratio} min={0.5} max={8} defaultValue={2} format={(v) => v.toFixed(2)}
                    onChange={(v) => set("ratio", (p) => { p.fm.ratio = v; })} title="Modulator pitch ratio: whole numbers = musical, decimals = bell/metal" />
                  <Knob label="FM amount" value={patch.fm.index} min={0} max={20} defaultValue={6} format={(v) => v.toFixed(1)}
                    onChange={(v) => set("index", (p) => { p.fm.index = v; })} title="How much modulation: soft ↔ bright/growly" />
                  <Knob label="FM decay" value={patch.fm.modDecay} min={0.02} max={4} log defaultValue={0.4} format={sec}
                    onChange={(v) => set("modDecay", (p) => { p.fm.modDecay = v; })} title="How fast the brightness fades (short = plucky)" />
                </>
              ) : (
                <>
                  <Knob label="Voices" value={patch.unison} min={1} max={5} integer defaultValue={1}
                    onChange={(v) => set("unison", (p) => { p.unison = v; if (v > 1 && p.detune < 5) p.detune = 20; })} title="Stacked oscillators per note (super saw)" />
                  <Knob label="Detune" value={patch.detune} min={0} max={60} defaultValue={0} format={(v) => `${Math.round(v)} ct`}
                    onChange={(v) => set("detune", (p) => { p.detune = v; })} title="How far apart the stacked voices are tuned" />
                </>
              )}
              <Knob label="Octave" value={patch.octave} min={-2} max={2} integer defaultValue={0} format={(v) => (v > 0 ? `+${v}` : `${v}`)}
                onChange={(v) => set("octave", (p) => { p.octave = v; })} />
            </Panel>
          )}
          <Panel title="Filter">
            <Seg label="Filter type" value={patch.filter.type} onChange={(t) => set("ftype", (p) => { p.filter.type = t; })}
              options={[{ value: "lowpass", label: "LP", title: "Low-pass: removes highs (darker)" }, { value: "highpass", label: "HP", title: "High-pass: removes lows (thinner)" }, { value: "bandpass", label: "BP", title: "Band-pass: only the middle (telephone)" }]} />
            <Knob label="Cutoff" value={patch.filter.cutoff} min={40} max={16000} log defaultValue={2400} format={hz}
              onChange={(v) => set("cutoff", (p) => { p.filter.cutoff = v; })} />
            <Knob label="Resonance" value={patch.filter.q} min={0} max={15} defaultValue={1} format={(v) => v.toFixed(1)}
              onChange={(v) => set("q", (p) => { p.filter.q = v; })} title="Emphasis at the cutoff: squelchy at high values" />
            {!isFm && !isSampler && <Knob label="Env amount" value={patch.filter.envAmt} min={0} max={6} defaultValue={2} format={(v) => `${v.toFixed(1)} oct`}
              onChange={(v) => set("envAmt", (p) => { p.filter.envAmt = v; })} title="How far the filter envelope opens the filter on each note" />}
          </Panel>
          <Panel title="Amp envelope">
            <EnvelopeView {...patch.amp} />
            {(["a", "d", "s", "r"] as const).map((k) => (
              <Knob key={k} label={{ a: "Attack", d: "Decay", s: "Sustain", r: "Release" }[k]} value={patch.amp[k]}
                min={k === "s" ? 0 : 0.001} max={k === "s" ? 1 : k === "r" ? 4 : 3} log={k !== "s"} defaultValue={presetPatch(track.preset).amp[k]}
                format={k === "s" ? pct : sec} onChange={(v) => set(`amp${k}`, (p) => { p.amp[k] = v; })} size={38} />
            ))}
          </Panel>
          {!isFm && !isSampler && (
            <Panel title="Filter envelope">
              <EnvelopeView {...patch.filter.env} />
              {(["a", "d", "s", "r"] as const).map((k) => (
                <Knob key={k} label={{ a: "Attack", d: "Decay", s: "Sustain", r: "Release" }[k]} value={patch.filter.env[k]}
                  min={k === "s" ? 0 : 0.001} max={k === "s" ? 1 : 3} log={k !== "s"} defaultValue={presetPatch(track.preset).filter.env[k]}
                  format={k === "s" ? pct : sec} onChange={(v) => set(`fenv${k}`, (p) => { p.filter.env[k] = v; })} size={38} />
              ))}
            </Panel>
          )}
          {!isSampler && (
            <Panel title="LFO (movement)">
              <Seg label="LFO target" value={patch.lfo.target} onChange={(t: LfoTarget) => set("lfoTarget", (p) => { p.lfo.target = t; })}
                options={[{ value: "off", label: "Off" }, { value: "filter", label: "Filter", title: "Wobble / sweep" }, { value: "pitch", label: "Pitch", title: "Vibrato" }, { value: "amp", label: "Volume", title: "Tremolo" }]} />
              <Knob label="Rate" value={patch.lfo.rate} min={0.1} max={16} log defaultValue={4} format={(v) => `${v.toFixed(1)} Hz`}
                onChange={(v) => set("lfoRate", (p) => { p.lfo.rate = v; })} />
              <Knob label="Depth" value={patch.lfo.depth} min={0} max={1} defaultValue={0.5} format={pct}
                onChange={(v) => set("lfoDepth", (p) => { p.lfo.depth = v; })} />
            </Panel>
          )}
          <Panel title="Voice & effects">
            {!patch.poly && !isSampler && <Knob label="Glide" value={patch.glide} min={0} max={0.3} defaultValue={0} format={sec}
              onChange={(v) => set("glide", (p) => { p.glide = v; })} title="Portamento: notes slide into each other" />}
            <Knob label="Drive" value={patch.drive} min={0} max={1} defaultValue={0} format={pct} onChange={(v) => set("drive", (p) => { p.drive = v; })} />
            <Knob label="Chorus" value={patch.chorus} min={0} max={1} defaultValue={0} format={pct} onChange={(v) => set("chorus", (p) => { p.chorus = v; })} />
            <Knob label="Volume" value={patch.volume} min={-36} max={6} defaultValue={presetPatch(track.preset).volume} format={db}
              onChange={(v) => set("volume", (p) => { p.volume = v; })} />
          </Panel>
        </div>
      )}
      <p className="hint">Drag knobs up/down (hold Shift for fine control) · double-click to reset · play notes with your keyboard (A–K) to hear changes live</p>
    </div>
  );
}

function DrumKitEditor() {
  const track = useStore((s) => s.project.tracks.drums);
  const patch = track.drumPatch ?? kitPatch(track.preset);
  const def = DRUM_KITS[patch.kit];
  const set = (param: string, fn: (p: typeof patch) => void) => editDrumPatch(param, (p) => { fn(p); return p; });
  return (
    <div className="sound-editor">
      <div className="sound-head">
        <label className="field inline"><span>Kit</span>
          <select value={track.preset} onChange={(e) => choosePreset("drums", e.target.value)}><SoundOptions kind="drums" /></select>
        </label>
        <span className="tag">{def?.synth ? "Synthesized in code" : "Recorded samples"}</span>
        {track.drumPatch && <span className="tag edited">Edited</span>}
        <button className="btn primary" onClick={() => randomSound("drums")} title="Retune and reshape every drum">🎲 Random character</button>
        {track.drumPatch && <button className="btn" onClick={() => choosePreset("drums", track.preset)}>Reset</button>}
        <PreviewButton kind="drums" />
      </div>
      <div className="synth-grid">
        <Panel title="Whole kit">
          <Knob label="Drive" value={patch.drive} min={0} max={1} defaultValue={0} format={pct} onChange={(v) => set("drive", (p) => { p.drive = v; })} title="Saturation: fatter, more aggressive" />
          <Knob label="Crush" value={patch.crush} min={0} max={1} defaultValue={0} format={pct} onChange={(v) => set("crush", (p) => { p.crush = v; })} title="Bit-crush: lo-fi, gritty, 8-bit" />
        </Panel>
        <section className="synth-panel wide">
          <h3>Each drum</h3>
          <div className="drum-strips">
            {DRUM_LANES.map((lane, i) => (
              <div key={lane.id} className="drum-strip">
                <button className="lane-hit" onClick={() => engine.audition("drums", i, 115)} title="Hear it">{lane.name}</button>
                <Knob label="Tune" value={patch.tune[i]} min={-12} max={12} integer defaultValue={0} format={(v) => (v > 0 ? `+${v}` : `${v}`)} size={36}
                  onChange={(v) => { set(`tune${i}`, (p) => { p.tune[i] = v; }); engine.audition("drums", i, 110); }} />
                <Knob label="Length" value={patch.decay[i]} min={0.25} max={2.5} log defaultValue={1} format={(v) => `${v.toFixed(2)}×`} size={36}
                  onChange={(v) => set(`decay${i}`, (p) => { p.decay[i] = v; })} />
                <Knob label="Level" value={patch.level[i]} min={-24} max={6} defaultValue={0} format={db} size={36}
                  onChange={(v) => set(`level${i}`, (p) => { p.level[i] = v; })} />
              </div>
            ))}
          </div>
        </section>
      </div>
      <p className="hint">Drag knobs up/down · double-click to reset · click a drum name to hear it</p>
    </div>
  );
}
