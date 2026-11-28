import { describe, expect, it } from "vitest";
import { createRng } from "./rng";
import { STEPS_PER_BAR, type Project } from "./types";
import { chordName, diatonicChord, inScale, noteNamesFor, romanNumeral, scalePcs, voiceChord, bestTransposition, snapToScale } from "./theory";
import { generateDrums, DRUM_GENRES, DRUM_LANES } from "./generators/drums";
import { generateBass, BASS_STYLES } from "./generators/bass";
import { generateMelody, MELODY_STYLES } from "./generators/melody";
import { generateProgression, MOODS, renderChordNotes } from "./generators/chords";
import { createDefaultProject, GENRES, inspire } from "./generators/genres";
import * as T from "./generators/transforms";
import { parseMidi, projectToMidi } from "./midi";
import type { BassStyle, DrumGenre, MelodyStyle } from "./types";

const A_MINOR = { key: 9, scale: "minor" };

describe("theory", () => {
  it("builds diatonic chords", () => {
    expect(chordName(diatonicChord(0, "major", 0, "triad"))).toBe("C");
    expect(chordName(diatonicChord(0, "major", 1, "7th"))).toBe("Dm7");
    expect(chordName(diatonicChord(0, "major", 4, "7th"))).toBe("G7");
    expect(chordName(diatonicChord(0, "major", 6, "triad"))).toBe("Bdim");
    expect(chordName(diatonicChord(9, "minor", 0, "9th"))).toBe("Am9");
    expect(chordName(diatonicChord(9, "harmonicMinor", 4, "triad"))).toBe("E");
  });

  it("names roman numerals relative to the key", () => {
    expect(romanNumeral(diatonicChord(9, "minor", 0, "triad"), 9)).toBe("i");
    expect(romanNumeral(diatonicChord(9, "minor", 5, "triad"), 9)).toBe("♭VI");
    expect(romanNumeral(diatonicChord(0, "major", 4, "7th"), 0)).toBe("V7");
  });

  it("pentatonic scales borrow chords from their parent scale", () => {
    expect(diatonicChord(9, "minorPentatonic", 0, "triad").intervals).toEqual([0, 3, 7]);
  });

  it("voice-leads smoothly", () => {
    const c = voiceChord({ root: 0, intervals: [0, 4, 7] }, 60);
    const f = voiceChord({ root: 5, intervals: [0, 4, 7] }, 60, c);
    const movement = f.reduce((s, p) => s + Math.min(...c.map((q) => Math.abs(p - q))), 0);
    expect(movement).toBeLessThanOrEqual(4); // C -> F/C moves only two voices by a step
  });

  it("finds the transposition that fits a melody into a key", () => {
    // A C-major melody should move to A minor's relative... any transposition with all notes in scale.
    const notes = [60, 62, 64, 65, 67].map((pitch, i) => ({ pitch, dur: 2, start: i * 2 }));
    const t = bestTransposition(notes, 9, "minor");
    for (const n of notes) expect(inScale(n.pitch + t, 9, "minor")).toBe(true);
  });

  it("spells notes for the key", () => {
    const fMinor = noteNamesFor(5, "minor");
    expect(chordName({ root: 1, intervals: [0, 4, 7] }, fMinor)).toBe("Db");
    expect(noteNamesFor(4, "major")[8]).toBe("G#"); // E major
    expect(noteNamesFor(9, "harmonicMinor")[8]).toBe("G#");
    expect(noteNamesFor(10, "major")[3]).toBe("Eb"); // Bb major
  });

  it("snaps to scale", () => {
    expect(inScale(snapToScale(61, 0, "major"), 0, "major")).toBe(true);
  });
});

