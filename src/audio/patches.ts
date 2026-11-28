// Sound design as data. Every sound in Loopsmith is a patch: plain JSON describing a synth (or a
// drum kit) that the rig turns into audio nodes. Presets are patches; editing a sound edits its patch.
import type { Rng } from "../lib/rng";

export type Wave = "sine" | "triangle" | "sawtooth" | "square";
export type Engine = "analog" | "fm" | "sampler";
export type LfoTarget = "off" | "filter" | "pitch" | "amp";

export interface Env { a: number; d: number; s: number; r: number }

export interface SynthPatch {
  engine: Engine;
  sample?: string; // sampler only: piano | keys | marimba | strings
  poly: boolean; // false = mono (one note at a time, with glide)
  wave: Wave;
  unison: number; // 1..5 stacked, detuned oscillators ("super saw")
  detune: number; // cents spread across unison voices
  octave: number; // -2..2
  fm: { ratio: number; index: number; modWave: Wave; modDecay: number };
  amp: Env;
  filter: { type: "lowpass" | "highpass" | "bandpass"; cutoff: number; q: number; envAmt: number; env: Env };
  glide: number; // seconds (mono)
  lfo: { target: LfoTarget; rate: number; depth: number };
  drive: number; // 0..1
  chorus: number; // 0..1
  volume: number; // dB
}

export type PresetCategory = "Bass" | "Lead" | "Pad" | "Keys" | "Pluck" | "Bell" | "Sampled";

export interface SynthPreset { id: string; name: string; category: PresetCategory; patch: SynthPatch }

const env = (a: number, d: number, s: number, r: number): Env => ({ a, d, s, r });

const BASE: SynthPatch = {
  engine: "analog", poly: true, wave: "sawtooth", unison: 1, detune: 0, octave: 0,
  fm: { ratio: 2, index: 6, modWave: "sine", modDecay: 0.4 },
  amp: env(0.005, 0.3, 0.6, 0.3),
  filter: { type: "lowpass", cutoff: 2400, q: 1, envAmt: 2, env: env(0.005, 0.3, 0.4, 0.3) },
  glide: 0, lfo: { target: "off", rate: 4, depth: 0.5 }, drive: 0, chorus: 0, volume: -12,
};

/** Build a patch from the base with overrides (nested objects merge). */
function p(o: Partial<Omit<SynthPatch, "fm" | "filter" | "lfo">> & { fm?: Partial<SynthPatch["fm"]>; filter?: Partial<SynthPatch["filter"]>; lfo?: Partial<SynthPatch["lfo"]> }): SynthPatch {
  return {
    ...BASE, ...o,
    fm: { ...BASE.fm, ...o.fm },
    filter: { ...BASE.filter, ...o.filter, env: o.filter?.env ?? BASE.filter.env },
    lfo: { ...BASE.lfo, ...o.lfo },
    amp: o.amp ?? BASE.amp,
  };
}

