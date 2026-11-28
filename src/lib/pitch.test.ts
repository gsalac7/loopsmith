import { describe, expect, it } from "vitest";
import { framesToNotes, freqToMidi, yin, type PitchFrame } from "./pitch";
import { inScale } from "./theory";

const SR = 44100;
const sine = (hz: number, n = 2048, harmonics = false) => {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    b[i] = 0.5 * Math.sin(2 * Math.PI * hz * t) + (harmonics ? 0.3 * Math.sin(4 * Math.PI * hz * t) + 0.15 * Math.sin(6 * Math.PI * hz * t) : 0);
  }
  return b;
};

describe("yin pitch detection", () => {
  it("finds the pitch of sung-range tones within a few cents", () => {
    for (const hz of [98, 130.81, 196, 261.63, 329.63, 440, 659.25]) {
      const f = yin(sine(hz, 2048, true), SR)!;
      expect(f, String(hz)).not.toBeNull();
      expect(Math.abs(freqToMidi(f) - freqToMidi(hz)), String(hz)).toBeLessThan(0.1); // < 10 cents
    }
  });

  it("returns null for noise and silence", () => {
    const noise = new Float32Array(2048).map(() => Math.random() * 2 - 1);
    expect(yin(noise, SR)).toBeNull();
    expect(yin(new Float32Array(2048), SR)).toBeNull();
  });
});

describe("hummed pitch track → notes", () => {
  const bpm = 120; // 0.125 s per 16th
  const opts = { bpm, totalSteps: 64, key: 0, scale: "major", register: 72, fitToScale: true };
  /** Build frames for a list of [midi, startStep, steps] with 20 ms frames, slight vibrato and gaps. */
  const frames = (notes: [number | null, number, number][]): PitchFrame[] => {
    const out: PitchFrame[] = [];
    const end = Math.max(...notes.map(([, s, d]) => s + d)) * 0.125 + 0.2;
    for (let t = 0; t < end; t += 0.02) {
      const n = notes.find(([, s, d]) => t >= s * 0.125 + 0.01 && t < (s + d) * 0.125 - 0.03);
      const vib = 0.15 * Math.sin(t * 30);
      out.push(n && n[0] !== null ? { t, midi: n[0] + vib, level: 0.2 } : { t, midi: null, level: 0.002 });
    }
    return out;
  };

  it("recovers notes, timing and lengths", () => {
    // C4 E4 G4 E4 (hummed an octave low) → should land around C5 in the register
    const notes = framesToNotes(frames([[48, 0, 4], [52, 4, 4], [55, 8, 8], [52, 16, 4]]), opts);
    expect(notes.map((n) => n.start)).toEqual([0, 4, 8, 16]);
    expect(notes.map((n) => n.pitch % 12)).toEqual([0, 4, 7, 4]);
    expect(notes[2].dur).toBeGreaterThanOrEqual(7);
    expect(Math.abs(notes[0].pitch - 72)).toBeLessThanOrEqual(12); // moved into the register
  });

  it("splits a legato pitch change without a gap", () => {
    const f: PitchFrame[] = [];
    for (let t = 0; t < 1; t += 0.02) f.push({ t, midi: t < 0.5 ? 60 : 62, level: 0.2 });
    const notes = framesToNotes(f, opts);
    expect(notes.length).toBe(2);
    expect(notes[1].start).toBe(4);
  });

  it("snaps slightly-off singing into the key", () => {
    const notes = framesToNotes(frames([[61.3, 0, 4], [65.7, 4, 4]]), opts); // between notes, sharp/flat
    for (const n of notes) expect(inScale(n.pitch, 0, "major")).toBe(true);
  });

  it("ignores breaths and blips", () => {
    const f = frames([[60, 0, 4], [64, 8, 4]]);
    f.splice(12, 0, { t: 0.5, midi: 80, level: 0.2 }); // one-frame glitch
    const notes = framesToNotes(f, opts);
    expect(notes.length).toBe(2);
  });
});
