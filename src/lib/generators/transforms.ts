// Edits you can apply to any part: variations, humanize, transpose, etc. All pure functions.
import type { Rng } from "../rng";
import type { ChordEvent, DrumHit, Note } from "../types";

import { chordAt, nearestChordTone, scaleStep, snapToScale } from "../theory";
import { dedupeHits, DRUM_LANES, LANE } from "./drums";
import { isBeat, meterGrid } from "../meter";

const clampVel = (v: number) => Math.max(20, Math.min(127, Math.round(v)));
const clampPitch = (p: number) => Math.max(0, Math.min(127, p));

/** Rotate everything by `steps` around the loop. */
export function shiftNotes(notes: Note[], steps: number, total: number): Note[] {
  return notes.map((n) => ({ ...n, start: (((n.start + steps) % total) + total) % total }))
    .map((n) => ({ ...n, dur: Math.min(n.dur, total - n.start) }));
}

export function shiftHits(hits: DrumHit[], steps: number, total: number): DrumHit[] {
  return hits.map((h) => ({ ...h, step: (((h.step + steps) % total) + total) % total }));
}

export function transpose(notes: Note[], semis: number): Note[] {
  return notes.map((n) => ({ ...n, pitch: clampPitch(n.pitch + semis) }));
}

export function transposeInScale(notes: Note[], degrees: number, key: number, scale: string): Note[] {
  return notes.map((n) => ({ ...n, pitch: scaleStep(n.pitch, degrees, key, scale) }));
}

export function fitToScale(notes: Note[], key: number, scale: string): Note[] {
  return notes.map((n) => ({ ...n, pitch: snapToScale(n.pitch, key, scale) }));
}

export function reverse(notes: Note[], total: number): Note[] {
  return notes.map((n) => ({ ...n, start: Math.max(0, total - n.start - n.dur) }));
}

/** Mirror pitches around the middle of the part, then fit back into the scale. */
export function invert(notes: Note[], key: number, scale: string): Note[] {
  if (notes.length === 0) return notes;
  const pitches = notes.map((n) => n.pitch);
  const axis = (Math.min(...pitches) + Math.max(...pitches)) / 2;
  return notes.map((n) => ({ ...n, pitch: snapToScale(Math.round(2 * axis - n.pitch), key, scale) }));
}

export function doubleTime(notes: Note[], total: number): Note[] {
  const half = notes.filter((n) => n.start < total).map((n) => ({ ...n, start: Math.floor(n.start / 2), dur: Math.max(1, Math.round(n.dur / 2)) }));
  const out = [...half, ...half.map((n) => ({ ...n, start: n.start + total / 2 }))];
  return out.filter((n) => n.start < total);
}

export function halfTime(notes: Note[], total: number): Note[] {
  return notes.map((n) => ({ ...n, start: n.start * 2, dur: n.dur * 2 })).filter((n) => n.start < total)
    .map((n) => ({ ...n, dur: Math.min(n.dur, total - n.start) }));
}

export function humanizeNotes(notes: Note[], rng: Rng, amount = 0.5): Note[] {
  return notes.map((n) => ({ ...n, vel: clampVel(n.vel + rng.int(-1, 1) * Math.round(rng.range(4, 18) * amount)) }));
}

export function humanizeHits(hits: DrumHit[], rng: Rng, amount = 0.5): DrumHit[] {
  return hits.map((h) => ({ ...h, vel: clampVel(h.vel + rng.int(-1, 1) * Math.round(rng.range(4, 20) * amount)) }));
}

/** Copy bar 1 across all bars. */
export function repeatFirstBar<T extends { start?: number; step?: number }>(items: T[], bars: number, STEPS_PER_BAR = 16): T[] {
  const getStart = (x: T) => (x.start ?? x.step) as number;
  const first = items.filter((x) => getStart(x) < STEPS_PER_BAR);
  const out: T[] = [];
  for (let b = 0; b < bars; b++) {
    for (const x of first) {
      const s = getStart(x) + b * STEPS_PER_BAR;
      out.push("start" in x ? { ...x, start: s } : { ...x, step: s });
    }
  }
  return out;
}

/**
 * "Variation": keeps the rhythm and feel, nudges some pitches, adds/drops a few notes.
 * Strong-beat notes are snapped to chord tones so the variation still fits the chords.
 */
export function mutateNotes(
  notes: Note[], amount: number, key: number, scale: string, chords: ChordEvent[], total: number, rng: Rng, meter = "4/4",
): Note[] {
  const grid = meterGrid(meter);
  let out = notes.map((n) => {
    if (!rng.chance(amount)) return n;
    let pitch = scaleStep(n.pitch, rng.pick([-2, -1, 1, 2]), key, scale);
    const c = chordAt(chords, n.start);
    if (c && isBeat(grid, n.start)) pitch = nearestChordTone(c, pitch, { key, scale });
    return { ...n, pitch };
  });
  // Drop a few
  out = out.filter((n) => isBeat(grid, n.start) || !rng.chance(amount * 0.25));
  // Add a few passing notes in gaps
  const adds = Math.round(notes.length * amount * 0.25);
  for (let i = 0; i < adds && out.length > 0; i++) {
    const src = rng.pick(out);
    const start = src.start + src.dur;
    if (start >= total || out.some((n) => n.start <= start && n.start + n.dur > start)) continue;
    out.push({ pitch: scaleStep(src.pitch, rng.pick([-1, 1]), key, scale), start, dur: 1, vel: clampVel(src.vel - 10) });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function mutateHits(hits: DrumHit[], amount: number, total: number, rng: Rng, meter = "4/4"): DrumHit[] {
  const grid = meterGrid(meter);
  const out = hits.filter((h) => {
    const pos = h.step % grid.spb;
    const backbone = (h.lane === LANE.kick && pos === 0) || ((h.lane === LANE.snare || h.lane === LANE.clap) && isBeat(grid, h.step) && pos !== 0);
    return backbone || !rng.chance(amount * 0.35);
  });
  const adds = Math.max(1, Math.round(amount * 8));
  for (let i = 0; i < adds; i++) {
    const lane = rng.weighted([LANE.kick, LANE.snare, LANE.hihat, LANE.openhat, LANE.tomMid], [3, 1.5, 3, 1, 0.5]);
    const step = rng.int(0, total - 1);
    const vel = lane === LANE.snare ? rng.int(45, 70) : rng.int(70, 105); // snare adds are ghost notes
    out.push({ lane, step, vel, ...(lane === LANE.hihat && rng.chance(0.2) ? { ratchet: rng.pick([2, 3]) } : {}) });
  }
  return dedupeHits(out).filter((h) => h.lane < DRUM_LANES.length);
}
