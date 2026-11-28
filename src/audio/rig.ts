// A "rig" is the full instrument + mixer setup for one audio context. The live engine owns one,
// and the WAV exporter builds a second one inside an offline context, so exports sound identical.
import * as Tone from "tone";
import type { DrumHit, Note, Project, TrackKind } from "../lib/types";
import { TRACK_KINDS, totalSteps } from "../lib/types";
import { LANE } from "../lib/generators/drums";
import { loadInstrument, loadKit } from "./buffers";
import { SAMPLED } from "./presets";

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const velGain = (vel: number) => Math.pow(Math.max(1, vel) / 127, 1.4);

// ─── Voices ─────────────────────────────────────────────────────────────────

interface MelodicVoice {
  output: Tone.ToneAudioNode;
  play(pitch: number, time: number, dur: number, vel: number, slide?: boolean, hold?: boolean): void;
  noteOn(pitch: number, vel: number, time: number): void;
  noteOff(pitch: number, time: number): void;
  releaseAll(time: number): void;
  dispose(): void;
}

interface DrumVoice {
  output: Tone.ToneAudioNode;
  hit(lane: number, time: number, vel: number): void;
  dispose(): void;
}

function monoVoice(synth: Tone.MonoSynth, fx: Tone.ToneAudioNode[], volumeDb: number): MelodicVoice {
  const out = new Tone.Gain(Tone.dbToGain(volumeDb));
  synth.chain(...fx, out);
  let held: number | null = null;
  return {
    output: out,
    play(pitch, time, dur, vel, slide, hold) {
      const f = midiToFreq(pitch);
      if (slide) {
        synth.portamento = Math.min(0.09, dur * 0.4);
        synth.setNote(f, time);
      } else {
        synth.portamento = 0;
        synth.triggerAttack(f, time, velGain(vel));
      }
      if (!hold) synth.triggerRelease(time + dur);
    },
    noteOn(pitch, vel, time) {
      synth.portamento = 0;
      synth.triggerAttack(midiToFreq(pitch), time, velGain(vel));
      held = pitch;
    },
    noteOff(pitch, time) {
      if (held === pitch) synth.triggerRelease(time);
    },
    releaseAll(time) {
      synth.triggerRelease(time);
    },
    dispose() {
      synth.dispose();
      fx.forEach((f) => f.dispose());
      out.dispose();
    },
  };
}

function polyVoice(synth: Tone.PolySynth | Tone.Sampler, fx: Tone.ToneAudioNode[], volumeDb: number): MelodicVoice {
  const out = new Tone.Gain(Tone.dbToGain(volumeDb));
  synth.chain(...fx, out);
  return {
    output: out,
    play(pitch, time, dur, vel) {
      synth.triggerAttackRelease(midiToFreq(pitch), dur, time, velGain(vel));
    },
    noteOn(pitch, vel, time) {
      synth.triggerAttack(midiToFreq(pitch), time, velGain(vel));
    },
    noteOff(pitch, time) {
      synth.triggerRelease(midiToFreq(pitch), time);
    },
    releaseAll(time) {
      synth.releaseAll(time);
    },
    dispose() {
      synth.dispose();
      fx.forEach((f) => f.dispose());
      out.dispose();
    },
  };
}

