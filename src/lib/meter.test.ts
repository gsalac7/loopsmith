import { describe, expect, it } from "vitest";
import { Midi } from "@tonejs/midi";
import { createRng } from "./rng";
import { isBeat, mapFrom44, meterGrid, METERS } from "./meter";
import { createDefaultProject, generateAll, inspire, GENRES } from "./generators/genres";
import { generateOptions } from "./generators/candidates";
import { totalSteps, type Project } from "./types";
import { chordAt, chordPcs, inScale, pc } from "./theory";
import { projectToMidi } from "./midi";
import { DRUM_GENRES, LANE } from "./generators/drums";

const METER_IDS = Object.keys(METERS);

function inMeter(meter: string, genre = "trap", seed = 1): Project {
  const p = { ...createDefaultProject(), meter };
  return generateAll(inspire(p, genre, createRng(seed)), createRng(seed + 1), false);
}

describe("meters", () => {
  it("grids have the right length and beat grouping", () => {
    expect(meterGrid("4/4").spb).toBe(16);
    expect(meterGrid("3/4").spb).toBe(12);
    expect(meterGrid("6/8").spb).toBe(12);
    expect(meterGrid("12/8").spb).toBe(24);
    expect(meterGrid("5/4").spb).toBe(20);
    expect(meterGrid("7/8").spb).toBe(14);
    expect(meterGrid("7/8").beatStarts).toEqual([0, 4, 8]); // 2+2+3
    expect(meterGrid("6/8").beatStarts).toEqual([0, 6]);
  });

  it("maps 4/4 patterns beat by beat, keeping the backbeat", () => {
    const backbeat = Array.from({ length: 16 }, (_, i) => (i === 4 || i === 12 ? 1 : 0));
    for (const id of METER_IDS) {
      const mapped = mapFrom44(backbeat, meterGrid(id));
      expect(mapped.length, id).toBe(meterGrid(id).spb);
      // Beat 2 of every meter gets the snare.
      expect(mapped[meterGrid(id).beatStarts[1]], id).toBe(1);
    }
  });

  it("genres with a guaranteed snare/clap keep it in every meter", () => {
    const guaranteed = Object.keys(GENRES).filter((g) => {
      const def = DRUM_GENRES[GENRES[g].drums];
      return [def.lanes.snare ?? "", def.lanes.clap ?? ""].some((p) => p.includes("9"));
    });
    expect(guaranteed.length).toBeGreaterThan(8);
    for (const meter of METER_IDS) {
      for (const genre of guaranteed) {
        const p = inMeter(meter, genre, 2);
        const backbeat = p.tracks.drums.hits.filter((h) => h.lane === LANE.snare || h.lane === LANE.clap);
        expect(backbeat.length, `${meter}/${genre}`).toBeGreaterThan(0);
      }
    }
  });

  it("every meter × genre makes a complete, in-bounds loop", () => {
    for (const meter of METER_IDS) {
      for (const genre of Object.keys(GENRES)) {
        const p = inMeter(meter, genre, 3);
        const total = totalSteps(p);
        const grid = meterGrid(meter);
        expect(p.chords.reduce((s, c) => s + c.dur, 0), `${meter}/${genre} chords`).toBe(total);
        for (const h of p.tracks.drums.hits) expect(h.step, `${meter}/${genre}`).toBeLessThan(total);
        for (const k of ["bass", "melody", "chords"] as const) {
          for (const n of p.tracks[k].notes) expect(n.start + n.dur, `${meter}/${genre}/${k}`).toBeLessThanOrEqual(total);
        }
        // Every bar starts with a kick: the groove keeps its anchor in any meter.
        for (let b = 0; b < p.bars; b++) {
          expect(p.tracks.drums.hits.some((h) => h.lane === LANE.kick && h.step === b * grid.spb), `${meter}/${genre} bar ${b + 1}`).toBe(true);
        }
        // Melody notes on beats are chord tones or in the scale.
        for (const n of p.tracks.melody.notes) {
          const c = chordAt(p.chords, n.start);
          expect(inScale(n.pitch, p.key, p.scale) || (!!c && chordPcs(c).includes(pc(n.pitch))), `${meter}/${genre} melody`).toBe(true);
        }
      }
    }
  });

  it("melodies put chord tones on the beats of odd meters too", () => {
    for (const meter of ["7/8", "5/4", "6/8"]) {
      const p = inMeter(meter, "pop", 4);
      const grid = meterGrid(meter);
      const onBeat = p.tracks.melody.notes.filter((n) => isBeat(grid, n.start));
      const fit = onBeat.filter((n) => chordPcs(chordAt(p.chords, n.start)!).includes(pc(n.pitch))).length;
      expect(fit / Math.max(1, onBeat.length), meter).toBeGreaterThan(0.8);
    }
  });

  it("options work in other meters", () => {
    const p = inMeter("6/8", "lofi", 2);
    for (const kind of ["drums", "bass", "melody", "chords"] as const) expect(generateOptions(p, kind, createRng(1)).length, kind).toBe(4);
  });

  it("MIDI export writes the time signature", () => {
    const midi = new Midi(projectToMidi(inMeter("7/8"), ["melody"]));
    expect(midi.header.timeSignatures[0].timeSignature).toEqual([7, 8]);
  });
});
