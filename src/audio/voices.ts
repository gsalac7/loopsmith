// Turns patches (data) into Tone.js instruments. All sounds are synthesized in code except the
// "Sampled" presets and the sample drum kits.
import * as Tone from "tone";
import { LANE } from "../lib/generators/drums";
import { DRUM_KITS, structureKey, type DrumPatch, type DrumRecipe, type SynthPatch } from "./patches";

export const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const velGain = (vel: number) => Math.pow(Math.max(1, vel) / 127, 1.4);

export interface MelodicVoice {
  readonly key: string; // structure key: same key = can update in place
  readonly mono: boolean;
  output: Tone.ToneAudioNode;
  play(pitch: number, time: number, dur: number, vel: number, slide?: boolean, hold?: boolean): void;
  noteOn(pitch: number, vel: number, time: number): void;
  noteOff(pitch: number, time: number): void;
  releaseAll(time: number): void;
  update(patch: SynthPatch): void;
  dispose(): void;
}

export interface DrumVoice {
  readonly key: string;
  output: Tone.ToneAudioNode;
  hit(lane: number, time: number, vel: number): void;
  update(patch: DrumPatch): void;
  dispose(): void;
}

// ─── Synths ─────────────────────────────────────────────────────────────────

const envOpts = (e: SynthPatch["amp"]) => ({ attack: Math.max(0.001, e.a), decay: Math.max(0.01, e.d), sustain: e.s, release: Math.max(0.01, e.r) });

function oscOpts(p: SynthPatch) {
  return p.unison > 1
    ? { type: `fat${p.wave}` as const, count: Math.round(p.unison), spread: p.detune }
    : { type: p.wave };
}

function analogOpts(p: SynthPatch) {
  return {
    oscillator: oscOpts(p),
    envelope: envOpts(p.amp),
    filter: { type: p.filter.type, Q: p.filter.q, rolloff: -24 as const },
    filterEnvelope: { ...envOpts(p.filter.env), baseFrequency: Math.max(20, p.filter.cutoff), octaves: Math.max(0, p.filter.envAmt) },
    portamento: p.glide,
  };
}

function fmOpts(p: SynthPatch) {
  return {
    harmonicity: p.fm.ratio,
    modulationIndex: p.fm.index,
    oscillator: { type: p.wave },
    modulation: { type: p.fm.modWave },
    envelope: envOpts(p.amp),
    modulationEnvelope: { attack: 0.002, decay: Math.max(0.02, p.fm.modDecay), sustain: 0.15, release: 0.3 },
    portamento: p.glide,
  };
}

type SynthNode = Tone.MonoSynth | Tone.FMSynth | Tone.PolySynth | Tone.Sampler;