const list: SynthPreset[] = [
  // ── Bass (mono) ──
  { id: "808", name: "808 Boom", category: "Bass", patch: p({ poly: false, wave: "sine", amp: env(0.002, 1.6, 0.55, 0.3), filter: { cutoff: 2400, q: 0, envAmt: 0 }, drive: 0.4, glide: 0.06, volume: -4.8 }) },
  { id: "sub", name: "Clean Sub", category: "Bass", patch: p({ poly: false, wave: "triangle", amp: env(0.006, 0.3, 0.85, 0.12), filter: { cutoff: 400, q: 1, envAmt: 1 }, volume: -6.1 }) },
  { id: "acid", name: "Acid 303", category: "Bass", patch: p({ poly: false, wave: "sawtooth", amp: env(0.003, 0.25, 0.45, 0.08), filter: { cutoff: 160, q: 8, envAmt: 4.4, env: env(0.002, 0.22, 0.12, 0.1) }, drive: 0.2, glide: 0.05, volume: -12.8 }) },
  { id: "reese", name: "Reese", category: "Bass", patch: p({ poly: false, wave: "sawtooth", unison: 3, detune: 30, amp: env(0.01, 0.3, 0.9, 0.25), filter: { cutoff: 220, q: 2, envAmt: 2, env: env(0.05, 0.5, 0.55, 0.3) }, volume: -9.8 }) },
  { id: "pluckBass", name: "Pluck Bass", category: "Bass", patch: p({ poly: false, wave: "square", amp: env(0.002, 0.2, 0.25, 0.08), filter: { cutoff: 180, q: 3, envAmt: 3.2, env: env(0.001, 0.16, 0.1, 0.1) }, volume: -10.6 }) },
  { id: "fmBass", name: "FM Growl", category: "Bass", patch: p({ engine: "fm", poly: false, wave: "sine", fm: { ratio: 1, index: 9, modWave: "sine", modDecay: 0.35 }, amp: env(0.003, 0.4, 0.7, 0.15), filter: { cutoff: 1800, q: 1 }, drive: 0.3, volume: 0.9 }) },
  { id: "wobble", name: "Wobble", category: "Bass", patch: p({ poly: false, wave: "sawtooth", unison: 2, detune: 15, amp: env(0.01, 0.2, 1, 0.2), filter: { cutoff: 300, q: 6, envAmt: 0.5 }, lfo: { target: "filter", rate: 3, depth: 0.85 }, drive: 0.35, volume: -9.0 }) },
  { id: "moog", name: "Fat Mono", category: "Bass", patch: p({ poly: false, wave: "sawtooth", unison: 2, detune: 8, amp: env(0.004, 0.35, 0.7, 0.15), filter: { cutoff: 320, q: 4, envAmt: 2.6, env: env(0.004, 0.3, 0.25, 0.2) }, glide: 0.04, volume: -5.0 }) },
  { id: "houseBass", name: "Organ Bass", category: "Bass", patch: p({ engine: "fm", poly: false, wave: "sine", fm: { ratio: 2, index: 2, modWave: "sine", modDecay: 0.8 }, amp: env(0.004, 0.15, 0.6, 0.08), filter: { cutoff: 2000 }, volume: 4.0 }) },
  // ── Lead (mono) ──
  { id: "saw", name: "Saw Lead", category: "Lead", patch: p({ poly: true, wave: "sawtooth", unison: 3, detune: 22, amp: env(0.01, 0.2, 0.6, 0.3), filter: { cutoff: 3400, q: 1, envAmt: 1 }, volume: -11.6 }) },
  { id: "square", name: "Chip Square", category: "Lead", patch: p({ poly: true, wave: "square", amp: env(0.002, 0.12, 0.45, 0.1), filter: { cutoff: 4000, q: 0.5, envAmt: 0 }, volume: -14.7 }) },
  { id: "monoLead", name: "Glide Lead", category: "Lead", patch: p({ poly: false, wave: "sawtooth", unison: 2, detune: 12, amp: env(0.01, 0.3, 0.75, 0.2), filter: { cutoff: 1800, q: 3, envAmt: 2, env: env(0.01, 0.4, 0.5, 0.3) }, glide: 0.09, lfo: { target: "pitch", rate: 5.5, depth: 0.25 }, volume: -11.8 }) },
  { id: "whistle", name: "Whistle", category: "Lead", patch: p({ poly: false, wave: "sine", amp: env(0.04, 0.2, 0.9, 0.25), filter: { cutoff: 6000, q: 0, envAmt: 0 }, glide: 0.07, lfo: { target: "pitch", rate: 5, depth: 0.35 }, volume: -12.1 }) },
  { id: "hardLead", name: "Hard Lead", category: "Lead", patch: p({ poly: false, wave: "square", unison: 3, detune: 18, amp: env(0.003, 0.2, 0.8, 0.15), filter: { cutoff: 2600, q: 2, envAmt: 1.5 }, drive: 0.5, volume: -10.8 }) },
  // ── Pad (poly) ──
  { id: "pad", name: "Warm Pad", category: "Pad", patch: p({ wave: "sawtooth", unison: 3, detune: 36, amp: env(0.3, 0.6, 0.7, 1.2), filter: { cutoff: 1300, q: 1, envAmt: 0.5 }, chorus: 0.4, volume: -16.2 }) },
  { id: "dreamPad", name: "Dream Pad", category: "Pad", patch: p({ wave: "triangle", unison: 4, detune: 25, amp: env(0.8, 1, 0.8, 2), filter: { cutoff: 2200, q: 2, envAmt: 0.3 }, lfo: { target: "filter", rate: 0.3, depth: 0.4 }, chorus: 0.6, volume: -16.6 }) },
  { id: "darkPad", name: "Dark Pad", category: "Pad", patch: p({ wave: "sawtooth", unison: 2, detune: 14, amp: env(0.6, 1, 0.75, 1.6), filter: { cutoff: 600, q: 3, envAmt: 0.6, env: env(1, 1, 0.5, 1) }, chorus: 0.3, volume: -16.5 }) },
  { id: "superSaw", name: "Super Saw", category: "Pad", patch: p({ wave: "sawtooth", unison: 5, detune: 40, amp: env(0.02, 0.4, 0.8, 0.5), filter: { cutoff: 4200, q: 1, envAmt: 0.5 }, chorus: 0.3, volume: -18.7 }) },
  { id: "strings", name: "Strings", category: "Sampled", patch: p({ engine: "sampler", sample: "strings", amp: env(0.05, 0.3, 1, 1.2), filter: { cutoff: 8000, q: 0 }, volume: 2.9 }) },
  // ── Keys (poly) ──
  { id: "piano", name: "Piano", category: "Sampled", patch: p({ engine: "sampler", sample: "piano", amp: env(0.001, 0.3, 1, 0.8), filter: { cutoff: 12000, q: 0 }, volume: -8.6 }) },
  { id: "keys", name: "Electric Piano", category: "Sampled", patch: p({ engine: "sampler", sample: "keys", amp: env(0.001, 0.3, 1, 0.8), filter: { cutoff: 12000, q: 0 }, volume: -0.7 }) },
  { id: "fmEp", name: "FM Keys", category: "Keys", patch: p({ engine: "fm", wave: "sine", fm: { ratio: 1, index: 4, modWave: "sine", modDecay: 0.9 }, amp: env(0.002, 1.4, 0.25, 0.6), filter: { cutoff: 5000, q: 0 }, chorus: 0.35, volume: -8.7 }) },
  { id: "organ", name: "Organ", category: "Keys", patch: p({ engine: "fm", wave: "sine", fm: { ratio: 2, index: 1.5, modWave: "sine", modDecay: 4 }, amp: env(0.01, 0.1, 1, 0.08), filter: { cutoff: 4000, q: 0 }, lfo: { target: "amp", rate: 6, depth: 0.25 }, volume: -6.6 }) },
  { id: "stab", name: "Chord Stab", category: "Keys", patch: p({ wave: "square", unison: 2, detune: 16, amp: env(0.003, 0.18, 0.08, 0.15), filter: { cutoff: 2200, q: 1, envAmt: 1 }, volume: -9.6 }) },
  // ── Pluck / Bell ──
  { id: "pluck", name: "Pluck", category: "Pluck", patch: p({ wave: "sawtooth", unison: 2, detune: 14, amp: env(0.002, 0.32, 0, 0.25), filter: { cutoff: 900, q: 2, envAmt: 3, env: env(0.001, 0.2, 0, 0.2) }, volume: -6.8 }) },
  { id: "futurePluck", name: "Future Pluck", category: "Pluck", patch: p({ wave: "sawtooth", unison: 4, detune: 30, amp: env(0.002, 0.25, 0, 0.2), filter: { cutoff: 600, q: 4, envAmt: 4, env: env(0.001, 0.15, 0, 0.15) }, chorus: 0.4, volume: -8.2 }) },
  { id: "marimba", name: "Marimba", category: "Sampled", patch: p({ engine: "sampler", sample: "marimba", amp: env(0.001, 0.3, 1, 0.6), filter: { cutoff: 12000, q: 0 }, volume: -1.7 }) },
  { id: "bell", name: "Bell", category: "Bell", patch: p({ engine: "fm", wave: "sine", fm: { ratio: 3.01, index: 10, modWave: "sine", modDecay: 0.5 }, amp: env(0.001, 1.4, 0, 1.4), filter: { cutoff: 9000, q: 0 }, volume: -4.6 }) },
  { id: "glass", name: "Glass", category: "Bell", patch: p({ engine: "fm", wave: "sine", fm: { ratio: 5.01, index: 6, modWave: "sine", modDecay: 1.2 }, amp: env(0.003, 2, 0, 2), filter: { cutoff: 7000, q: 0 }, chorus: 0.4, volume: -6.6 }) },
  { id: "musicBox", name: "Music Box", category: "Bell", patch: p({ engine: "fm", wave: "triangle", fm: { ratio: 7, index: 4, modWave: "sine", modDecay: 0.25 }, amp: env(0.001, 0.8, 0, 0.6), filter: { cutoff: 9000, q: 0 }, volume: -2.7 }) },
];