function createBass(preset: string): MelodicVoice {
  switch (preset) {
    case "808": {
      // MembraneSynth can't glide, so the 808 is a sine MonoSynth (portamento) driven into distortion.
      const s = new Tone.MonoSynth({
        oscillator: { type: "sine" },
        filter: { type: "lowpass", Q: 0, rolloff: -12 },
        envelope: { attack: 0.002, decay: 1.6, sustain: 0.55, release: 0.3 },
        filterEnvelope: { attack: 0.001, decay: 0.1, sustain: 1, release: 0.3, baseFrequency: 2400, octaves: 0 },
      });
      return monoVoice(s, [new Tone.Distortion({ distortion: 0.35, wet: 0.45 }), new Tone.Filter(1800, "lowpass")], -4);
    }
    case "acid": {
      const s = new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { Q: 8, type: "lowpass", rolloff: -24 },
        envelope: { attack: 0.003, decay: 0.25, sustain: 0.45, release: 0.08 },
        filterEnvelope: { attack: 0.002, decay: 0.22, sustain: 0.12, release: 0.1, baseFrequency: 160, octaves: 4.4 },
      });
      return monoVoice(s, [new Tone.Distortion({ distortion: 0.2, wet: 0.3 })], -9);
    }
    case "reese": {
      const s = new Tone.MonoSynth({
        oscillator: { type: "fatsawtooth", count: 3, spread: 30 },
        filter: { Q: 2, type: "lowpass", rolloff: -24 },
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.9, release: 0.25 },
        filterEnvelope: { attack: 0.05, decay: 0.5, sustain: 0.55, release: 0.3, baseFrequency: 220, octaves: 2 },
      });
      return monoVoice(s, [], -11);
    }
    case "pluckBass": {
      const s = new Tone.MonoSynth({
        oscillator: { type: "square" },
        filter: { Q: 3, type: "lowpass" },
        envelope: { attack: 0.002, decay: 0.2, sustain: 0.25, release: 0.08 },
        filterEnvelope: { attack: 0.001, decay: 0.16, sustain: 0.1, release: 0.1, baseFrequency: 180, octaves: 3.2 },
      });
      return monoVoice(s, [], -10);
    }
    default: {
      const s = new Tone.MonoSynth({
        oscillator: { type: "triangle" },
        filter: { Q: 1, type: "lowpass" },
        envelope: { attack: 0.006, decay: 0.3, sustain: 0.85, release: 0.12 },
        filterEnvelope: { attack: 0.001, decay: 0.1, sustain: 1, release: 0.1, baseFrequency: 400, octaves: 1 },
      });
      return monoVoice(s, [], -4);
    }
  }
}

function createPoly(preset: string, urls?: Record<number, Tone.ToneAudioBuffer>): MelodicVoice {
  if (urls) {
    const sampler = new Tone.Sampler({ urls, release: preset === "strings" ? 1.2 : 0.8 });
    const vol = { piano: -4, keys: -3, marimba: -2, strings: -6 }[preset] ?? -4;
    return polyVoice(sampler, [], vol);
  }
  switch (preset) {
    case "bell":
      return polyVoice(new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.01, modulationIndex: 10, oscillator: { type: "sine" },
        envelope: { attack: 0.001, decay: 1.4, sustain: 0, release: 1.4 },
        modulation: { type: "sine" }, modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.5 },
      }), [], -12);
    case "pluck":
      return polyVoice(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 2, spread: 14 },
        envelope: { attack: 0.002, decay: 0.32, sustain: 0, release: 0.25 },
      }), [new Tone.Filter(2600, "lowpass")], -12);
    case "saw":
      return polyVoice(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 22 },
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.3 },
      }), [new Tone.Filter(3400, "lowpass")], -16);
    case "square":
      return polyVoice(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "square" },
        envelope: { attack: 0.002, decay: 0.12, sustain: 0.45, release: 0.1 },
      }), [new Tone.Filter(4000, "lowpass")], -17);
    case "stab":
      return polyVoice(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsquare", count: 2, spread: 16 },
        envelope: { attack: 0.003, decay: 0.18, sustain: 0.08, release: 0.15 },
      }), [new Tone.Filter(2200, "lowpass")], -17);
    case "pad":
    default:
      return polyVoice(new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "fatsawtooth", count: 3, spread: 36 },
        envelope: { attack: 0.3, decay: 0.6, sustain: 0.7, release: 1.2 },
      }), [new Tone.Filter(1300, "lowpass")], -19);
  }
}

function createSampleKit(buffers: Tone.ToneAudioBuffer[], context: Tone.BaseContext): DrumVoice {
  const out = new Tone.Gain(Tone.dbToGain(-2));
  let openHat: Tone.ToneBufferSource | null = null;
  return {
    output: out,
    hit(lane, time, vel) {
      const buf = buffers[lane];
      if (!buf) return;
      if (lane === LANE.hihat && openHat) {
        try { openHat.stop(time); } catch { /* already stopped */ }
      }
      const src = new Tone.ToneBufferSource({ url: buf, context, fadeOut: 0.005 }).connect(out);
      src.onended = () => src.dispose();
      src.start(time, 0, undefined, velGain(vel));
      if (lane === LANE.openhat) openHat = src;
    },
    dispose() {
      out.dispose();
    },
  };
}

