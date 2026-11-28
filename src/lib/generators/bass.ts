import type { Rng } from "../rng";
import type { BassSettings, BassStyle, ChordEvent, Note } from "../types";
import { beatSteps, isBeat, mapFrom44, mapPositions, meterGrid, offbeats, type Grid } from "../meter";
import { chordAt, nearestPitchOfClass, scaleStep, snapToScale } from "../theory";

export const BASS_STYLES: Record<BassStyle, string> = {
  followKick: "Lock to kick",
  "808": "808 glide",
  root: "Root notes",
  pulse: "Octave pulse",
  acid: "Acid 303",
  walking: "Walking",
  funk: "Funk",
  house: "House offbeat",
  reggaeton: "Dembow",
};

interface Ctx {
  key: number;
  scale: string;
  chords: ChordEvent[];
  bars: number;
  grid: Grid;
  spb: number;
  kicks: number[];
  rng: Rng;
  s: BassSettings;
}

const clampVel = (v: number) => Math.max(20, Math.min(127, Math.round(v)));

function rootAt(ctx: Ctx, step: number): number {
  const c = chordAt(ctx.chords, step);
  const pitchClass = c ? c.root : ctx.key;
  return nearestPitchOfClass(pitchClass, ctx.s.octave);
}

function fifthAt(ctx: Ctx, step: number): number {
  const c = chordAt(ctx.chords, step);
  const root = rootAt(ctx, step);
  const fifth = c?.intervals.find((i) => i === 7 || i === 6 || i === 8) ?? 7;
  return root + fifth;
}

/** Fill note durations up to the next onset (legato), capped. */
function legato(onsets: number[], total: number, cap: number, gate = 1): { start: number; dur: number }[] {
  const sorted = [...new Set(onsets)].filter((s) => s >= 0 && s < total).sort((a, b) => a - b);
  return sorted.map((start, i) => {
    const next = sorted[i + 1] ?? total;
    return { start, dur: Math.max(1, Math.min(cap, Math.round((next - start) * gate))) };
  });
}

function onsetsFromWeights(weights: number[], density: number, ctx: Ctx, mustHave: number[] = [0]): number[] {
  const out: number[] = [];
  for (let b = 0; b < ctx.bars; b++) {
    mapFrom44(weights, ctx.grid).forEach((w, i) => {
      if (mustHave.includes(i) || ctx.rng.chance(Math.min(0.95, w * (0.35 + density)))) out.push(b * ctx.spb + i);
    });
  }
  return out;
}

