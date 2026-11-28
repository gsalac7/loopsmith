import type { Rng } from "../rng";
import type { ChordEvent, MelodySettings, MelodyStyle, Note } from "../types";
import { isBeat, mapFrom44, meterGrid, type Grid } from "../meter";
import { chordAt, chordPcs, nearestChordTone, nearestPitchOfClass, scalePcs, scaleStep, voiceChord } from "../theory";

export const MELODY_STYLES: Record<MelodyStyle, string> = {
  hook: "Catchy hook",
  lead: "Flowing lead",
  arp: "Arpeggio",
  pluck: "Syncopated pluck",
  counter: "Counter-melody",
};

interface Ctx {
  key: number;
  scale: string;
  chords: ChordEvent[];
  bars: number;
  grid: Grid;
  spb: number;
  rng: Rng;
  s: MelodySettings;
}

const clampVel = (v: number) => Math.max(20, Math.min(127, Math.round(v)));

// How likely each 16th position is to get a note (downbeats strongest).
const ONSET_WEIGHTS = [1, 0.15, 0.45, 0.25, 0.75, 0.15, 0.45, 0.3, 0.9, 0.15, 0.45, 0.25, 0.75, 0.2, 0.5, 0.35];
const SYNC_WEIGHTS = [0.8, 0.2, 0.5, 0.7, 0.3, 0.2, 0.7, 0.4, 0.6, 0.2, 0.6, 0.7, 0.3, 0.3, 0.7, 0.4];

function rhythm(ctx: Ctx, length: number, weights: number[], minNotes: number): number[] {
  const density = ctx.s.density;
  const barWeights = mapFrom44(weights, ctx.grid);
  for (let attempt = 0; attempt < 8; attempt++) {
    const out: number[] = [];
    for (let i = 0; i < length; i++) {
      const w = barWeights[i % ctx.spb];
      if (ctx.rng.chance(Math.min(0.95, w * (0.25 + density * 1.1)))) out.push(i);
    }
    if (out.length >= minNotes) return out;
  }
  return ctx.grid.beatStarts.filter((s) => s < length);
}

/** Keep a pitch inside the chosen register by folding octaves. */
function fold(pitch: number, ctx: Ctx): number {
  const lo = ctx.s.octave - Math.round(ctx.s.range / 2);
  const hi = ctx.s.octave + Math.round(ctx.s.range / 2);
  while (pitch > hi) pitch -= 12;
  while (pitch < lo) pitch += 12;
  return pitch;
}

/**
 * A motif is a rhythm plus a contour of scale-step moves. Re-realising the same motif over
 * different chords gives the "same idea, new harmony" effect of real hooks.
 */
interface Motif {
  onsets: number[]; // relative steps
  moves: number[]; // scale-step move before each note
  length: number;
}

function makeMotif(ctx: Ctx, length: number, weights: number[]): Motif {
  const onsets = rhythm(ctx, length, weights, length >= 32 ? 5 : 3);
  const leap = ctx.s.movement;
  const contour = ctx.rng.pick(["arch", "rise", "fall", "wave"]);
  const moves = onsets.map((_, i) => {
    const t = i / Math.max(1, onsets.length - 1);
    const dir = contour === "rise" ? 1 : contour === "fall" ? -1 : contour === "arch" ? (t < 0.5 ? 1 : -1) : i % 2 ? 1 : -1;
    const size = ctx.rng.chance(leap * 0.5) ? ctx.rng.int(2, 4) : ctx.rng.chance(0.25) ? 0 : 1;
    return i === 0 ? 0 : (ctx.rng.chance(0.75) ? dir : -dir) * size;
  });
  return { onsets, moves, length };
}

function realise(ctx: Ctx, motif: Motif, offset: number, startPitch: number, gate: number): Note[] {
  const notes: Note[] = [];
  let pitch = startPitch;
  motif.onsets.forEach((rel, i) => {
    const step = offset + rel;
    const chord = chordAt(ctx.chords, step);
    pitch = scaleStep(pitch, motif.moves[i], ctx.key, ctx.scale);
    // Strong beats land on chord tones so the melody always "fits" the harmony.
    if (chord && (isBeat(ctx.grid, rel) || i === 0)) pitch = nearestChordTone(chord, pitch, ctx);
    pitch = fold(pitch, ctx);
    const next = motif.onsets[i + 1] ?? motif.length;
    const dur = Math.max(1, Math.round((next - rel) * gate));
    notes.push({ pitch, start: step, dur, vel: clampVel((isBeat(ctx.grid, rel) ? 104 : 88) + ctx.rng.int(-8, 8)) });
  });
  return notes;
}

function resolveEnding(notes: Note[], ctx: Ctx): void {
  const last = notes[notes.length - 1];
  if (!last) return;
  const chord = chordAt(ctx.chords, last.start);
  if (!chord) return;
  // End on the root (or third) of the last chord, as long as that note is in the scale.
  const homes = [chord.root, chordPcs(chord)[1]].filter((p) => scalePcs(ctx.key, ctx.scale).includes(p));
  const target = homes.length
    ? nearestPitchOfClass(homes.length > 1 && !ctx.rng.chance(0.6) ? homes[1] : homes[0], last.pitch)
    : nearestChordTone(chord, last.pitch, ctx);
  last.pitch = fold(target, ctx);
}