function createSynthKit(): DrumVoice {
  const out = new Tone.Gain(Tone.dbToGain(-3));
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 6, envelope: { attack: 0.001, decay: 0.5, sustain: 0, release: 0.1 } }).connect(out);
  const snareNoise = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.17, sustain: 0 } });
  const snareHp = new Tone.Filter(1600, "highpass").connect(out);
  snareNoise.connect(snareHp);
  snareNoise.volume.value = -8;
  const snareBody = new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0 } }).connect(out);
  snareBody.volume.value = -10;
  const clap = new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.001, decay: 0.14, sustain: 0 } });
  clap.connect(new Tone.Filter({ frequency: 1300, type: "bandpass", Q: 1.2 }).connect(out));
  const metal = (decay: number, freq: number, vol: number) => {
    const m = new Tone.MetalSynth({ envelope: { attack: 0.001, decay, release: 0.02 }, harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1.5 });
    m.frequency.value = freq;
    m.volume.value = vol;
    m.connect(out);
    return m;
  };
  const hat = metal(0.045, 300, -22);
  const open = metal(0.32, 300, -24);
  const ride = metal(1.1, 360, -30);
  const tom = () => new Tone.MembraneSynth({ pitchDecay: 0.08, octaves: 2, envelope: { attack: 0.001, decay: 0.4, sustain: 0 } }).connect(out);
  const toms = [tom(), tom(), tom()];
  const tomNotes = [43, 47, 52];
  const all: Tone.ToneAudioNode[] = [kick, snareNoise, snareHp, snareBody, clap, hat, open, ride, ...toms];
  return {
    output: out,
    hit(lane, time, vel) {
      const v = velGain(vel);
      switch (lane) {
        case LANE.kick: kick.triggerAttackRelease(midiToFreq(29), 0.4, time, v); break;
        case LANE.snare: snareNoise.triggerAttackRelease(0.15, time, v); snareBody.triggerAttackRelease(midiToFreq(50), 0.1, time, v); break;
        case LANE.clap:
          // A clap is a few noise bursts a few ms apart.
          clap.triggerAttackRelease(0.02, time, v * 0.7);
          clap.triggerAttackRelease(0.02, time + 0.011, v * 0.8);
          clap.triggerAttackRelease(0.12, time + 0.022, v);
          break;
        case LANE.hihat: open.triggerRelease(time); hat.triggerAttackRelease(0.04, time, v); break;
        case LANE.openhat: open.triggerAttackRelease(0.3, time, v); break;
        case LANE.ride: ride.triggerAttackRelease(0.8, time, v); break;
        default: {
          const i = lane - LANE.tomLow;
          toms[i]?.triggerAttackRelease(midiToFreq(tomNotes[i]), 0.3, time, v);
        }
      }
    },
    dispose() {
      all.forEach((n) => n.dispose());
      out.dispose();
    },
  };
}

// ─── Playback plans (cached per notes array) ────────────────────────────────

interface PlanEvent { pitch: number; dur: number; vel: number; slide: boolean; hold: boolean }
const monoPlans = new WeakMap<Note[], Map<number, PlanEvent[]>>();
const polyPlans = new WeakMap<Note[], Map<number, PlanEvent[]>>();
const drumPlans = new WeakMap<DrumHit[], Map<number, DrumHit[]>>();

/** Mono plan: one note at a time, durations clipped, glides marked so the synth doesn't retrigger. */
function monoPlan(notes: Note[]): Map<number, PlanEvent[]> {
  let plan = monoPlans.get(notes);
  if (plan) return plan;
  const byStart = new Map<number, Note>();
  for (const n of notes) {
    const cur = byStart.get(n.start);
    if (!cur || n.pitch > cur.pitch) byStart.set(n.start, n);
  }
  const sorted = [...byStart.values()].sort((a, b) => a.start - b.start);
  const events: (PlanEvent & { start: number })[] = sorted.map((n, i) => {
    const next = sorted[i + 1];
    const dur = next ? Math.min(n.dur, next.start - n.start) : n.dur;
    return { start: n.start, pitch: n.pitch, dur, vel: n.vel, slide: false, hold: false };
  });
  events.forEach((e, i) => {
    const prev = events[i - 1];
    if (sorted[i].slide && prev && prev.start + prev.dur >= e.start) {
      e.slide = true;
      prev.hold = true;
    }
  });
  plan = new Map(events.map((e) => [e.start, [e]]));
  monoPlans.set(notes, plan);
  return plan;
}

function polyPlan(notes: Note[]): Map<number, PlanEvent[]> {
  let plan = polyPlans.get(notes);
  if (plan) return plan;
  plan = new Map();
  for (const n of notes) {
    const list = plan.get(n.start) ?? [];
    list.push({ pitch: n.pitch, dur: n.dur, vel: n.vel, slide: false, hold: false });
    plan.set(n.start, list);
  }
  polyPlans.set(notes, plan);
  return plan;
}