export const SYNTH_PRESETS: Record<string, SynthPreset> = Object.fromEntries(list.map((x) => [x.id, x]));
export const PRESET_CATEGORIES: PresetCategory[] = ["Bass", "Lead", "Pad", "Keys", "Pluck", "Bell", "Sampled"];

export const clonePatch = (patch: SynthPatch): SynthPatch => JSON.parse(JSON.stringify(patch));

/** The patch for a preset id (falls back to the warm pad). */
export function presetPatch(id: string): SynthPatch {
  return clonePatch((SYNTH_PRESETS[id] ?? SYNTH_PRESETS.pad).patch);
}

/** Which parts of a patch need new audio nodes when they change (everything else updates live). */
export function structureKey(patch: SynthPatch): string {
  return [patch.engine, patch.sample, patch.poly, patch.wave, patch.unison > 1, patch.lfo.target, patch.fm.modWave].join("|");
}

// ─── Random sound design ────────────────────────────────────────────────────

const pickW = <T,>(rng: Rng, items: T[], weights: number[]) => rng.weighted(items, weights);

/**
 * Design a new sound from scratch for a category, within ranges that sound musical.
 * This is the "made with code" part: no samples, just rules.
 */
export function randomPatch(category: Exclude<PresetCategory, "Sampled">, rng: Rng): SynthPatch {
  const r = (a: number, b: number) => rng.range(a, b);
  const wave = (): Wave => pickW(rng, ["sawtooth", "square", "triangle", "sine"], [4, 3, 2, 1]);
  const fm = rng.chance(category === "Bell" ? 0.9 : category === "Keys" ? 0.5 : 0.2);
  const unison = rng.chance(0.55) ? rng.int(2, 5) : 1;
  const base: SynthPatch = {
    ...BASE,
    engine: fm ? "fm" : "analog",
    wave: fm ? pickW(rng, ["sine", "triangle"], [3, 1]) : wave(),
    unison: fm ? 1 : unison,
    detune: unison > 1 ? r(8, 40) : 0,
    fm: { ratio: pickW(rng, [0.5, 1, 2, 3, 3.01, 4, 5.01, 7], [1, 3, 3, 2, 2, 1, 1, 1]), index: r(1, 12), modWave: "sine", modDecay: r(0.15, 1.5) },
    chorus: rng.chance(0.4) ? r(0.15, 0.6) : 0,
    drive: rng.chance(0.3) ? r(0.1, 0.5) : 0,
    lfo: rng.chance(0.25) ? { target: pickW(rng, ["filter", "pitch", "amp"] as LfoTarget[], [3, 1, 1]), rate: r(0.2, 7), depth: r(0.15, 0.7) } : { ...BASE.lfo },
    filter: { ...BASE.filter, env: { ...BASE.filter.env } },
    amp: { ...BASE.amp },
  };
  switch (category) {
    case "Bass":
      return { ...base, poly: false, octave: 0, glide: rng.chance(0.5) ? r(0.03, 0.1) : 0, amp: env(r(0.001, 0.01), r(0.2, 1.2), r(0.3, 0.9), r(0.05, 0.3)),
        filter: { ...base.filter, cutoff: r(150, 900), q: r(0.5, 8), envAmt: r(0.5, 4.5), env: env(0.002, r(0.1, 0.5), r(0.05, 0.5), 0.15) }, volume: -9 };
    case "Lead":
      return { ...base, poly: rng.chance(0.4), glide: rng.chance(0.6) ? r(0.03, 0.12) : 0, amp: env(r(0.002, 0.05), r(0.1, 0.5), r(0.4, 0.9), r(0.1, 0.4)),
        filter: { ...base.filter, cutoff: r(1200, 6000), q: r(0.5, 4), envAmt: r(0, 2.5) }, volume: -12 };
    case "Pad":
      return { ...base, poly: true, unison: Math.max(2, base.unison), detune: r(15, 45), amp: env(r(0.2, 1.2), r(0.4, 1.5), r(0.5, 0.9), r(0.8, 2.5)),
        filter: { ...base.filter, cutoff: r(500, 3000), q: r(0.5, 3), envAmt: r(0, 1.2), env: env(r(0.3, 1.5), 1, 0.6, 1) }, chorus: r(0.2, 0.7), volume: -17 };
    case "Keys":
      return { ...base, poly: true, amp: env(r(0.001, 0.01), r(0.4, 1.6), r(0.1, 0.5), r(0.3, 0.8)),
        filter: { ...base.filter, cutoff: r(1500, 6000), q: r(0.5, 2), envAmt: r(0.5, 2) }, volume: -10 };
    case "Pluck":
      return { ...base, poly: true, amp: env(0.002, r(0.12, 0.45), 0, r(0.1, 0.3)),
        filter: { ...base.filter, cutoff: r(400, 1500), q: r(1, 6), envAmt: r(2, 5), env: env(0.001, r(0.08, 0.3), 0, 0.15) }, volume: -7 };
    case "Bell":
      return { ...base, poly: true, engine: "fm", wave: "sine", amp: env(0.001, r(0.6, 2.5), 0, r(0.6, 2)),
        fm: { ...base.fm, ratio: pickW(rng, [2.01, 3.01, 3.5, 4.2, 5.01, 7.1], [1, 3, 1, 1, 2, 1]), index: r(4, 14), modDecay: r(0.2, 1.4) },
        filter: { ...base.filter, cutoff: 9000, q: 0 }, volume: -6 };
  }
}