const styles: Record<MelodyStyle, (ctx: Ctx) => Note[]> = {
  hook(ctx) {
    const motifLen = ctx.spb;
    const a = makeMotif(ctx, motifLen, ONSET_WEIGHTS);
    const b = makeMotif(ctx, motifLen, ONSET_WEIGHTS);
    const notes: Note[] = [];
    const anchor = nearestChordTone(chordAt(ctx.chords, 0) ?? { root: ctx.key, intervals: [0, 4, 7] }, ctx.s.octave, ctx);
    for (let bar = 0; bar < ctx.bars; bar++) {
      // Call & response: A A' A B pattern (every 4th bar answers), repetition controls how strict.
      const isAnswer = bar % 4 === 3 || (bar % 2 === 1 && !ctx.rng.chance(ctx.s.repetition));
      const motif = isAnswer ? b : a;
      notes.push(...realise(ctx, motif, bar * ctx.spb, anchor, 0.85));
    }
    resolveEnding(notes, ctx);
    return notes;
  },

  lead(ctx) {
    const phrase = Math.min(ctx.bars, 2) * ctx.spb;
    const a = makeMotif(ctx, phrase, ONSET_WEIGHTS);
    const b = makeMotif(ctx, phrase, ONSET_WEIGHTS);
    const notes: Note[] = [];
    let pitch = nearestChordTone(chordAt(ctx.chords, 0) ?? { root: ctx.key, intervals: [0, 4, 7] }, ctx.s.octave + 3, ctx);
    for (let off = 0, i = 0; off < ctx.bars * ctx.spb; off += phrase, i++) {
      const motif = i % 2 === 0 || ctx.rng.chance(ctx.s.repetition * 0.6) ? a : b;
      const part = realise(ctx, motif, off, pitch, 1);
      notes.push(...part);
      pitch = part[0]?.pitch ?? pitch;
    }
    resolveEnding(notes, ctx);
    return notes;
  },

  pluck(ctx) {
    const a = makeMotif(ctx, ctx.spb, SYNC_WEIGHTS);
    const notes: Note[] = [];
    const anchor = nearestChordTone(chordAt(ctx.chords, 0) ?? { root: ctx.key, intervals: [0, 4, 7] }, ctx.s.octave, ctx);
    for (let bar = 0; bar < ctx.bars; bar++) {
      const motif = bar % 2 === 1 && !ctx.rng.chance(ctx.s.repetition) ? makeMotif(ctx, ctx.spb, SYNC_WEIGHTS) : a;
      const part = realise(ctx, motif, bar * ctx.spb, anchor, 0.5).map((n) => {
        const c = chordAt(ctx.chords, n.start);
        const pitch = c && ctx.rng.chance(0.7) ? fold(nearestChordTone(c, n.pitch, ctx), ctx) : n.pitch;
        return { ...n, pitch, dur: ctx.rng.chance(0.8) ? 1 : 2 };
      });
      notes.push(...part);
    }
    return notes;
  },

  arp(ctx) {
    const notes: Note[] = [];
    const rate = ctx.s.density > 0.55 ? 1 : 2;
    const pattern = ctx.rng.pick(["up", "down", "updown", "random", "pinky"]);
    const octaves = ctx.s.range >= 20 ? 2 : 1;
    for (const c of ctx.chords) {
      const voicing = voiceChord(c, ctx.s.octave);
      const pool = [...voicing];
      if (octaves === 2) pool.push(...voicing.map((p) => p + 12));
      let order = [...pool];
      if (pattern === "down") order.reverse();
      if (pattern === "updown") order = [...pool, ...pool.slice(1, -1).reverse()];
      if (pattern === "pinky") order = pool.flatMap((p) => [p, pool[pool.length - 1]]).slice(0, -1);
      for (let s = c.start, i = 0; s < c.start + c.dur; s += rate, i++) {
        const pitch = pattern === "random" ? ctx.rng.pick(pool) : order[i % order.length];
        notes.push({ pitch, start: s, dur: rate, vel: clampVel((i % 4 === 0 ? 102 : 84) + ctx.rng.int(-6, 6)) });
      }
    }
    return notes;
  },

  counter(ctx) {
    const notes: Note[] = [];
    let prev = ctx.s.octave;
    for (const c of ctx.chords) {
      // Guide tones (3rd / 7th) with smooth movement — sounds like a string or synth line.
      const pcs = chordPcs(c);
      const guides = pcs.length >= 4 ? [pcs[1], pcs[3]] : [pcs[1], pcs[2]];
      const pitch = fold(guides.map((g) => nearestPitchOfClass(g, prev)).reduce((a, b) => (Math.abs(b - prev) < Math.abs(a - prev) ? b : a)), ctx);
      const split = ctx.s.density > 0.5 && c.dur >= 8;
      if (split) {
        const half = c.dur / 2;
        notes.push({ pitch, start: c.start, dur: half, vel: 90 });
        const second = fold(scaleStep(pitch, ctx.rng.pick([-1, 1]), ctx.key, ctx.scale), ctx);
        notes.push({ pitch: second, start: c.start + half, dur: half, vel: 84 });
        prev = second;
      } else {
        notes.push({ pitch, start: c.start, dur: c.dur, vel: 90 });
        prev = pitch;
      }
    }
    return notes;
  },
};

export function generateMelody(
  key: number, scale: string, chords: ChordEvent[], bars: number, s: MelodySettings, rng: Rng, meter = "4/4",
): Note[] {
  const grid = meterGrid(meter);
  const ctx: Ctx = { key, scale, chords, bars, rng, s, grid, spb: grid.spb };
  const total = bars * ctx.spb;
  return (styles[s.style] ?? styles.hook)(ctx)
    .filter((n) => n.start < total)
    .map((n) => ({ ...n, dur: Math.max(1, Math.min(n.dur, total - n.start)) }));
}