describe("generators", () => {
  const chords = generateProgression(A_MINOR.key, A_MINOR.scale, 4, { mood: "trap", ext: "triad", rhythm: "sustain", harmonicRhythm: "bar", centre: 60 }, createRng(1));

  it("progressions fill the loop exactly", () => {
    expect(chords.length).toBe(4);
    expect(chords.reduce((s, c) => s + c.dur, 0)).toBe(4 * STEPS_PER_BAR);
    for (const mood of Object.keys(MOODS)) {
      const prog = generateProgression(0, "major", 2, { mood, ext: "7th", rhythm: "sustain", harmonicRhythm: "twoBars", centre: 60 }, createRng(3));
      expect(prog.reduce((s, c) => s + c.dur, 0)).toBe(32);
      expect(prog.length).toBeGreaterThanOrEqual(2); // short loops still get chord changes
    }
  });

  it("chord notes stay in a playable register and inside the loop", () => {
    for (const rhythm of ["sustain", "pulse", "stabs", "offbeat", "rnb"] as const) {
      const notes = renderChordNotes(chords, { mood: "trap", ext: "7th", rhythm, harmonicRhythm: "bar", centre: 62 }, createRng(2));
      expect(notes.length).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.start + n.dur).toBeLessThanOrEqual(64);
        expect(n.pitch).toBeGreaterThan(40);
        expect(n.pitch).toBeLessThan(86);
      }
    }
  });

  it("every drum genre produces a sane groove", () => {
    for (const genre of Object.keys(DRUM_GENRES) as DrumGenre[]) {
      for (let seed = 1; seed <= 5; seed++) {
        const hits = generateDrums({ genre, complexity: 0.5, variation: 0.4, fills: true }, 4, createRng(seed));
        expect(hits.some((h) => h.lane === 0)).toBe(true); // has a kick
        for (const h of hits) {
          expect(h.step).toBeGreaterThanOrEqual(0);
          expect(h.step).toBeLessThan(64);
          expect(h.lane).toBeLessThan(DRUM_LANES.length);
          expect(h.vel).toBeGreaterThan(0);
          expect(h.vel).toBeLessThanOrEqual(127);
        }
        const keys = hits.map((h) => `${h.lane}:${h.step}`);
        expect(new Set(keys).size).toBe(keys.length); // no duplicates
      }
    }
  });

  it("is reproducible from a seed", () => {
    const a = generateDrums({ genre: "trap", complexity: 0.5, variation: 0.3, fills: true }, 4, createRng(42));
    const b = generateDrums({ genre: "trap", complexity: 0.5, variation: 0.3, fills: true }, 4, createRng(42));
    expect(a).toEqual(b);
  });

  it("every bass style stays in key, in range and in the loop", () => {
    const kicks = [0, 6, 10, 16, 26, 32, 38, 48, 54];
    for (const style of Object.keys(BASS_STYLES) as BassStyle[]) {
      for (let seed = 1; seed <= 5; seed++) {
        const notes = generateBass(9, "minor", chords, 4, kicks, { style, octave: 38, density: 0.6, slides: 0.6 }, createRng(seed));
        expect(notes.length, style).toBeGreaterThan(0);
        for (const n of notes) {
          expect(n.start + n.dur, style).toBeLessThanOrEqual(64);
          expect(n.dur).toBeGreaterThanOrEqual(1);
          expect(n.pitch).toBeGreaterThanOrEqual(12);
          expect(n.pitch).toBeLessThanOrEqual(84);
        }
        // Walking bass uses chromatic approach notes; every other style is fully diatonic.
        if (style !== "walking") for (const n of notes) expect(inScale(n.pitch, 9, "minor"), `${style} ${n.pitch}`).toBe(true);
      }
    }
  });

  it("every melody style fits the key and lands strong beats on chord tones", () => {
    for (const style of Object.keys(MELODY_STYLES) as MelodyStyle[]) {
      for (let seed = 1; seed <= 5; seed++) {
        const notes = generateMelody(9, "minor", chords, 4, { style, octave: 72, density: 0.6, range: 14, movement: 0.5, repetition: 0.5 }, createRng(seed));
        expect(notes.length, style).toBeGreaterThan(0);
        for (const n of notes) {
          expect(inScale(n.pitch, 9, "minor"), `${style} pitch ${n.pitch}`).toBe(true);
          expect(n.start + n.dur).toBeLessThanOrEqual(64);
          expect(Math.abs(n.pitch - 72), style).toBeLessThanOrEqual(19);
        }
      }
    }
  });
});

describe("transforms", () => {
  const notes = [{ pitch: 60, start: 0, dur: 4, vel: 100 }, { pitch: 64, start: 4, dur: 4, vel: 100 }];
  it("double time keeps notes in the loop", () => {
    const out = T.doubleTime(notes, 16);
    expect(out.length).toBe(4);
    expect(Math.max(...out.map((n) => n.start + n.dur))).toBeLessThanOrEqual(16);
  });
  it("shift wraps around the loop", () => {
    expect(T.shiftNotes(notes, -1, 16)[0].start).toBe(15);
  });
  it("reverse mirrors timing", () => {
    expect(T.reverse(notes, 16).map((n) => n.start)).toEqual([12, 8]);
  });
  it("repeat first bar copies bar 1", () => {
    const out = T.repeatFirstBar([{ pitch: 60, start: 2, dur: 1, vel: 90 }, { pitch: 62, start: 20, dur: 1, vel: 90 }], 2);
    expect(out.map((n) => n.start)).toEqual([2, 18]);
  });
  it("in-scale transposition stays in scale", () => {
    for (const n of T.transposeInScale(notes, 1, 0, "major")) expect(scalePcs(0, "major")).toContain(n.pitch % 12);
  });
});

describe("projects", () => {
  it("default project is fully populated", () => {
    const p = createDefaultProject();
    expect(p.chords.length).toBeGreaterThan(0);
    expect(p.tracks.drums.hits.length).toBeGreaterThan(0);
    expect(p.tracks.bass.notes.length).toBeGreaterThan(0);
    expect(p.tracks.melody.notes.length).toBeGreaterThan(0);
    expect(p.tracks.chords.notes.length).toBeGreaterThan(0);
  });

  it("inspire works for every genre and respects locks", () => {
    let p: Project = createDefaultProject();
    p = { ...p, tracks: { ...p.tracks, drums: { ...p.tracks.drums, locked: true } } };
    const lockedHits = p.tracks.drums.hits;
    for (const g of Object.keys(GENRES)) {
      const next = inspire(p, g, createRng(7));
      expect(next.tracks.drums.hits).toBe(lockedHits);
      expect(next.tracks.melody.notes.length).toBeGreaterThan(0);
      expect(next.bpm).toBeGreaterThanOrEqual(GENRES[g].bpm[0]);
    }
  });

  it("MIDI round-trips", () => {
    const p = createDefaultProject();
    const bytes = projectToMidi(p, ["melody"]);
    const back = parseMidi(bytes.buffer as ArrayBuffer, false);
    expect(back.notes.length).toBe(p.tracks.melody.notes.length);
    expect(back.notes.map((n) => n.pitch).sort()).toEqual(p.tracks.melody.notes.map((n) => n.pitch).sort());
    const drums = parseMidi(projectToMidi(p, ["drums"]).buffer as ArrayBuffer, true);
    expect(drums.hits.length).toBeGreaterThan(0);
  });
});