/** Build a playable voice from a patch. `urls` are the sample buffers for the sampler engine. */
export function buildSynthVoice(patch: SynthPatch, urls?: Record<number, Tone.ToneAudioBuffer>): MelodicVoice {
  const mono = patch.engine !== "sampler" && !patch.poly;
  let synth: SynthNode;
  if (patch.engine === "sampler") synth = new Tone.Sampler({ urls: urls ?? {}, attack: patch.amp.a, release: patch.amp.r });
  else if (patch.engine === "fm") synth = mono ? new Tone.FMSynth(fmOpts(patch)) : new Tone.PolySynth(Tone.FMSynth, fmOpts(patch));
  else synth = mono ? new Tone.MonoSynth(analogOpts(patch)) : new Tone.PolySynth(Tone.MonoSynth, analogOpts(patch));
  if (synth instanceof Tone.PolySynth) synth.maxPolyphony = 24;

  // Post chain. Every stage always exists so knob moves never need a rebuild.
  const tone = new Tone.Filter({ type: patch.engine === "analog" ? "lowpass" : patch.filter.type, frequency: patch.engine === "analog" ? 20000 : patch.filter.cutoff, Q: patch.engine === "analog" ? 0 : patch.filter.q });
  let lfo: Tone.AutoFilter | Tone.Vibrato | Tone.Tremolo | null = null;
  if (patch.lfo.target === "filter") lfo = new Tone.AutoFilter({ frequency: patch.lfo.rate, depth: patch.lfo.depth, baseFrequency: Math.max(60, patch.filter.cutoff * 0.5), octaves: 4 }).start();
  if (patch.lfo.target === "pitch") lfo = new Tone.Vibrato({ frequency: patch.lfo.rate, depth: patch.lfo.depth * 0.4 });
  if (patch.lfo.target === "amp") lfo = new Tone.Tremolo({ frequency: patch.lfo.rate, depth: patch.lfo.depth }).start();
  const drive = new Tone.Distortion({ distortion: patch.drive, wet: Math.min(1, patch.drive * 1.6) });
  const chorus = new Tone.Chorus({ frequency: 1.2, delayTime: 3.5, depth: 0.6, wet: patch.chorus }).start();
  const out = new Tone.Gain(Tone.dbToGain(patch.volume));
  const stages = [tone, ...(lfo ? [lfo] : []), drive, chorus];
  synth.chain(...stages, out);

  let octave = patch.octave;
  let glide = patch.glide;
  let held: number | null = null;
  const f = (pitch: number) => midiToFreq(pitch + octave * 12);
  const monoSynth = synth as Tone.MonoSynth | Tone.FMSynth;

  return {
    key: structureKey(patch),
    mono,
    output: out,
    play(pitch, time, dur, vel, slide, hold) {
      if (mono) {
        if (slide) {
          monoSynth.portamento = Math.min(0.12, Math.max(glide, 0.05), dur * 0.5);
          monoSynth.setNote(f(pitch), time);
        } else {
          monoSynth.portamento = 0;
          monoSynth.triggerAttack(f(pitch), time, velGain(vel));
        }
        if (!hold) monoSynth.triggerRelease(time + dur);
      } else {
        (synth as Tone.PolySynth | Tone.Sampler).triggerAttackRelease(f(pitch), dur, time, velGain(vel));
      }
    },
    noteOn(pitch, vel, time) {
      if (mono) {
        // Legato: with glide on, a new key while one is held slides instead of retriggering.
        if (held !== null && glide > 0) {
          monoSynth.portamento = glide;
          monoSynth.setNote(f(pitch), time);
        } else {
          monoSynth.portamento = 0;
          monoSynth.triggerAttack(f(pitch), time, velGain(vel));
        }
        held = pitch;
      } else (synth as Tone.PolySynth | Tone.Sampler).triggerAttack(f(pitch), time, velGain(vel));
    },
    noteOff(pitch, time) {
      if (mono) {
        if (held === pitch) {
          monoSynth.triggerRelease(time);
          held = null;
        }
      } else (synth as Tone.PolySynth | Tone.Sampler).triggerRelease(f(pitch), time);
    },
    releaseAll(time) {
      held = null;
      if (mono) monoSynth.triggerRelease(time);
      else (synth as Tone.PolySynth | Tone.Sampler).releaseAll(time);
    },
    update(p) {
      octave = p.octave;
      glide = p.glide;
      if (p.engine === "sampler") (synth as Tone.Sampler).set({ attack: p.amp.a, release: p.amp.r });
      else if (p.engine === "fm") (synth as Tone.FMSynth | Tone.PolySynth).set(fmOpts(p) as never);
      else (synth as Tone.MonoSynth | Tone.PolySynth).set(analogOpts(p) as never);
      if (p.engine !== "analog") tone.set({ type: p.filter.type, frequency: p.filter.cutoff, Q: p.filter.q });
      if (lfo instanceof Tone.AutoFilter) lfo.set({ frequency: p.lfo.rate, depth: p.lfo.depth, baseFrequency: Math.max(60, p.filter.cutoff * 0.5) });
      if (lfo instanceof Tone.Vibrato) lfo.set({ frequency: p.lfo.rate, depth: p.lfo.depth * 0.4 });
      if (lfo instanceof Tone.Tremolo) lfo.set({ frequency: p.lfo.rate, depth: p.lfo.depth });
      drive.set({ distortion: p.drive, wet: Math.min(1, p.drive * 1.6) });
      chorus.wet.value = p.chorus;
      out.gain.rampTo(Tone.dbToGain(p.volume), 0.05);
    },
    dispose() {
      synth.dispose();
      stages.forEach((s) => s.dispose());
      out.dispose();
    },
  };
}

