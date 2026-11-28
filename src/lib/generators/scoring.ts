// Musical quality scores used for "generate many, keep the best".
// Every metric is 0..1 (1 = good). A part's score is the weighted average of its metrics.
import type { BassSettings, ChordEvent, DrumHit, DrumSettings, MelodySettings, Note } from "../types";
import { isBeat, meterGrid } from "../meter";
import { chordAt, chordPcs, inScale, pc } from "../theory";
import { DRUM_GENRES, LANE, laneProbabilities } from "./drums";

export interface Score {
  total: number; // 0..1
  metrics: Record<string, number>;
}

export interface ScoreContext {
  key: number;
  scale: string;
  chords: ChordEvent[];
  bars: number;
  meter?: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 1 at the target, falling off linearly to 0 at target ± tolerance. */
const near = (value: number, target: number, tolerance: number) => clamp01(1 - Math.abs(value - target) / tolerance);

function combine(parts: [string, number, number][]): Score {
  let sum = 0, weights = 0;
  const metrics: Record<string, number> = {};
  for (const [name, value, weight] of parts) {
    if (!Number.isFinite(value)) continue;
    metrics[name] = value;
    sum += value * weight;
    weights += weight;
  }
  return { total: weights ? sum / weights : 0, metrics };
}

const sortByStart = (notes: Note[]) => [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch);

/** Highest note per onset, so polyphony doesn't confuse the line metrics. */
function topLine(notes: Note[]): Note[] {
  const byStart = new Map<number, Note>();
  for (const n of notes) {
    const cur = byStart.get(n.start);
    if (!cur || n.pitch > cur.pitch) byStart.set(n.start, n);
  }
  return sortByStart([...byStart.values()]);
}

/** In the scale, or a note of the chord playing at that moment (e.g. a borrowed chord's notes). */
function fits(pitch: number, step: number, ctx: ScoreContext): boolean {
  return inScale(pitch, ctx.key, ctx.scale) || (ctx.chords.length > 0 && isChordTone(pitch, step, ctx.chords));
}

function isChordTone(pitch: number, step: number, chords: ChordEvent[]): boolean {
  const c = chordAt(chords, step);
  return !c || chordPcs(c).includes(pc(pitch));
}

/** Average Jaccard similarity of each bar's onset pattern to bar 1. 1 = every bar has the same rhythm. */
export function barRepetition(steps: number[], bars: number, spb = 16): number {
  if (bars < 2) return 1;
  const barSet = (b: number) => new Set(steps.filter((s) => Math.floor(s / spb) === b).map((s) => s % spb));
  const first = barSet(0);
  let total = 0;
  for (let b = 1; b < bars; b++) {
    const other = barSet(b);
    const union = new Set([...first, ...other]).size;
    const inter = [...first].filter((x) => other.has(x)).length;
    total += union ? inter / union : 1;
  }
  return total / (bars - 1);
}

// ─── Melody ─────────────────────────────────────────────────────────────────

export function scoreMelody(notes: Note[], ctx: ScoreContext, s: MelodySettings, bass: Note[] = []): Score {
  const line = topLine(notes);
  if (line.length < 2) return { total: 0, metrics: {} };
  const pitches = line.map((n) => n.pitch);
  const intervals = pitches.slice(1).map((p, i) => p - pitches[i]);

  // Strong beats on chord tones: the #1 thing that makes a melody "fit".
  const grid = meterGrid(ctx.meter);
  const strong = line.filter((n) => isBeat(grid, n.start));
  const chordFit = strong.length ? strong.filter((n) => isChordTone(n.pitch, n.start, ctx.chords)).length / strong.length : 0.5;

  // Leaps should be followed by a step back the other way (gap-fill), like singable melodies.
  let leaps = 0, recovered = 0;
  intervals.forEach((iv, i) => {
    if (Math.abs(iv) > 4 && i + 1 < intervals.length) {
      leaps++;
      const next = intervals[i + 1];
      if (Math.sign(next) === -Math.sign(iv) && Math.abs(next) <= 4) recovered++;
    }
  });
  const leapRecovery = leaps ? recovered / leaps : 1;

  // Mostly stepwise, with the "Leaps" slider setting how much.
  const stepRatio = intervals.filter((iv) => Math.abs(iv) <= 2).length / intervals.length;
  const motion = s.style === "arp" ? 1 : near(stepRatio, 0.75 - s.movement * 0.35, 0.45);

  // A clear high point (one or two peak notes) gives the line shape.
  const max = Math.max(...pitches);
  const peaks = pitches.filter((p) => p === max).length;
  const span = max - Math.min(...pitches);
  const contour = (peaks <= 2 ? 1 : peaks <= 4 ? 0.6 : 0.2) * near(span, Math.min(s.range, 12), 9);

  // Catchy = the rhythm repeats across bars about as much as the Repetition slider asks.
  const catchy = s.style === "arp" || s.style === "counter" ? 1 : near(barRepetition(line.map((n) => n.start), ctx.bars, grid.spb), 0.35 + s.repetition * 0.55, 0.5);

  // Density close to what the slider asks for.
  const perBar = line.length / ctx.bars;
  const density = s.style === "arp" || s.style === "counter" ? 1 : near(perBar, 2 + s.density * 7, 5);

  // Ending resolves to the root or third of the last chord.
  const last = line[line.length - 1];
  const lastChord = chordAt(ctx.chords, last.start);
  const ending = s.style === "arp" ? 1 : lastChord
    ? [lastChord.root, chordPcs(lastChord)[1]].includes(pc(last.pitch)) ? 1 : chordPcs(lastChord).includes(pc(last.pitch)) ? 0.6 : 0.2
    : 0.5;

  // Not stuck on one note.
  let longestRun = 1, run = 1;
  for (let i = 1; i < pitches.length; i++) {
    run = pitches[i] === pitches[i - 1] ? run + 1 : 1;
    longestRun = Math.max(longestRun, run);
  }
  const variety = s.style === "counter" ? 1 : longestRun <= 3 ? 1 : longestRun <= 5 ? 0.5 : 0.1;

  // Stay in key and in the chosen register.
  const inKey = line.filter((n) => fits(n.pitch, n.start, ctx)).length / line.length;
  const avg = pitches.reduce((a, b) => a + b, 0) / pitches.length;
  const register = near(avg, s.octave, 10);

  // Interplay with the bass: answer it rather than sit on top of it, and stay above it.
  let interplay = NaN;
  if (bass.length) {
    const bassStarts = new Set(bass.map((n) => n.start));
    const offBass = line.filter((n) => !bassStarts.has(n.start)).length / line.length;
    const bassTop = Math.max(...bass.map((n) => n.pitch));
    const clear = line.filter((n) => n.pitch >= bassTop + 5).length / line.length;
    interplay = 0.5 * near(offBass, 0.7, 0.5) + 0.5 * clear;
  }

  return combine([
    ["Chord fit", chordFit, 2],
    ["Leap recovery", leapRecovery, 1.2],
    ["Smooth motion", motion, 1],
    ["Shape", contour, 1],
    ["Catchiness", catchy, 1.4],
    ["Density", density, 0.8],
    ["Resolution", ending, 1],
    ["Variety", variety, 0.6],
    ["In key", inKey, 1],
    ["Register", register, 0.5],
    ["Bass interplay", interplay, 0.8],
  ]);
}

// ─── Bass ───────────────────────────────────────────────────────────────────

const KICK_LOCKED_STYLES = new Set(["followKick", "808", "root", "reggaeton", "funk"]);

export function scoreBass(notes: Note[], ctx: ScoreContext, s: BassSettings, kicks: number[] = []): Score {
  const line = topLine(notes);
  if (line.length === 0) return { total: 0, metrics: {} };

  // The root on each chord change anchors the harmony.
  const changes = ctx.chords.map((c) => c.start);
  const rootOnChange = changes.length
    ? changes.filter((step) => {
        const c = chordAt(ctx.chords, step)!;
        const sounding = line.find((n) => n.start <= step && n.start + n.dur > step);
        return !!sounding && pc(sounding.pitch) === c.root;
      }).length / changes.length
    : 1;

  // Bass and kick hitting together is what makes a low end punch.
  const kickSet = new Set(kicks);
  const lock = kicks.length && KICK_LOCKED_STYLES.has(s.style)
    ? 0.6 * (line.filter((n) => kickSet.has(n.start)).length / line.length) +
      0.4 * (kicks.filter((k) => line.some((n) => n.start === k)).length / kicks.length)
    : NaN;

  // Lead into chord changes by step, fifth or octave.
  let approaches = 0, smooth = 0;
  line.forEach((n, i) => {
    const next = line[i + 1];
    if (!next || !changes.includes(next.start) || next.start === 0) return;
    approaches++;
    const iv = Math.abs(next.pitch - n.pitch);
    if (iv <= 2 || iv === 5 || iv === 7 || iv === 12 || iv === 0) smooth++;
  });
  const voiceLeading = approaches ? smooth / approaches : 1;

  // Bass grooves repeat.
  const groove = near(barRepetition(line.map((n) => n.start), ctx.bars, meterGrid(ctx.meter).spb), s.style === "walking" ? 1 : 0.75, 0.5);
  // Styles whose rhythm is fixed by design (or by the kick) are not judged on density.
  const density = ["pulse", "walking", "followKick", "house", "reggaeton"].includes(s.style) ? 1 : near(line.length / ctx.bars, 2 + s.density * 6, 5);
  const inKey = s.style === "walking" ? 1 : line.filter((n) => fits(n.pitch, n.start, ctx)).length / line.length;

  return combine([
    ["Root on chord", rootOnChange, 2],
    ["Kick lock", lock, 1.5],
    ["Voice leading", voiceLeading, 1],
    ["Groove", groove, 1],
    ["Density", density, 0.6],
    ["In key", inKey, 0.8],
  ]);
}

// ─── Drums ──────────────────────────────────────────────────────────────────

/** Expected hits per bar for a genre at a complexity, mirroring the generator's probabilities. */
function expectedHitsPerBar(s: DrumSettings, meter?: string): number {
  const boost = 0.45 + s.complexity * 1.1;
  let total = 0;
  for (const lane of laneProbabilities(DRUM_GENRES[s.genre], meterGrid(meter))) {
    for (const p of lane) if (p > 0) total += p >= 1 ? 1 : Math.min(0.95, p * boost);
  }
  return total;
}

export function scoreDrums(hits: DrumHit[], ctx: Pick<ScoreContext, "bars" | "meter">, s: DrumSettings): Score {
  if (hits.length === 0) return { total: 0, metrics: {} };
  const grid = meterGrid(ctx.meter);
  const STEPS_PER_BAR = grid.spb;
  const kicks = hits.filter((h) => h.lane === LANE.kick);
  const backbeat = hits.filter((h) => h.lane === LANE.snare || h.lane === LANE.clap);

  const downbeats = Array.from({ length: ctx.bars }, (_, b) => b * STEPS_PER_BAR);
  const anchor = downbeats.filter((d) => kicks.some((k) => k.step === d)).length / ctx.bars;

  // Kick and snare on the same 16th usually sounds like a mistake.
  const backbeatSteps = new Set(backbeat.filter((h) => h.vel > 70).map((h) => h.step));
  const clashes = kicks.filter((k) => backbeatSteps.has(k.step)).length;
  const clarity = kicks.length ? 1 - clashes / kicks.length : 1;

  // No machine-gun kicks (3+ in a row) outside fills.
  let runs = 0;
  const kickSteps = new Set(kicks.map((k) => k.step));
  for (const k of kickSteps) if (kickSteps.has(k + 1) && kickSteps.has(k + 2) && k % STEPS_PER_BAR < STEPS_PER_BAR - 4) runs++;
  const kickFlow = runs === 0 ? 1 : runs === 1 ? 0.5 : 0.1;

  // Some syncopation (kicks off the beat) gives bounce; too much loses the pulse.
  const offbeat = kicks.length ? kicks.filter((k) => !isBeat(grid, k.step)).length / kicks.length : 0;
  const fourOnFloor = s.genre === "house" || s.genre === "techno" || s.genre === "reggaeton";
  const bounce = fourOnFloor ? 1 : near(offbeat, 0.45, 0.45);

  const density = near(hits.length / ctx.bars, expectedHitsPerBar(s, ctx.meter), Math.max(4, expectedHitsPerBar(s, ctx.meter) * 0.5));
  const consistency = near(barRepetition(hits.filter((h) => h.lane <= LANE.clap).map((h) => h.step), ctx.bars, STEPS_PER_BAR), 1 - s.variation * 0.45, 0.45);

  return combine([
    ["Downbeat", anchor, 1.5],
    ["Clarity", clarity, 1],
    ["Kick flow", kickFlow, 0.8],
    ["Bounce", bounce, 1],
    ["Density", density, 0.8],
    ["Consistency", consistency, 1],
  ]);
}

/** Similarity of two parts (0..1) by shared (pitch, start) pairs, used to keep options diverse. */
export function similarity(a: { key: string }[], b: { key: string }[]): number {
  const sa = new Set(a.map((x) => x.key));
  const sb = new Set(b.map((x) => x.key));
  const union = new Set([...sa, ...sb]).size;
  if (union === 0) return 1;
  return [...sa].filter((k) => sb.has(k)).length / union;
}

// ─── Chords ─────────────────────────────────────────────────────────────────

export function scoreChords(chords: ChordEvent[], key: number): Score {
  if (chords.length === 0) return { total: 0, metrics: {} };
  const id = (c: ChordEvent) => `${c.root}:${c.intervals.join(",")}`;
  const distinct = new Set(chords.map(id)).size / Math.min(4, chords.length);
  const home = chords[0].root === key ? 1 : 0.6; // starting on the tonic grounds the key
  const loops = id(chords[chords.length - 1]) !== id(chords[0]) ? 1 : 0.3; // last chord pulls back to the first
  return combine([["Variety", clamp01(distinct), 1], ["Home", home, 0.7], ["Loop pull", loops, 0.7]]);
}
