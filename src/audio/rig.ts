// A "rig" is the full instrument + mixer setup for one audio context. The live engine owns one,
// and the WAV exporter builds a second one inside an offline context, so exports sound identical.
import * as Tone from "tone";
import type { DrumHit, Note, Project, TrackKind } from "../lib/types";
import { TRACK_KINDS, totalSteps } from "../lib/types";
import { loadInstrument, loadKit } from "./buffers";
import { DRUM_KITS, kitPatch, presetPatch, structureKey, type DrumPatch, type SynthPatch } from "./patches";
import { buildSampleKit, buildSynthKit, buildSynthVoice, type DrumVoice, type MelodicVoice } from "./voices";

type NoteKind = Exclude<TrackKind, "drums">;

/** The sound a track is using: its edited patch, or its preset's patch. */
export function trackPatch(p: Project, kind: NoteKind): SynthPatch {
  return p.tracks[kind].patch ?? presetPatch(p.tracks[kind].preset);
}

export function trackDrumPatch(p: Project): DrumPatch {
  return p.tracks.drums.drumPatch ?? kitPatch(p.tracks.drums.preset);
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

/** input → duck (sidechain) → fader → master + sends */
interface Strip { input: Tone.Gain; duck: Tone.Gain; fader: Tone.Gain; reverbSend: Tone.Gain; delaySend: Tone.Gain }

export class Rig {
  readonly context: Tone.BaseContext;
  readonly master: Tone.Gain;
  private readonly strips: Record<TrackKind, Strip>;
  private readonly reverb: Tone.Reverb;
  private readonly delay: Tone.FeedbackDelay;
  private readonly fx: Tone.ToneAudioNode[];
  private voices: Partial<{ drums: DrumVoice; bass: MelodicVoice; melody: MelodicVoice; chords: MelodicVoice }> = {};
  private wanted: Partial<Record<TrackKind, string>> = {}; // latest requested sound, so stale loads are dropped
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
      const duck = new Tone.Gain(1);
      const fader = new Tone.Gain(0.7);
      const reverbSend = new Tone.Gain(0);
      const delaySend = new Tone.Gain(0);
      input.chain(duck, fader);
      fader.connect(this.master);
      fader.connect(reverbSend);
      fader.connect(delaySend);
      reverbSend.connect(this.reverb);
      delaySend.connect(this.delay);
      return [k, { input, duck, fader, reverbSend, delaySend }];
    })) as Record<TrackKind, Strip>;
  }

  static async create(p: Project): Promise<Rig> {
    const rig = new Rig();
    await rig.reverb.ready;
    await Promise.all(TRACK_KINDS.map((k) => rig.setSound(k, p)));
    rig.applyMix(p);
    return rig;
  }

  /**
   * Make a track sound like its patch. Knob-level changes update the existing instrument in place
   * (no clicks, no reload); structural changes (engine, waveform, mono/poly, kit) build a new one.
   */
  setSound(kind: TrackKind, p: Project): Promise<void> {
    if (kind === "drums") return this.setDrums(trackDrumPatch(p));
    return this.setSynth(kind, trackPatch(p, kind));
  }

  private async setSynth(kind: NoteKind, patch: SynthPatch): Promise<void> {
    const key = structureKey(patch);
    const current = this.voices[kind];
    if (current && current.key === key && this.wanted[kind] === key) {
      current.update(patch);
      return;
    }
    this.wanted[kind] = key;
    // Load samples first, then build nodes synchronously in this rig's context, so a concurrent
    // offline render can never pick up the wrong context mid-await.
    const urls = patch.engine === "sampler" && patch.sample ? await loadInstrument(patch.sample) : undefined;
    if (this.wanted[kind] !== key) return; // superseded while loading
    const voice = this.inContext(() => buildSynthVoice(patch, urls));
    this.swap(kind, voice);
  }

  private async setDrums(patch: DrumPatch): Promise<void> {
    const def = DRUM_KITS[patch.kit] ?? DRUM_KITS.synth808;
    const key = `${def.synth ? "synth" : "samples"}:${patch.kit}`;
    const current = this.voices.drums;
    if (current && current.key === key && this.wanted.drums === key) {
      current.update(patch);
      return;
    }
    this.wanted.drums = key;
    const buffers = def.synth ? undefined : await loadKit(patch.kit);
    if (this.wanted.drums !== key) return;
    const voice = this.inContext(() => (buffers ? buildSampleKit(patch, buffers, this.context) : buildSynthKit(patch)));
    this.swap("drums", voice);
  }

  private inContext<T>(build: () => T): T {
    const prev = Tone.getContext();
    Tone.setContext(this.context);
    try {
      return build();
    } finally {
      Tone.setContext(prev);
    }
  }

  private swap(kind: TrackKind, voice: DrumVoice | MelodicVoice) {
    voice.output.connect(this.strips[kind].input);
    const old = this.voices[kind];
    (this.voices as Record<string, unknown>)[kind] = voice;
    if (old) {
      if ("releaseAll" in old) old.releaseAll(this.context.currentTime);
      setTimeout(() => old.dispose(), 1500);
    }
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
    const kickTimes: number[] = [];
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
          if (h.lane === 0) kickTimes.push(ht);
        }
      }
    }

    // Sidechain pump: every kick briefly ducks tracks that ask for it, then they swell back.
    if (kickTimes.length) {
      const release = Math.min(0.35, (60 / p.bpm) * 0.45);
      for (const kind of ["bass", "melody", "chords"] as const) {
        const amount = Math.min(0.95, p.tracks[kind].pump ?? 0);
        if (amount <= 0) continue;
        const g = this.strips[kind].duck.gain;
        for (const t of kickTimes) {
          g.cancelAndHoldAtTime(t);
          g.linearRampToValueAtTime(1 - amount, t + 0.006);
          g.exponentialRampToValueAtTime(1, t + release);
        }
      }
    }

    for (const kind of ["bass", "melody", "chords"] as const) {
      const voice = this.voices[kind];
      if (!voice) continue;
      // Mono sounds play one note at a time (with glides); poly sounds play chords.
      const notes = p.tracks[kind].notes;
      const events = (voice.mono ? monoPlan(notes) : polyPlan(notes)).get(step);
      if (!events) continue;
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
    Object.values(this.strips).forEach((s) => [s.input, s.duck, s.fader, s.reverbSend, s.delaySend].forEach((n) => n.dispose()));
    [this.reverb, this.delay, this.master, ...this.fx].forEach((n) => n.dispose());
  }
}

export const loopSeconds = (p: Project) => (totalSteps(p) * 60) / p.bpm / 4;
