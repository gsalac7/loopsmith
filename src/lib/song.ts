// Song mode: an arrangement of sections, each a variation of the main loop. Sections are derived
// from the loop on the fly, so editing the loop updates the whole song.
import type { DrumHit, Note, Project, TrackKind } from "./types";
import { totalSteps } from "./types";
import { createRng } from "./rng";
import { isBeat, meterGrid } from "./meter";
import { nearestPitchOfClass } from "./theory";
import { applyFill, dedupeHits, DRUM_GENRES, LANE } from "./generators/drums";
import { renderChordNotes } from "./generators/chords";

export type SectionType = "intro" | "verse" | "prechorus" | "hook" | "bridge" | "breakdown" | "outro";
export type Variant = "off" | "light" | "full" | "alt";

export interface Section {
  id: string;
  type: SectionType;
  name: string;
  loops: number; // how many times the loop repeats in this section
  parts: Record<TrackKind, Variant>;
  fill: boolean; // drum fill at the end of the section
}

export interface Song {
  sections: Section[];
}

export const SECTION_TYPES: Record<SectionType, { name: string; emoji: string; desc: string; loops: number; fill: boolean; parts: Record<TrackKind, Variant> }> = {
  intro: { name: "Intro", emoji: "🌅", desc: "Sets the mood: soft chords, a hint of the melody", loops: 1, fill: true, parts: { drums: "alt", bass: "off", melody: "light", chords: "light" } },
  verse: { name: "Verse", emoji: "🗣", desc: "Groove with room for vocals: melody steps back", loops: 2, fill: true, parts: { drums: "full", bass: "full", melody: "light", chords: "full" } },
  prechorus: { name: "Build-up", emoji: "📈", desc: "Builds tension before the hook", loops: 1, fill: true, parts: { drums: "light", bass: "light", melody: "full", chords: "alt" } },
  hook: { name: "Hook", emoji: "🔥", desc: "Everything in: the part people remember", loops: 2, fill: true, parts: { drums: "full", bass: "full", melody: "full", chords: "full" } },
  bridge: { name: "Bridge", emoji: "🌉", desc: "A change of scenery before the last hook", loops: 1, fill: true, parts: { drums: "light", bass: "light", melody: "off", chords: "alt" } },
  breakdown: { name: "Breakdown", emoji: "🌊", desc: "Drums drop out, the melody floats on its own", loops: 1, fill: false, parts: { drums: "off", bass: "off", melody: "full", chords: "light" } },
  outro: { name: "Outro", emoji: "🌙", desc: "Winds down to an ending", loops: 1, fill: false, parts: { drums: "light", bass: "light", melody: "light", chords: "light" } },
};

/** What each variant does, per track, in plain words. */
export const VARIANT_LABELS: Record<TrackKind, Record<Variant, string>> = {
  drums: { off: "Off", light: "Kick & snare", full: "Full beat", alt: "Hats only" },
  bass: { off: "Off", light: "Roots only", full: "Full", alt: "Octave up" },
  melody: { off: "Off", light: "Sparse", full: "Full", alt: "Octave up" },
  chords: { off: "Off", light: "Long & soft", full: "Full", alt: "Rhythmic" },
};

let sectionCounter = 0;
export function makeSection(type: SectionType, loops?: number): Section {
  const t = SECTION_TYPES[type];
  return { id: `s${Date.now().toString(36)}${(sectionCounter++).toString(36)}`, type, name: t.name, loops: loops ?? t.loops, parts: { ...t.parts }, fill: t.fill };
}

const EDM = new Set(["house", "techno", "dnb", "synthwave"]);

/** A typical structure for the genre. Long loops (8 bars) get fewer repeats. */
export function autoArrange(p: Project): Section[] {
  const plan: [SectionType, number][] = EDM.has(p.genre)
    ? [["intro", 2], ["prechorus", 1], ["hook", 2], ["breakdown", 1], ["prechorus", 1], ["hook", 2], ["outro", 1]]
    : [["intro", 1], ["verse", 2], ["hook", 2], ["verse", 2], ["hook", 2], ["bridge", 1], ["hook", 2], ["outro", 1]];
  const scale = p.bars >= 8 ? 0.5 : 1;
  return plan.map(([type, loops]) => makeSection(type, Math.max(1, Math.round(loops * scale))));
}

// ─── Deriving a section from the loop ───────────────────────────────────────

const cache = new WeakMap<Project, Map<string, Project>>();

