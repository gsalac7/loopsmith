// Time signatures. Time is always counted in 16th-note steps; a meter says how many steps make a
// bar and how they group into beats (e.g. 7/8 = 2+2+3 eighths = beats of 4, 4 and 6 steps).

export interface Meter {
  id: string;
  name: string; // plain-language name
  desc: string;
  num: number; // time signature numerator
  den: number; // denominator
  beats: number[]; // beat lengths in 16th steps
}

export const METERS: Record<string, Meter> = {
  "4/4": { id: "4/4", name: "Standard", desc: "Almost all pop, hip-hop, trap and EDM", num: 4, den: 4, beats: [4, 4, 4, 4] },
  "3/4": { id: "3/4", name: "Waltz", desc: "ONE-two-three: waltzes, ballads", num: 3, den: 4, beats: [4, 4, 4] },
  "6/8": { id: "6/8", name: "Swaying", desc: "Two rolling beats of three: soul ballads, folk", num: 6, den: 8, beats: [6, 6] },
  "12/8": { id: "12/8", name: "Slow shuffle", desc: "Four beats of three: blues, gospel, afro grooves", num: 12, den: 8, beats: [6, 6, 6, 6] },
  "5/4": { id: "5/4", name: "Odd five", desc: "Hypnotic and unusual (think 'Take Five')", num: 5, den: 4, beats: [4, 4, 4, 4, 4] },
  "7/8": { id: "7/8", name: "Odd seven", desc: "Driving and off-kilter, grouped 2+2+3", num: 7, den: 8, beats: [4, 4, 6] },
};

export const DEFAULT_METER = "4/4";

export interface Grid {
  meter: Meter;
  spb: number; // steps per bar
  beatStarts: number[]; // step offset of each beat within the bar
  /** Strength of each step position within the bar: 1 = downbeat, ~0.8 beat, ~0.45 eighth, ~0.2 sixteenth. */
  weights: number[];
}

const cache = new Map<string, Grid>();

export function meterGrid(id: string | undefined): Grid {
  const key = id && METERS[id] ? id : DEFAULT_METER;
  let g = cache.get(key);
  if (g) return g;
  const meter = METERS[key];
  const beatStarts: number[] = [];
  let pos = 0;
  for (const len of meter.beats) {
    beatStarts.push(pos);
    pos += len;
  }
  const weights: number[] = [];
  meter.beats.forEach((len, i) => {
    for (let j = 0; j < len; j++) {
      if (j === 0) weights.push(i === 0 ? 1 : i === Math.floor(meter.beats.length / 2) && meter.beats.length % 2 === 0 ? 0.9 : 0.75);
      else if (j % 2 === 0) weights.push(0.45); // eighth-note subdivisions
      else weights.push(0.22); // sixteenths
    }
  });
  g = { meter, spb: pos, beatStarts, weights };
  cache.set(key, g);
  return g;
}

export const stepsPerBar = (id: string | undefined) => meterGrid(id).spb;

/** True if the step (anywhere in the loop) starts a beat. */
export function isBeat(grid: Grid, step: number): boolean {
  return grid.beatStarts.includes(((step % grid.spb) + grid.spb) % grid.spb);
}

/** Index of the beat a bar position belongs to, and the offset within that beat. */
export function beatOf(grid: Grid, pos: number): { beat: number; offset: number; len: number } {
  let beat = grid.beatStarts.length - 1;
  while (beat > 0 && grid.beatStarts[beat] > pos) beat--;
  return { beat, offset: pos - grid.beatStarts[beat], len: grid.meter.beats[beat] };
}

/**
 * Re-map a one-bar 4/4 pattern (16 values) onto another meter, beat by beat, so genre grooves
 * keep their character: beat 1 stays beat 1, the backbeat stays on beat 2 (and 4 where it exists),
 * and in compound meters (beats of three eighths) the offbeat feel is spread across the triplet.
 */
export function mapFrom44<T>(pattern: T[], grid: Grid, backbeat = 1): T[] {
  if (grid.meter.id === DEFAULT_METER) return pattern;
  const n = grid.meter.beats.length;
  const sourceBeat = (i: number) => (i < 4 ? i : i % 2 === 0 ? 2 : 3);
  // `backbeat` = the 4/4 beat (0-3) where the snare lives: beat 2 for most genres, beat 3 for
  // half-time trap/drill. Shorter bars put it on their beat 2 so the groove keeps its snare.
  const map = n === 2 ? [0, backbeat] : n === 3 ? (backbeat === 3 ? [0, 1, 3] : [0, backbeat, 3]) : null;
  const out: T[] = [];
  grid.meter.beats.forEach((len, i) => {
    const sb = map ? map[i] : sourceBeat(i);
    for (let j = 0; j < len; j++) {
      // 4-step beat maps 1:1. 6-step beat: 0→0, 1→1, 2→2, 3→3, 4→2 (eighth), 5→3 (sixteenth).
      const src = len === 4 ? j : [0, 1, 2, 3, 2, 3][j] ?? 0;
      out.push(pattern[sb * 4 + src]);
    }
  });
  return out;
}

/** Positions within a bar where something lands "between" beats (the and of each beat). */
export function offbeats(grid: Grid): number[] {
  return grid.meter.beats.map((len, i) => grid.beatStarts[i] + (len === 6 ? 4 : 2));
}

/** Map a list of 4/4 step positions (0..15) onto a meter's bar. */
export function mapPositions(positions16: number[], grid: Grid): number[] {
  if (grid.meter.id === DEFAULT_METER) return positions16;
  const marks = Array.from({ length: 16 }, (_, i) => positions16.includes(i));
  const mapped = mapFrom44(marks, grid);
  const out: number[] = [];
  mapped.forEach((on, i) => on && out.push(i));
  return out;
}

/** All beat starts across a loop of `bars` bars. */
export function beatSteps(grid: Grid, bars: number): number[] {
  const out: number[] = [];
  for (let b = 0; b < bars; b++) for (const s of grid.beatStarts) out.push(b * grid.spb + s);
  return out;
}