// ─── Drums ──────────────────────────────────────────────────────────────────

/** Bit-reduction curve: crush 0 = clean, 1 = ~3-bit grit. */
function crushCurve(crush: number) {
  if (crush <= 0.001) return (x: number) => x;
  const steps = Math.pow(2, 16 - crush * 13);
  return (x: number) => Math.round(x * steps) / steps;
}

function kitOutput(patch: DrumPatch) {
  const drive = new Tone.Distortion({ distortion: patch.drive, wet: Math.min(1, patch.drive * 1.6) });
  const crush = new Tone.WaveShaper(crushCurve(patch.crush), 4096);
  const out = new Tone.Gain(Tone.dbToGain(-2));
  const laneGains = Array.from({ length: 9 }, (_, i) => new Tone.Gain(Tone.dbToGain(patch.level[i] ?? 0)).connect(drive));
  drive.chain(crush, out);
  return {
    drive, crush, out, laneGains,
    update(p: DrumPatch) {
      drive.set({ distortion: p.drive, wet: Math.min(1, p.drive * 1.6) });
      crush.setMap(crushCurve(p.crush));
      laneGains.forEach((g, i) => g.gain.rampTo(Tone.dbToGain(p.level[i] ?? 0), 0.05));
    },
    dispose() {
      [drive, crush, out, ...laneGains].forEach((n) => n.dispose());
    },
  };
}

/** Sample kit: tune = playback rate, decay = how much of the sample plays. */
export function buildSampleKit(patch: DrumPatch, buffers: Tone.ToneAudioBuffer[], context: Tone.BaseContext): DrumVoice {
  const kit = kitOutput(patch);
  let current = patch;
  let openHat: Tone.ToneBufferSource | null = null;
  return {
    key: `samples:${patch.kit}`,
    output: kit.out,
    hit(lane, time, vel) {
      const buf = buffers[lane];
      if (!buf) return;
      if (lane === LANE.hihat && openHat) {
        try { openHat.stop(time); } catch { /* already stopped */ }
      }
      const rate = Math.pow(2, (current.tune[lane] ?? 0) / 12);
      const decay = current.decay[lane] ?? 1;
      const src = new Tone.ToneBufferSource({ url: buf, context, fadeOut: decay < 1 ? 0.04 : 0.005, playbackRate: rate }).connect(kit.laneGains[lane]);
      src.onended = () => src.dispose();
      src.start(time, 0, decay < 1 ? (buf.duration / rate) * decay : undefined, velGain(vel));
      if (lane === LANE.openhat) openHat = src;
    },
    update(p) {
      current = p;
      kit.update(p);
    },
    dispose() {
      kit.dispose();
    },
  };
}

interface LaneSynth { hit(time: number, vel: number): void; update(tune: number, decayMul: number): void; release(time: number): void; dispose(): void }