// ─── Drum kits ──────────────────────────────────────────────────────────────

export interface DrumPatch {
  kit: string;
  tune: number[]; // semitones per lane
  decay: number[]; // multiplier per lane (0.25..2.5)
  level: number[]; // dB per lane
  drive: number; // 0..1
  crush: number; // 0..1 (bit reduction, lo-fi grit)
}

/** Recipe for one synthesized drum lane. */
export interface DrumRecipe {
  type: "kick" | "snare" | "clap" | "hat" | "metal" | "tom";
  pitch: number; // Hz (kick/tom/snare body) or base freq (metal)
  decay: number; // seconds
  sweep?: number; // kick pitch drop (octaves)
  noise?: number; // snare: noise level 0..1
  tone?: number; // noise filter frequency
}

export interface DrumKitDef { name: string; synth: boolean; lanes?: DrumRecipe[]; drive?: number; crush?: number }

const kick = (pitch: number, decay: number, sweep: number): DrumRecipe => ({ type: "kick", pitch, decay, sweep });
const snare = (pitch: number, decay: number, noise: number, tone: number): DrumRecipe => ({ type: "snare", pitch, decay, noise, tone });
const clap = (decay: number, tone: number): DrumRecipe => ({ type: "clap", pitch: 0, decay, tone });
const hat = (decay: number, tone: number): DrumRecipe => ({ type: "hat", pitch: 0, decay, tone });
const metal = (pitch: number, decay: number): DrumRecipe => ({ type: "metal", pitch, decay });
const tom = (pitch: number, decay: number): DrumRecipe => ({ type: "tom", pitch, decay, sweep: 1.5 });

