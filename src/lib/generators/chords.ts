import type { Rng } from "../rng";
import type { ChordEvent, ChordRhythm, ChordSettings, HarmonicRhythm, Note } from "../types";
import { mapFrom44, meterGrid } from "../meter";
import { diatonicChord, scaleDef, voiceChord } from "../theory";

/** Progressions as 0-based scale degrees. */
export const MOODS: Record<string, { name: string; family: "major" | "minor"; degrees: number[]; ext?: ChordSettings["ext"] }> = {
  pop: { name: "Pop Anthem (I–V–vi–IV)", family: "major", degrees: [0, 4, 5, 3] },
  nostalgic: { name: "Nostalgic (vi–IV–I–V)", family: "major", degrees: [5, 3, 0, 4] },
  royal: { name: "Royal Road (IV–V–iii–vi)", family: "major", degrees: [3, 4, 2, 5], ext: "7th" },
  jazzy: { name: "Jazzy (ii–V–I–vi)", family: "major", degrees: [1, 4, 0, 5], ext: "7th" },
  dreamy: { name: "Dreamy (I–iii–vi–IV)", family: "major", degrees: [0, 2, 5, 3], ext: "9th" },
  rock: { name: "Bright (I–IV–V–IV)", family: "major", degrees: [0, 3, 4, 3] },
  epic: { name: "Epic (i–VI–III–VII)", family: "minor", degrees: [0, 5, 2, 6] },
  trap: { name: "Dark Trap (i–VI–iv–v)", family: "minor", degrees: [0, 5, 3, 4] },
  sad: { name: "Sad (i–iv–VI–v)", family: "minor", degrees: [0, 3, 5, 4] },
  drill: { name: "Drill (i–i–VI–v)", family: "minor", degrees: [0, 0, 5, 4] },
  lofi: { name: "Lo-fi (ii–v–i–VI)", family: "minor", degrees: [1, 4, 0, 5], ext: "7th" },
  andalusian: { name: "Andalusian (i–VII–VI–v)", family: "minor", degrees: [0, 6, 5, 4] },
  hypnotic: { name: "Hypnotic (i–VII)", family: "minor", degrees: [0, 6, 0, 6] },
  random: { name: "Surprise me", family: "major", degrees: [] },
};

// Functional-harmony transitions for "Surprise me" (degree -> likely next degrees).
const NEXT: Record<number, [number[], number[]]> = {
  0: [[3, 4, 5, 1, 2], [3, 3, 2, 2, 1]],
  1: [[4, 6, 3], [5, 1, 2]],
  2: [[5, 3, 1], [3, 3, 1]],
  3: [[4, 0, 1, 6, 5], [4, 3, 2, 1, 2]],
  4: [[0, 5, 3], [5, 3, 1]],
  5: [[3, 1, 4, 2], [4, 3, 2, 1]],
  6: [[0, 5, 2], [4, 2, 2]],
};

export function progressionDegrees(mood: string, rng: Rng, family: "major" | "minor"): number[] {
  const m = MOODS[mood];
  if (m && m.degrees.length) return m.degrees;
  const start = family === "minor" ? 0 : rng.pick([0, 0, 5]);
  const out = [start];
  while (out.length < 4) {
    const [opts, w] = NEXT[out[out.length - 1]];
    out.push(rng.weighted(opts, w));
  }
  return out;
}

export function chordStepLength(h: HarmonicRhythm, spb = 16): number {
  return h === "half" ? Math.ceil(spb / 2) : h === "twoBars" ? spb * 2 : spb;
}

export function generateProgression(
  key: number, scale: string, bars: number, settings: ChordSettings, rng: Rng, meter = "4/4",
): ChordEvent[] {
  const family = scaleDef(scale).family;
  const degrees = progressionDegrees(settings.mood, rng, family);
  const spb = meterGrid(meter).spb;
  const total = bars * spb;
  // Short loops can't fit a slow harmonic rhythm; fall back to faster changes.
  let len = chordStepLength(settings.harmonicRhythm, spb);
  while (len > spb / 2 && total / len < Math.min(2, degrees.length)) len = Math.ceil(len / 2);
  const events: ChordEvent[] = [];
  for (let start = 0, i = 0; start < total; start += len, i++) {
    const d = degrees[i % degrees.length];
    const moodFamily = MOODS[settings.mood]?.degrees.length ? MOODS[settings.mood].family : undefined;
    const { root, intervals } = diatonicChord(key, scale, d, settings.ext, moodFamily);
    events.push({ start, dur: Math.min(len, total - start), root, intervals });
  }
  return events;
}

// One-bar rhythm templates: [offset, duration] pairs.
const RHYTHMS: Record<ChordRhythm, [number, number][]> = {
  sustain: [[0, 16]],
  pulse: [[0, 3], [4, 3], [8, 3], [12, 3]],
  stabs: [[0, 2], [3, 2], [6, 2], [10, 2], [12, 3]],
  offbeat: [[2, 2], [6, 2], [10, 2], [14, 2]],
  rnb: [[0, 6], [7, 3], [10, 6]],
};

export const CHORD_RHYTHM_NAMES: Record<ChordRhythm, string> = {
  sustain: "Sustained", pulse: "Quarter pulse", stabs: "Syncopated stabs", offbeat: "Offbeat (house)", rnb: "R&B bounce",
};

/** The one-bar rhythm for a meter: the 4/4 template mapped beat by beat (sustain fills the bar). */
function chordPattern(rhythm: ChordRhythm, grid: ReturnType<typeof meterGrid>): [number, number][] {
  if (rhythm === "sustain") return [[0, grid.spb]];
  const durs = Array.from({ length: 16 }, () => 0);
  for (const [off, dur] of RHYTHMS[rhythm] ?? RHYTHMS.sustain) durs[off] = dur;
  const out: [number, number][] = [];
  mapFrom44(durs, grid).forEach((d, i) => d > 0 && out.push([i, d]));
  return out;
}

/** Turn chord events into playable notes using a voicing + rhythm. */
export function renderChordNotes(chords: ChordEvent[], settings: ChordSettings, rng: Rng, meter = "4/4"): Note[] {
  const notes: Note[] = [];
  let prev: number[] | undefined;
  const grid = meterGrid(meter);
  const STEPS_PER_BAR = grid.spb;
  const pattern = chordPattern(settings.rhythm, grid);
  for (const c of chords) {
    const voicing = voiceChord(c, settings.centre, prev);
    prev = voicing;
    const end = c.start + c.dur;
    // Repeat the bar pattern across the chord's span.
    for (let barStart = c.start - (c.start % STEPS_PER_BAR); barStart < end; barStart += STEPS_PER_BAR) {
      for (const [off, dur] of pattern) {
        const s = barStart + off;
        if (s < c.start || s >= end) continue;
        const d = Math.max(1, Math.min(dur, end - s));
        const accent = off === 0 ? 8 : 0;
        for (const pitch of voicing) {
          notes.push({ pitch, start: s, dur: d, vel: clampVel(88 + accent + rng.int(-6, 6)) });
        }
      }
    }
    // Sustained chords whose span starts mid-bar still need a hit.
    if (!notes.some((n) => n.start >= c.start && n.start < end)) {
      for (const pitch of voicing) notes.push({ pitch, start: c.start, dur: c.dur, vel: 90 });
    }
  }
  return notes;
}

const clampVel = (v: number) => Math.max(20, Math.min(127, Math.round(v)));