function laneSynth(r: DrumRecipe, out: Tone.ToneAudioNode): LaneSynth {
  let tune = 0, decayMul = 1;
  const freq = () => r.pitch * Math.pow(2, tune / 12);
  const dec = () => r.decay * decayMul;
  switch (r.type) {
    case "kick":
    case "tom": {
      const s = new Tone.MembraneSynth({ pitchDecay: r.type === "kick" ? 0.05 : 0.08, octaves: r.sweep ?? 2, envelope: { attack: 0.001, decay: dec(), sustain: 0, release: 0.05 } }).connect(out);
      return {
        hit: (t, v) => s.triggerAttackRelease(freq(), dec(), t, v),
        update: (tn, dm) => { tune = tn; decayMul = dm; s.envelope.decay = dec(); },
        release: () => {},
        dispose: () => s.dispose(),
      };
    }
    case "snare": {
      const hp = new Tone.Filter(r.tone ?? 2500, "highpass").connect(out);
      const noiseGain = new Tone.Gain(r.noise ?? 0.7).connect(hp);
      const noise = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: dec(), sustain: 0 } }).connect(noiseGain);
      const body = new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: dec() * 0.6, sustain: 0 } }).connect(out);
      body.volume.value = -8;
      return {
        hit: (t, v) => { noise.triggerAttackRelease(dec(), t, v); body.triggerAttackRelease(freq(), dec() * 0.6, t, v); },
        update: (tn, dm) => { tune = tn; decayMul = dm; noise.envelope.decay = dec(); body.envelope.decay = dec() * 0.6; hp.frequency.value = (r.tone ?? 2500) * Math.pow(2, tn / 12); },
        release: () => {},
        dispose: () => [hp, noiseGain, noise, body].forEach((n) => n.dispose()),
      };
    }
    case "clap": {
      const bp = new Tone.Filter({ frequency: r.tone ?? 1300, type: "bandpass", Q: 1.2 }).connect(out);
      const noise = new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.001, decay: dec(), sustain: 0 } }).connect(bp);
      return {
        // A clap is a few noise bursts a few milliseconds apart.
        hit: (t, v) => {
          noise.triggerAttackRelease(0.01, t, v * 0.7);
          noise.triggerAttackRelease(0.01, t + 0.011, v * 0.8);
          noise.triggerAttackRelease(dec(), t + 0.022, v);
        },
        update: (tn, dm) => { tune = tn; decayMul = dm; noise.envelope.decay = dec(); bp.frequency.value = (r.tone ?? 1300) * Math.pow(2, tn / 12); },
        release: () => {},
        dispose: () => [bp, noise].forEach((n) => n.dispose()),
      };
    }
    case "hat": {
      const hp = new Tone.Filter(r.tone ?? 9000, "highpass").connect(out);
      const noise = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: dec(), sustain: 0, release: 0.01 } }).connect(hp);
      noise.volume.value = -6;
      return {
        hit: (t, v) => noise.triggerAttackRelease(dec(), t, v),
        update: (tn, dm) => { tune = tn; decayMul = dm; noise.envelope.decay = dec(); hp.frequency.value = Math.min(16000, (r.tone ?? 9000) * Math.pow(2, tn / 12)); },
        release: (t) => noise.triggerRelease(t),
        dispose: () => [hp, noise].forEach((n) => n.dispose()),
      };
    }
    case "metal": {
      const m = new Tone.MetalSynth({ envelope: { attack: 0.001, decay: dec(), release: 0.02 }, harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1.5 }).connect(out);
      m.frequency.value = freq();
      m.volume.value = -26;
      return {
        hit: (t, v) => m.triggerAttackRelease(dec(), t, v),
        update: (tn, dm) => { tune = tn; decayMul = dm; m.envelope.decay = dec(); m.frequency.value = freq(); },
        release: () => {},
        dispose: () => m.dispose(),
      };
    }
  }
}

/** Fully synthesized kit built from per-lane recipes. */
export function buildSynthKit(patch: DrumPatch): DrumVoice {
  const def = DRUM_KITS[patch.kit] ?? DRUM_KITS.synth808;
  const kit = kitOutput(patch);
  const lanes = (def.lanes ?? []).map((r, i) => laneSynth(r, kit.laneGains[i]));
  const apply = (p: DrumPatch) => lanes.forEach((l, i) => l.update(p.tune[i] ?? 0, p.decay[i] ?? 1));
  apply(patch);
  return {
    key: `synth:${patch.kit}`,
    output: kit.out,
    hit(lane, time, vel) {
      if (lane === LANE.hihat) lanes[LANE.openhat]?.release(time); // closed hat chokes the open hat
      lanes[lane]?.hit(time, velGain(vel));
    },
    update(p) {
      apply(p);
      kit.update(p);
    },
    dispose() {
      lanes.forEach((l) => l.dispose());
      kit.dispose();
    },
  };
}