/** The loop as it sounds in a section (and in that section's last repeat, which may get a fill). */
export function sectionProject(p: Project, s: Section, lastLoop: boolean): Project {
  const key = `${JSON.stringify(s.parts)}|${s.fill && lastLoop}|${s.id}`;
  let perProject = cache.get(p);
  if (!perProject) cache.set(p, (perProject = new Map()));
  const hit = perProject.get(key);
  if (hit) return hit;

  const t = p.tracks;
  const grid = meterGrid(p.meter);
  const rng = createRng(hash(s.id));

  // Drums
  let hits: DrumHit[] = t.drums.hits;
  if (s.parts.drums === "off") hits = [];
  else if (s.parts.drums === "light") hits = hits.filter((h) => h.lane === LANE.kick || h.lane === LANE.snare || h.lane === LANE.clap);
  else if (s.parts.drums === "alt") hits = hits.filter((h) => h.lane === LANE.hihat || h.lane === LANE.openhat || h.lane === LANE.ride);
  if (s.fill && lastLoop && s.parts.drums !== "off" && p.bars >= 1) {
    hits = hits.map((h) => ({ ...h }));
    applyFill(hits, DRUM_GENRES[t.drums.settings.genre]?.fill ?? "snare", p.bars, rng, grid.spb);
    hits = dedupeHits(hits);
  }

  // Bass
  let bass: Note[] = t.bass.notes;
  if (s.parts.bass === "off") bass = [];
  else if (s.parts.bass === "light") {
    bass = p.chords.map((c) => ({ pitch: nearestPitchOfClass(c.root, t.bass.settings.octave), start: c.start, dur: Math.max(1, c.dur - 1), vel: 100 }));
  } else if (s.parts.bass === "alt") bass = bass.map((n) => ({ ...n, pitch: Math.min(84, n.pitch + 12) }));

  // Melody
  let melody: Note[] = t.melody.notes;
  if (s.parts.melody === "off") melody = [];
  else if (s.parts.melody === "light") melody = melody.filter((n) => isBeat(grid, n.start)).map((n) => ({ ...n, vel: Math.round(n.vel * 0.9) }));
  else if (s.parts.melody === "alt") melody = melody.map((n) => ({ ...n, pitch: Math.min(108, n.pitch + 12) }));

  // Chords
  let chords: Note[] = t.chords.notes;
  if (s.parts.chords === "off") chords = [];
  else if (s.parts.chords === "light") {
    chords = renderChordNotes(p.chords, { ...t.chords.settings, rhythm: "sustain" }, rng, p.meter).map((n) => ({ ...n, vel: Math.round(n.vel * 0.8) }));
  } else if (s.parts.chords === "alt") {
    const rhythm = t.chords.settings.rhythm === "stabs" ? "pulse" : "stabs";
    chords = renderChordNotes(p.chords, { ...t.chords.settings, rhythm }, rng, p.meter);
  }

  const out: Project = {
    ...p,
    tracks: {
      drums: { ...t.drums, hits },
      bass: { ...t.bass, notes: bass },
      melody: { ...t.melody, notes: melody },
      chords: { ...t.chords, notes: chords },
    },
  };
  perProject.set(key, out);
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ─── Timeline ───────────────────────────────────────────────────────────────

export interface Segment { section: Section; index: number; loop: number; last: boolean; start: number }

/** Every loop repeat in the song, in order, with its start step on the song timeline. */
export function songSegments(p: Project): Segment[] {
  const L = totalSteps(p);
  const out: Segment[] = [];
  let start = 0;
  (p.song?.sections ?? []).forEach((section, index) => {
    for (let loop = 0; loop < section.loops; loop++) {
      out.push({ section, index, loop, last: loop === section.loops - 1, start });
      start += L;
    }
  });
  return out;
}

export const songTotalSteps = (p: Project) => (p.song?.sections ?? []).reduce((n, s) => n + s.loops, 0) * totalSteps(p);

/** Where a song step falls: which repeat of which section, and the step inside the loop. */
export function locate(p: Project, songStep: number): { segment: Segment; step: number } | null {
  const segs = songSegments(p);
  if (!segs.length) return null;
  const L = totalSteps(p);
  const i = Math.min(segs.length - 1, Math.floor(songStep / L));
  return { segment: segs[i], step: songStep - segs[i].start };
}

/** The whole song as one long project (for MIDI export). */
export function flattenSong(p: Project): Project {
  const segs = songSegments(p);
  const L = totalSteps(p);
  const notes: Record<Exclude<TrackKind, "drums">, Note[]> = { bass: [], melody: [], chords: [] };
  const hits: DrumHit[] = [];
  for (const seg of segs) {
    const sp = sectionProject(p, seg.section, seg.last);
    for (const h of sp.tracks.drums.hits) hits.push({ ...h, step: h.step + seg.start });
    for (const k of ["bass", "melody", "chords"] as const) for (const n of sp.tracks[k].notes) notes[k].push({ ...n, start: n.start + seg.start });
  }
  const bars = (segs.length * L) / meterGrid(p.meter).spb;
  return {
    ...p,
    bars,
    tracks: {
      drums: { ...p.tracks.drums, hits },
      bass: { ...p.tracks.bass, notes: notes.bass },
      melody: { ...p.tracks.melody, notes: notes.melody },
      chords: { ...p.tracks.chords, notes: notes.chords },
    },
  };
}

export function songSeconds(p: Project): number {
  return (songTotalSteps(p) * 60) / p.bpm / 4;
}

export const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