// Lane order: kick, snare, clap, closed hat, open hat, ride, low tom, mid tom, high tom
export const DRUM_KITS: Record<string, DrumKitDef> = {
  synth808: { name: "808 (synth)", synth: true, lanes: [kick(44, 0.9, 3), snare(190, 0.2, 0.7, 2500), clap(0.16, 1300), hat(0.05, 9000), hat(0.35, 8500), metal(360, 1.1), tom(98, 0.45), tom(131, 0.4), tom(175, 0.35)] },
  synth909: { name: "909 (synth)", synth: true, lanes: [kick(55, 0.45, 4), snare(220, 0.18, 0.85, 4000), clap(0.13, 1500), hat(0.04, 11000), hat(0.28, 10000), metal(420, 1.4), tom(110, 0.3), tom(147, 0.28), tom(196, 0.25)] },
  techno: { name: "Techno (synth)", synth: true, drive: 0.35, lanes: [kick(50, 0.6, 5), snare(180, 0.15, 0.9, 3000), clap(0.2, 1100), hat(0.03, 12000), hat(0.22, 11000), metal(500, 0.9), tom(80, 0.5), tom(100, 0.45), tom(130, 0.4)] },
  lofiSynth: { name: "Lo-fi (synth)", synth: true, crush: 0.55, lanes: [kick(52, 0.35, 2.5), snare(200, 0.22, 0.6, 1800), clap(0.12, 1000), hat(0.05, 6000), hat(0.25, 5500), metal(300, 0.8), tom(100, 0.35), tom(130, 0.3), tom(170, 0.3)] },
  trapHard: { name: "Trap Hard (synth)", synth: true, drive: 0.25, lanes: [kick(48, 1.1, 4), snare(230, 0.16, 0.9, 5000), clap(0.18, 1700), hat(0.035, 12000), hat(0.4, 10500), metal(380, 1), tom(90, 0.5), tom(120, 0.45), tom(160, 0.4)] },
  minimal: { name: "Minimal (synth)", synth: true, lanes: [kick(60, 0.25, 2), snare(300, 0.08, 0.5, 6000), clap(0.08, 2200), hat(0.02, 14000), hat(0.12, 13000), metal(600, 0.5), tom(140, 0.15), tom(180, 0.13), tom(240, 0.12)] },
  hiphop: { name: "Hip Hop (samples)", synth: false },
  electronic: { name: "Electronic (samples)", synth: false },
  analog: { name: "Analog (samples)", synth: false },
  percussion: { name: "Percussion (samples)", synth: false },
};

export function kitPatch(kit: string): DrumPatch {
  const def = DRUM_KITS[kit] ?? DRUM_KITS.synth808;
  return { kit: DRUM_KITS[kit] ? kit : "synth808", tune: Array(9).fill(0), decay: Array(9).fill(1), level: Array(9).fill(0), drive: def.drive ?? 0, crush: def.crush ?? 0 };
}

/** Randomize a drum kit's character (tuning, length, grit) for a fresh sound. */
export function randomDrumPatch(base: DrumPatch, rng: Rng): DrumPatch {
  return {
    ...base,
    tune: base.tune.map((_, i) => Math.round(rng.range(i === 0 ? -5 : -4, i === 0 ? 4 : 5))),
    decay: base.decay.map(() => Math.round(rng.range(0.6, 1.7) * 100) / 100),
    level: base.level.map(() => 0),
    drive: rng.chance(0.4) ? Math.round(rng.range(0.1, 0.5) * 100) / 100 : 0,
    crush: rng.chance(0.25) ? Math.round(rng.range(0.2, 0.7) * 100) / 100 : 0,
  };
}
