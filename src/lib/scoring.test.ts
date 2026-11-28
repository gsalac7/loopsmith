import { describe, expect, it } from "vitest";
import { createRng } from "./rng";
import type { Note, Project, TrackKind } from "./types";
import { createDefaultProject, generateBest, inspire, regenerateTrack, scoreTrack } from "./generators/genres";
import { applyCandidate, breed, generateOptions, snapshot } from "./generators/candidates";
import { barRepetition, scoreMelody } from "./generators/scoring";

const KINDS: TrackKind[] = ["drums", "bass", "melody"];

function projectFor(genre: string, seed: number): Project {
  return inspire(createDefaultProject(), genre, createRng(seed));
}

describe("scoring", () => {
  const ctx = { key: 0, scale: "major", bars: 1, chords: [{ start: 0, dur: 16, root: 0, intervals: [0, 4, 7] }] };
  const settings = { style: "hook" as const, octave: 67, density: 0.5, range: 12, movement: 0.3, repetition: 0.5 };
  const n = (pitch: number, start: number, dur = 2): Note => ({ pitch, start, dur, vel: 100 });

  it("prefers chord tones on the beat and a resolved ending", () => {
    const good = [n(64, 0), n(65, 2), n(67, 4), n(69, 6), n(67, 8), n(65, 10), n(64, 12), n(60, 14)];
    const bad = [n(62, 0), n(71, 2), n(65, 4), n(59, 6), n(69, 8), n(61, 10), n(71, 12), n(62, 14)];
    expect(scoreMelody(good, ctx, settings).total).toBeGreaterThan(scoreMelody(bad, ctx, settings).total + 0.15);
  });

  it("rewards leaps that recover by step", () => {
    const recovered = [n(60, 0), n(69, 4), n(67, 8), n(64, 12)];
    const unrecovered = [n(60, 0), n(69, 4), n(76, 8), n(64, 12)];
    expect(scoreMelody(recovered, ctx, settings).metrics["Leap recovery"]).toBe(1);
    expect(scoreMelody(unrecovered, ctx, settings).metrics["Leap recovery"]).toBe(0);
  });

  it("measures bar-to-bar repetition", () => {
    expect(barRepetition([0, 4, 16, 20], 2)).toBe(1);
    expect(barRepetition([0, 4, 18, 22], 2)).toBe(0);
  });
});

describe("generate many, keep the best", () => {
  it("best-of-N beats a single random take on average, for every track and genre", () => {
    // Bass gains less: lock-to-kick and root styles are nearly deterministic by design.
    const margin: Record<string, number> = { drums: 0.02, bass: 0.005, melody: 0.03 };
    for (const kind of KINDS) {
      let single = 0, best = 0, count = 0;
      for (const genre of ["trap", "house", "lofi", "pop", "dnb"]) {
        for (let seed = 1; seed <= 4; seed++) {
          const p = projectFor(genre, seed);
          single += scoreTrack(regenerateTrack(p, kind, seed * 7919), kind).total;
          best += scoreTrack(generateBest(p, kind, createRng(seed)), kind).total;
          count++;
        }
      }
      expect(best / count, kind).toBeGreaterThan(single / count + margin[kind]);
      console.log(`${kind}: single take ${(single / count).toFixed(3)} -> best of N ${(best / count).toFixed(3)}`);
    }
  });

  it("is fast enough to run on every click", () => {
    const p = projectFor("trap", 3);
    const t0 = performance.now();
    for (const kind of KINDS) generateBest(p, kind, createRng(1));
    expect(performance.now() - t0).toBeLessThan(250);
  });

  it("is reproducible", () => {
    const p = projectFor("house", 2);
    expect(generateBest(p, "melody", createRng(5)).tracks.melody.notes).toEqual(generateBest(p, "melody", createRng(5)).tracks.melody.notes);
  });

  it("the kept seed reproduces the kept take (so re-fit to chords works)", () => {
    const p = projectFor("lofi", 4);
    const best = generateBest(p, "bass", createRng(9));
    expect(regenerateTrack(best, "bass", best.tracks.bass.seed).tracks.bass.notes).toEqual(best.tracks.bass.notes);
  });
});

describe("options & breeding", () => {
  it("offers 4 distinct options for every track", () => {
    const p = projectFor("trap", 1);
    for (const kind of [...KINDS, "chords"] as TrackKind[]) {
      const opts = generateOptions(p, kind, createRng(11));
      expect(opts.length, kind).toBe(4);
      const fingerprints = opts.map((o) => JSON.stringify(o.hits ?? o.chords ?? o.notes));
      expect(new Set(fingerprints).size, kind).toBe(4);
    }
  });

  it("options never repeat what you already have", () => {
    const p = projectFor("trap", 6);
    for (const kind of [...KINDS, "chords"] as TrackKind[]) {
      const current = JSON.stringify(snapshot(p, kind).hits ?? snapshot(p, kind).chords ?? snapshot(p, kind).notes);
      for (const o of generateOptions(p, kind, createRng(2))) expect(JSON.stringify(o.hits ?? o.chords ?? o.notes), kind).not.toBe(current);
    }
  });

  it("deterministic styles still get 4 real options (from other styles)", () => {
    const base = projectFor("lofi", 1);
    for (const [kind, style] of [["bass", "root"], ["bass", "followKick"], ["melody", "counter"]] as const) {
      const p: Project = { ...base, tracks: { ...base.tracks, [kind]: { ...base.tracks[kind], settings: { ...base.tracks[kind].settings, style } } } };
      const opts = generateOptions(p, kind, createRng(1));
      expect(opts.length, `${kind}/${style}`).toBe(4);
      expect(new Set(opts.map((o) => JSON.stringify(o.notes))).size).toBe(4);
    }
  });

  it("chord options are different progressions", () => {
    const opts = generateOptions(projectFor("pop", 2), "chords", createRng(3));
    const progs = opts.map((o) => o.chords!.map((c) => `${c.root}${c.intervals.join("")}`).join(" "));
    expect(new Set(progs).size).toBe(4);
  });

  it("breeds children related to, but different from, the parent", () => {
    const p = projectFor("house", 3);
    for (const kind of [...KINDS, "chords"] as TrackKind[]) {
      const parent = snapshot(p, kind);
      const kids = breed(p, kind, parent, createRng(4));
      expect(kids.length, kind).toBe(3);
      for (const k of kids) expect(JSON.stringify(k.hits ?? k.chords ?? k.notes), kind).not.toBe(JSON.stringify(parent.hits ?? parent.chords ?? parent.notes));
    }
  });

  it("applying a snapshot restores the track exactly", () => {
    const p = projectFor("drill", 5);
    for (const kind of [...KINDS, "chords"] as TrackKind[]) {
      const snap = snapshot(p, kind);
      const changed = applyCandidate(p, kind, generateOptions(p, kind, createRng(8))[0]);
      const restored = applyCandidate(changed, kind, snap);
      expect(restored.tracks[kind], kind).toEqual(p.tracks[kind]);
      if (kind === "chords") expect(restored.chords).toEqual(p.chords);
    }
  });
});