function drumPlan(hits: DrumHit[]): Map<number, DrumHit[]> {
  let plan = drumPlans.get(hits);
  if (plan) return plan;
  plan = new Map();
  for (const h of hits) {
    const list = plan.get(h.step) ?? [];
    list.push(h);
    plan.set(h.step, list);
  }
  drumPlans.set(hits, plan);
  return plan;
}

// ─── Rig ────────────────────────────────────────────────────────────────────

interface Strip { input: Tone.Gain; fader: Tone.Gain; reverbSend: Tone.Gain; delaySend: Tone.Gain }

export class Rig {
  readonly context: Tone.BaseContext;
  readonly master: Tone.Gain;
  private readonly strips: Record<TrackKind, Strip>;
  private readonly reverb: Tone.Reverb;
  private readonly delay: Tone.FeedbackDelay;
  private readonly fx: Tone.ToneAudioNode[];
  private voices: Partial<{ drums: DrumVoice; bass: MelodicVoice; melody: MelodicVoice; chords: MelodicVoice }> = {};
  private presets: Partial<Record<TrackKind, string>> = {};
  private loading = new Map<TrackKind, Promise<void>>();
  private lastDrumTime = new Map<number, number>();

  private constructor() {
    this.context = Tone.getContext();
    const comp = new Tone.Compressor({ threshold: -14, ratio: 3, attack: 0.01, release: 0.2 });
    const limiter = new Tone.Limiter(-1);
    this.master = new Tone.Gain(0.9);
    this.master.chain(comp, limiter, this.context.destination);
    this.fx = [comp, limiter];
    this.reverb = new Tone.Reverb({ decay: 2.6, preDelay: 0.01, wet: 1 }).connect(this.master);
    this.delay = new Tone.FeedbackDelay({ delayTime: 0.3, feedback: 0.35, wet: 1 });
    this.delay.chain(new Tone.Filter(3000, "lowpass"), this.master);
    this.strips = Object.fromEntries(TRACK_KINDS.map((k) => {
      const input = new Tone.Gain(1);
      const fader = new Tone.Gain(0.7);
      const reverbSend = new Tone.Gain(0);
      const delaySend = new Tone.Gain(0);
      input.connect(fader);
      fader.connect(this.master);
      fader.connect(reverbSend);
      fader.connect(delaySend);
      reverbSend.connect(this.reverb);
      delaySend.connect(this.delay);
      return [k, { input, fader, reverbSend, delaySend }];
    })) as Record<TrackKind, Strip>;
  }

  static async create(p: Project): Promise<Rig> {
    const rig = new Rig();
    await rig.reverb.ready;
    await Promise.all(TRACK_KINDS.map((k) => rig.setPreset(k, p.tracks[k].preset)));
    rig.applyMix(p);
    return rig;
  }

  /** Swap a track's sound. Safe to call repeatedly; the last call wins. */
  setPreset(kind: TrackKind, preset: string): Promise<void> {
    if (this.presets[kind] === preset && this.voices[kind]) return this.loading.get(kind) ?? Promise.resolve();
    this.presets[kind] = preset;
    const job = (async () => {
      // Load samples first, then build nodes synchronously inside this rig's context, so a
      // concurrent offline render can never pick up the wrong context mid-await.
      const kit = kind === "drums" && preset !== "synth808" ? await loadKit(preset) : undefined;
      const urls = (kind === "melody" || kind === "chords") && SAMPLED.includes(preset) ? await loadInstrument(preset) : undefined;
      if (this.presets[kind] !== preset) return; // superseded while loading
      const prevContext = Tone.getContext();
      Tone.setContext(this.context);
      let voice: DrumVoice | MelodicVoice;
      try {
        if (kind === "drums") voice = kit ? createSampleKit(kit, this.context) : createSynthKit();
        else if (kind === "bass") voice = createBass(preset);
        else voice = createPoly(preset, urls);
      } finally {
        Tone.setContext(prevContext);
      }
      if (this.presets[kind] !== preset) { voice.dispose(); return; } // superseded while loading
      voice.output.connect(this.strips[kind].input);
      const old = this.voices[kind];
      (this.voices as Record<string, unknown>)[kind] = voice;
      if (old) {
        if ("releaseAll" in old) old.releaseAll(this.context.currentTime);
        setTimeout(() => old.dispose(), 1500);
      }
    })();
    this.loading.set(kind, job);
    return job;
  }