const styles: Record<BassStyle, (ctx: Ctx) => Note[]> = {
  root(ctx) {
    const notes: Note[] = [];
    for (const c of ctx.chords) {
      const root = nearestPitchOfClass(c.root, ctx.s.octave);
      if (ctx.s.density > 0.6 && c.dur >= 8) {
        const half = Math.floor(c.dur / 2);
        notes.push({ pitch: root, start: c.start, dur: half - 1, vel: 105 });
        notes.push({ pitch: ctx.rng.chance(0.5) ? root : root + 12, start: c.start + half, dur: c.dur - half - 1, vel: 95 });
      } else {
        notes.push({ pitch: root, start: c.start, dur: Math.max(1, c.dur - 1), vel: 105 });
      }
    }
    return notes;
  },

  followKick(ctx) {
    if (ctx.kicks.length === 0) return styles["808"](ctx);
    return legato(ctx.kicks, ctx.bars * ctx.spb, 8, 0.95).map(({ start, dur }) => {
      const root = rootAt(ctx, start);
      const up = dur <= 2 && ctx.rng.chance(0.3 * (0.5 + ctx.s.density));
      return { pitch: up ? root + 12 : root, start, dur, vel: clampVel(110 + ctx.rng.int(-8, 4)) };
    });
  },

  "808"(ctx) {
    const templates = [[0, 3, 6, 10], [0, 7, 10], [0, 6, 8, 14], [0, 3, 10, 13], [0, 10]];
    const onsets: number[] = [];
    const tpl = ctx.rng.pick(templates);
    for (let b = 0; b < ctx.bars; b++) {
      const bar = ctx.rng.chance(0.25 + ctx.s.density * 0.3) ? ctx.rng.pick(templates) : tpl;
      for (const s of mapPositions(bar, ctx.grid)) onsets.push(b * ctx.spb + s);
    }
    const notes = legato(onsets, ctx.bars * ctx.spb, 12).map(({ start, dur }) => ({
      pitch: rootAt(ctx, start), start, dur, vel: 115,
    })) as Note[];
    // Glides: slide up to the octave, the fifth, or into the next chord root.
    for (let i = 1; i < notes.length; i++) {
      const prev = notes[i - 1];
      if (prev.start + prev.dur >= notes[i].start - 1 && ctx.rng.chance(ctx.s.slides * 0.7)) {
        const target = ctx.rng.pick(["oct", "fifth", "stay"]);
        if (target === "oct") notes[i].pitch = prev.pitch + 12 > ctx.s.octave + 14 ? prev.pitch - 12 : prev.pitch + 12;
        else if (target === "fifth") notes[i].pitch = fifthAt(ctx, notes[i].start);
        prev.dur = notes[i].start - prev.start; // must touch to glide
        notes[i].slide = true;
      }
    }
    return notes;
  },

  pulse(ctx) {
    const notes: Note[] = [];
    const total = ctx.bars * ctx.spb;
    const step = ctx.s.density > 0.75 ? 1 : 2;
    for (let s = 0; s < total; s += step) {
      const root = rootAt(ctx, s);
      const off = (s / step) % 2 === 1;
      const pitch = off && ctx.rng.chance(0.35 + ctx.s.density * 0.4) ? root + 12 : root;
      notes.push({ pitch, start: s, dur: Math.max(1, step - (step > 1 ? 1 : 0)), vel: clampVel((isBeat(ctx.grid, s) ? 112 : 92) + ctx.rng.int(-5, 5)) });
    }
    return notes;
  },

  acid(ctx) {
    const weights = [1, 0.4, 0.6, 0.5, 0.7, 0.4, 0.6, 0.5, 0.9, 0.4, 0.6, 0.5, 0.7, 0.4, 0.6, 0.6];
    const onsets = onsetsFromWeights(weights, ctx.s.density, ctx);
    const total = ctx.bars * ctx.spb;
    const notes: Note[] = [];
    const sorted = [...new Set(onsets)].sort((a, b) => a - b);
    sorted.forEach((start, i) => {
      const root = rootAt(ctx, start);
      const choices = [root, root, root + 12, scaleStep(root, 6, ctx.key, ctx.scale), fifthAt(ctx, start), scaleStep(root, 2, ctx.key, ctx.scale), root - 12 >= 24 ? root - 12 : root];
      const pitch = start % ctx.spb === 0 ? root : ctx.rng.pick(choices);
      const next = sorted[i + 1] ?? total;
      const slide = i > 0 && sorted[i - 1] === start - 1 && ctx.rng.chance(ctx.s.slides * 0.6);
      const accent = ctx.rng.chance(0.3);
      notes.push({ pitch, start, dur: Math.max(1, Math.min(next - start, ctx.rng.chance(0.3) ? 2 : 1)), vel: accent ? 124 : 92, slide });
      if (slide && notes.length > 1) {
        const prev = notes[notes.length - 2];
        prev.dur = start - prev.start;
      }
    });
    return notes;
  },

  walking(ctx) {
    const notes: Note[] = [];
    const total = ctx.bars * ctx.spb;
    let prev = rootAt(ctx, 0);
    const beats = beatSteps(ctx.grid, ctx.bars);
    beats.forEach((s, bi) => {
      const next = beats[bi + 1] ?? total;
      const c = chordAt(ctx.chords, s);
      const isChordStart = !c || c.start === s;
      const nextRoot = rootAt(ctx, next % total);
      const nextIsChange = (chordAt(ctx.chords, next)?.start ?? -1) === next || next >= total;
      let pitch: number;
      if (isChordStart) pitch = rootAt(ctx, s);
      else if (nextIsChange) pitch = ctx.rng.chance(0.5) ? nextRoot + (ctx.rng.chance(0.5) ? 1 : -1) : scaleStep(nextRoot, ctx.rng.pick([-1, 1]), ctx.key, ctx.scale);
      else pitch = ctx.rng.chance(0.5) ? fifthAt(ctx, s) : scaleStep(prev, ctx.rng.pick([-2, -1, 1, 2]), ctx.key, ctx.scale);
      while (pitch > ctx.s.octave + 9) pitch -= 12;
      while (pitch < ctx.s.octave - 9) pitch += 12;
      notes.push({ pitch, start: s, dur: Math.max(1, next - s - 1), vel: clampVel(100 + ctx.rng.int(-8, 6)) });
      prev = pitch;
    });
    return notes;
  },

  funk(ctx) {
    const weights = [1, 0, 0.3, 0.5, 0.2, 0.3, 0.6, 0.35, 0.7, 0, 0.4, 0.5, 0.2, 0.4, 0.6, 0.5];
    const onsets = onsetsFromWeights(weights, ctx.s.density, ctx);
    return legato(onsets, ctx.bars * ctx.spb, 3, 0.7).map(({ start, dur }) => {
      const root = rootAt(ctx, start);
      const ghost = !isBeat(ctx.grid, start) && ctx.rng.chance(0.2);
      const pitch = start % ctx.spb === 0 ? root : ctx.rng.weighted(
        [root, root + 12, fifthAt(ctx, start), snapToScale(root + 10, ctx.key, ctx.scale)], [4, 2.5, 1.5, 1]);
      return { pitch, start, dur: ghost ? 1 : dur, vel: ghost ? 55 : clampVel(105 + ctx.rng.int(-10, 10)) };
    });
  },

  house(ctx) {
    const onsets: number[] = [];
    for (let b = 0; b < ctx.bars; b++) {
      for (const s of offbeats(ctx.grid)) onsets.push(b * ctx.spb + s);
      if (ctx.rng.chance(ctx.s.density * 0.6)) onsets.push(b * ctx.spb + ctx.rng.pick(offbeats(ctx.grid).map((x) => x + 1)));
    }
    return legato(onsets, ctx.bars * ctx.spb, 2).map(({ start, dur }) => {
      const root = rootAt(ctx, start);
      return { pitch: ctx.rng.chance(0.25) ? root + 12 : root, start, dur, vel: clampVel(108 + ctx.rng.int(-6, 6)) };
    });
  },

  reggaeton(ctx) {
    const onsets: number[] = [];
    for (let b = 0; b < ctx.bars; b++) for (const s of mapPositions([0, 3, 8, 11], ctx.grid)) onsets.push(b * ctx.spb + s);
    return legato(onsets, ctx.bars * ctx.spb, 3, 0.9).map(({ start, dur }) => {
      const root = rootAt(ctx, start);
      return { pitch: !isBeat(ctx.grid, start) && ctx.rng.chance(0.4) ? fifthAt(ctx, start) : root, start, dur, vel: 110 };
    });
  },
};

export function generateBass(
  key: number, scale: string, chords: ChordEvent[], bars: number, kicks: number[], s: BassSettings, rng: Rng, meter = "4/4",
): Note[] {
  const grid = meterGrid(meter);
  const ctx: Ctx = { key, scale, chords, bars, kicks, rng, s, grid, spb: grid.spb };
  const total = bars * ctx.spb;
  return (styles[s.style] ?? styles.root)(ctx)
    .filter((n) => n.start < total)
    .map((n) => ({ ...n, dur: Math.max(1, Math.min(n.dur, total - n.start)), pitch: Math.max(12, Math.min(84, n.pitch)) }));
}
