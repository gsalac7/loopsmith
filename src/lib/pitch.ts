// Pitch detection (YIN) and turning a hummed pitch track into quantized notes.
import type { Note } from "./types";
import { snapToScale } from "./theory";

/**
 * YIN fundamental-frequency estimator (de Cheveigné & Kawahara, 2002).
 * Returns the frequency in Hz, or null if the frame isn't clearly pitched (silence, breath, noise).
 */
export function yin(buf: Float32Array, sampleRate: number, threshold = 0.12, minHz = 70, maxHz = 1100): number | null {
  const maxLag = Math.min(Math.floor(sampleRate / minHz), Math.floor(buf.length / 2));
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const d = new Float32Array(maxLag + 1);
  // Difference function
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < maxLag; i++) {
      const delta = buf[i] - buf[i + lag];
      sum += delta * delta;
    }
    d[lag] = sum;
  }
  // Cumulative mean normalized difference, then the first dip under the threshold
  let running = 0;
  let tau = -1;
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    running += d[lag];
    cmnd[lag] = running === 0 ? 1 : (d[lag] * lag) / running;
    if (tau < 0 && lag >= minLag && cmnd[lag] < threshold) {
      // walk to the bottom of this dip
      while (lag + 1 <= maxLag) {
        running += d[lag + 1];
        const next = running === 0 ? 1 : (d[lag + 1] * (lag + 1)) / running;
        cmnd[lag + 1] = next;
        if (next < cmnd[lag]) lag++;
        else break;
      }
      tau = lag;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic interpolation for sub-sample accuracy
  const a = cmnd[tau - 1] ?? cmnd[tau], b = cmnd[tau], c = cmnd[tau + 1] ?? cmnd[tau];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  const period = tau + (Number.isFinite(shift) && Math.abs(shift) < 1 ? shift : 0);
  return sampleRate / period;
}

export const freqToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);

export function rms(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

export interface PitchFrame {
  t: number; // seconds from the start of the recorded loop
  midi: number | null; // fractional MIDI pitch, null = unvoiced
  level: number; // RMS
}

export interface HumOptions {
  bpm: number;
  totalSteps: number;
  key: number;
  scale: string;
  /** Centre of the target register (the melody's octave setting). */
  register: number;
  fitToScale: boolean;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Turn a pitch track into notes on the grid:
 *  1. gate out quiet frames, median-smooth the pitch to kill glitches and octave jumps;
 *  2. split into notes at silences and at pitch changes of about a semitone or more;
 *  3. quantize starts/lengths to 16th steps and pitches to the key;
 *  4. move the whole phrase by octaves into the melody's register (humming is usually low).
 */
export function framesToNotes(frames: PitchFrame[], o: HumOptions): Note[] {
  if (frames.length === 0) return [];
  const loud = Math.max(...frames.map((f) => f.level));
  const gate = Math.max(0.006, loud * 0.12);
  const voiced = frames.map((f) => (f.midi !== null && f.level >= gate ? f.midi : null));

  // Median smoothing over voiced neighbours (window 5)
  const smooth = voiced.map((m, i) => {
    if (m === null) return null;
    const win: number[] = [];
    for (let j = i - 2; j <= i + 2; j++) if (voiced[j] != null) win.push(voiced[j] as number);
    return median(win);
  });

  // Segment
  type Seg = { t0: number; t1: number; pitches: number[] };
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  let gap = 0;
  let pending: number[] = []; // frames that disagree with the current note
  const frameDur = frames.length > 1 ? (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1) : 0.02;
  for (let i = 0; i < frames.length; i++) {
    const m = smooth[i];
    const t = frames[i].t;
    if (m === null) {
      if (cur && ++gap >= 2) { segs.push(cur); cur = null; pending = []; }
      continue;
    }
    gap = 0;
    if (!cur) { cur = { t0: t, t1: t + frameDur, pitches: [m] }; continue; }
    const centre = median(cur.pitches.slice(-6));
    if (Math.abs(m - centre) > 0.75) {
      pending.push(m);
      if (pending.length >= 3) {
        // A real pitch change: start a new note where the change began.
        const startT = frames[i - pending.length + 1].t;
        cur.t1 = startT;
        segs.push(cur);
        cur = { t0: startT, t1: t + frameDur, pitches: [...pending] };
        pending = [];
      }
      continue;
    }
    cur.pitches.push(...pending, m);
    pending = [];
    cur.t1 = t + frameDur;
  }
  if (cur) segs.push(cur);

  // Quantize
  const stepSec = 60 / o.bpm / 4;
  const byStart = new Map<number, Note>();
  for (const s of segs) {
    if (s.t1 - s.t0 < 0.07 || s.pitches.length < 3) continue; // too short to be a sung note
    let pitch = Math.round(median(s.pitches));
    if (o.fitToScale) pitch = snapToScale(pitch, o.key, o.scale);
    const start = ((Math.round(s.t0 / stepSec) % o.totalSteps) + o.totalSteps) % o.totalSteps;
    const dur = Math.max(1, Math.min(o.totalSteps - start, Math.round((s.t1 - s.t0) / stepSec)));
    const existing = byStart.get(start);
    if (!existing || dur > existing.dur) byStart.set(start, { pitch, start, dur, vel: 100 });
  }
  const notes = [...byStart.values()].sort((a, b) => a.start - b.start);
  // Trim overlaps so it reads as a single line
  for (let i = 0; i + 1 < notes.length; i++) notes[i].dur = Math.max(1, Math.min(notes[i].dur, notes[i + 1].start - notes[i].start));

  // Octave-shift the phrase into the melody's register
  if (notes.length) {
    const mid = median(notes.map((n) => n.pitch));
    const shift = Math.round((o.register - mid) / 12) * 12;
    for (const n of notes) n.pitch += shift;
  }
  return notes;
}