  applyMix(p: Project) {
    const anySolo = TRACK_KINDS.some((k) => p.tracks[k].solo);
    const now = this.context.currentTime;
    for (const k of TRACK_KINDS) {
      const t = p.tracks[k];
      const audible = !t.mute && (!anySolo || t.solo);
      const s = this.strips[k];
      s.fader.gain.setTargetAtTime(audible ? t.volume * t.volume * 1.2 : 0, now, 0.015);
      s.reverbSend.gain.setTargetAtTime(t.reverb * 0.8, now, 0.03);
      s.delaySend.gain.setTargetAtTime(t.delay * 0.6, now, 0.03);
    }
    this.delay.delayTime.setTargetAtTime((60 / p.bpm) * 0.75, now, 0.05); // dotted 8th
  }

  stepSeconds(p: Project) {
    return 60 / p.bpm / 4;
  }

  /** Schedule everything that starts on `step` at audio time `time`. */
  scheduleStep(p: Project, step: number, time: number, random: () => number = Math.random) {
    const sec = this.stepSeconds(p);
    const swing = step % 2 === 1 ? ((p.swing - 50) / 50) * sec * 0.667 : 0;
    const t0 = time + swing;
    const jitter = () => random() * p.humanize * 0.018;
    const humanVel = (v: number) => Math.max(1, Math.min(127, v + (random() - 0.5) * p.humanize * 24));

    const drums = this.voices.drums;
    const dPlan = drumPlan(p.tracks.drums.hits).get(step);
    if (drums && dPlan) {
      const t = t0 + jitter();
      for (const h of dPlan) {
        const n = Math.max(1, h.ratchet ?? 1);
        for (let r = 0; r < n; r++) {
          let ht = t + (r * sec) / n;
          const last = this.lastDrumTime.get(h.lane) ?? -1;
          if (ht <= last) ht = last + 0.002; // monophonic drum synths need increasing times
          this.lastDrumTime.set(h.lane, ht);
          drums.hit(h.lane, ht, humanVel(h.vel * (r === 0 ? 1 : 0.82)));
        }
      }
    }

    const melodic: [TrackKind, Map<number, PlanEvent[]>][] = [
      ["bass", monoPlan(p.tracks.bass.notes)],
      ["melody", polyPlan(p.tracks.melody.notes)],
      ["chords", polyPlan(p.tracks.chords.notes)],
    ];
    for (const [kind, plan] of melodic) {
      const voice = this.voices[kind] as MelodicVoice | undefined;
      const events = plan.get(step);
      if (!voice || !events) continue;
      const t = t0 + jitter();
      for (const e of events) {
        voice.play(e.pitch, t, Math.max(0.03, e.dur * sec * (e.hold ? 1 : 0.96)), humanVel(e.vel), e.slide, e.hold);
      }
    }
  }

  releaseAll() {
    const now = this.context.currentTime;
    (["bass", "melody", "chords"] as const).forEach((k) => this.voices[k]?.releaseAll(now));
    this.lastDrumTime.clear();
  }

  noteOn(kind: TrackKind, pitchOrLane: number, vel = 100) {
    const now = this.context.currentTime + 0.005;
    if (kind === "drums") this.voices.drums?.hit(pitchOrLane, now, vel);
    else this.voices[kind]?.noteOn(pitchOrLane, vel, now);
  }

  noteOff(kind: TrackKind, pitch: number) {
    if (kind !== "drums") this.voices[kind]?.noteOff(pitch, this.context.currentTime + 0.01);
  }

  /** Short preview of a note or drum hit. */
  audition(kind: TrackKind, pitchOrLane: number, vel = 100, steps = 2, p?: Project) {
    const now = this.context.currentTime + 0.01;
    if (kind === "drums") this.voices.drums?.hit(pitchOrLane, now, vel);
    else this.voices[kind]?.play(pitchOrLane, now, Math.max(0.15, steps * (p ? this.stepSeconds(p) : 0.12)), vel);
  }

  dispose() {
    Object.values(this.voices).forEach((v) => v?.dispose());
    Object.values(this.strips).forEach((s) => [s.input, s.fader, s.reverbSend, s.delaySend].forEach((n) => n.dispose()));
    [this.reverb, this.delay, this.master, ...this.fx].forEach((n) => n.dispose());
  }
}

export const loopSeconds = (p: Project) => (totalSteps(p) * 60) / p.bpm / 4;
