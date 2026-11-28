import { describe, expect, it } from "vitest";
import { createRng } from "./rng";
import { createDefaultProject, inspire } from "./generators/genres";
import { autoArrange, flattenSong, locate, makeSection, sectionProject, songSegments, songTotalSteps } from "./song";
import { totalSteps, type Project } from "./types";
import { LANE } from "./generators/drums";
import { isBeat, meterGrid } from "./meter";
import { projectToMidi } from "./midi";
import { Midi } from "@tonejs/midi";

const base = (genre = "trap"): Project => {
  const p = inspire(createDefaultProject(), genre, createRng(3));
  return { ...p, song: { sections: autoArrange(p) } };
};

describe("song mode", () => {
  it("auto-arranges a full structure", () => {
    const p = base("pop");
    const types = p.song!.sections.map((s) => s.type);
    expect(types[0]).toBe("intro");
    expect(types[types.length - 1]).toBe("outro");
    expect(types.filter((t) => t === "hook").length).toBeGreaterThanOrEqual(2);
    const edm = base("house").song!.sections.map((s) => s.type);
    expect(edm).toContain("breakdown");
  });

  it("variants change what each track plays", () => {
    const p = base();
    const s = makeSection("verse");
    const light = sectionProject(p, { ...s, parts: { drums: "light", bass: "light", melody: "light", chords: "light" }, fill: false }, false);
    expect(light.tracks.drums.hits.every((h) => [LANE.kick, LANE.snare, LANE.clap].includes(h.lane as 0 | 1 | 2))).toBe(true);
    expect(light.tracks.bass.notes.length).toBe(p.chords.length); // one root per chord
    expect(light.tracks.melody.notes.every((n) => isBeat(meterGrid(p.meter), n.start))).toBe(true);
    const off = sectionProject(p, { ...s, parts: { drums: "off", bass: "off", melody: "off", chords: "off" } }, false);
    expect(off.tracks.drums.hits.length + off.tracks.bass.notes.length + off.tracks.melody.notes.length + off.tracks.chords.notes.length).toBe(0);
    const alt = sectionProject(p, { ...s, parts: { drums: "alt", bass: "alt", melody: "alt", chords: "full" } }, false);
    expect(alt.tracks.drums.hits.some((h) => h.lane === LANE.kick)).toBe(false);
    expect(alt.tracks.melody.notes[0].pitch).toBe(p.tracks.melody.notes[0].pitch + 12);
  });

  it("the last repeat of a section gets a fill", () => {
    const p = { ...base(), bars: 2 } as Project;
    const s = makeSection("hook");
    const normal = sectionProject(p, s, false).tracks.drums.hits;
    const last = sectionProject(p, s, true).tracks.drums.hits;
    expect(JSON.stringify(last)).not.toBe(JSON.stringify(normal));
  });

  it("timeline and lookup agree", () => {
    const p = base();
    const segs = songSegments(p);
    expect(segs.length).toBe(p.song!.sections.reduce((n, s) => n + s.loops, 0));
    expect(songTotalSteps(p)).toBe(segs.length * totalSteps(p));
    const mid = segs[3].start + 5;
    expect(locate(p, mid)).toEqual({ segment: segs[3], step: 5 });
  });

  it("flattened song exports as one long MIDI file", () => {
    const p = base();
    const flat = flattenSong(p);
    const midi = new Midi(projectToMidi(flat, ["drums", "bass", "melody", "chords"]));
    const seconds = (songTotalSteps(p) * 60) / p.bpm / 4;
    expect(midi.duration).toBeGreaterThan(seconds * 0.8);
    expect(midi.duration).toBeLessThanOrEqual(seconds + 0.5);
  });

  it("editing the loop updates every section", () => {
    const p = base();
    const s = p.song!.sections.find((x) => x.type === "hook")!;
    const before = sectionProject(p, s, false).tracks.melody.notes.length;
    const edited: Project = { ...p, tracks: { ...p.tracks, melody: { ...p.tracks.melody, notes: [...p.tracks.melody.notes, { pitch: 72, start: 1, dur: 1, vel: 90 }] } } };
    expect(sectionProject(edited, s, false).tracks.melody.notes.length).toBe(before + 1);
  });
});
