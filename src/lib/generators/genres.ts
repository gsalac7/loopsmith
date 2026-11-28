import type { Rng } from "../rng";
import { createRng } from "../rng";
import type {
  BassStyle, ChordExt, ChordRhythm, DrumGenre, HarmonicRhythm, MelodyStyle, Project, TrackKind,
} from "../types";
import { generateDrums, kickSteps } from "./drums";
import { generateBass } from "./bass";
import { generateMelody } from "./melody";
import { generateProgression, renderChordNotes } from "./chords";
import { scoreBass, scoreChords, scoreDrums, scoreMelody, type Score } from "./scoring";

export interface GenrePreset {
  name: string;
  emoji: string;
  bpm: [number, number];
  swing: number;
  scales: string[];
  moods: string[];
  ext: ChordExt[];
  drums: DrumGenre;
  bass: BassStyle[];
  melody: MelodyStyle[];
  chordRhythm: ChordRhythm[];
  harmonicRhythm: HarmonicRhythm;
  sounds: { drums: string; bass: string; melody: string[]; chords: string[] };
  bassOctave: number;
  pump?: number; // sidechain amount for bass/chords (EDM styles)
}

export const GENRES: Record<string, GenrePreset> = {
  trap: {
    name: "Trap", emoji: "🔥", bpm: [130, 150], swing: 50, scales: ["minor", "harmonicMinor", "phrygian"],
    moods: ["trap", "epic", "sad"], ext: ["triad"], drums: "trap", bass: ["808", "followKick"],
    melody: ["hook", "pluck"], chordRhythm: ["sustain"], harmonicRhythm: "bar",
    sounds: { drums: "synth808", bass: "808", melody: ["bell", "marimba", "pluck"], chords: ["pad", "strings"] }, bassOctave: 36,
  },
  drill: {
    name: "UK Drill", emoji: "🧊", bpm: [138, 144], swing: 50, scales: ["harmonicMinor", "minor"],
    moods: ["drill", "andalusian", "sad"], ext: ["triad"], drums: "drill", bass: ["808"],
    melody: ["hook", "counter"], chordRhythm: ["sustain"], harmonicRhythm: "bar",
    sounds: { drums: "synth808", bass: "808", melody: ["bell", "strings"], chords: ["strings", "pad"] }, bassOctave: 36,
  },
  lofi: {
    name: "Lo-fi Hip Hop", emoji: "🌙", bpm: [70, 88], swing: 62, scales: ["dorian", "minor", "major"],
    moods: ["lofi", "jazzy", "dreamy"], ext: ["7th", "9th"], drums: "lofi", bass: ["root", "walking", "followKick"],
    melody: ["counter", "hook"], chordRhythm: ["rnb", "sustain"], harmonicRhythm: "bar",
    sounds: { drums: "hiphop", bass: "sub", melody: ["keys", "piano"], chords: ["keys", "piano"] }, bassOctave: 40,
  },
  boombap: {
    name: "Boom Bap", emoji: "📼", bpm: [86, 96], swing: 58, scales: ["minor", "dorian"],
    moods: ["sad", "lofi", "hypnotic"], ext: ["7th", "triad"], drums: "boombap", bass: ["followKick", "root"],
    melody: ["hook", "counter"], chordRhythm: ["stabs", "sustain"], harmonicRhythm: "bar",
    sounds: { drums: "hiphop", bass: "sub", melody: ["piano", "keys"], chords: ["piano", "keys"] }, bassOctave: 40,
  },
  house: {
    name: "House", emoji: "🪩", pump: 0.55, bpm: [120, 126], swing: 54, scales: ["minor", "dorian", "major"],
    moods: ["nostalgic", "sad", "jazzy", "hypnotic"], ext: ["7th", "9th"], drums: "house", bass: ["house", "pulse"],
    melody: ["pluck", "arp"], chordRhythm: ["offbeat", "stabs"], harmonicRhythm: "bar",
    sounds: { drums: "electronic", bass: "pluckBass", melody: ["pluck", "bell"], chords: ["stab", "keys"] }, bassOctave: 40,
  },
  techno: {
    name: "Techno", emoji: "⚙️", pump: 0.45, bpm: [126, 134], swing: 50, scales: ["minor", "phrygian"],
    moods: ["hypnotic", "trap"], ext: ["triad"], drums: "techno", bass: ["acid", "pulse"],
    melody: ["arp", "pluck"], chordRhythm: ["sustain", "offbeat"], harmonicRhythm: "twoBars",
    sounds: { drums: "analog", bass: "acid", melody: ["pluck", "square"], chords: ["pad", "stab"] }, bassOctave: 38,
  },
  dnb: {
    name: "Drum & Bass", emoji: "⚡", pump: 0.3, bpm: [170, 176], swing: 50, scales: ["minor", "dorian"],
    moods: ["epic", "sad", "hypnotic"], ext: ["7th", "triad"], drums: "dnb", bass: ["root", "followKick"],
    melody: ["lead", "arp"], chordRhythm: ["sustain"], harmonicRhythm: "bar",
    sounds: { drums: "electronic", bass: "reese", melody: ["saw", "pluck"], chords: ["pad", "strings"] }, bassOctave: 38,
  },
  afro: {
    name: "Afrobeats", emoji: "🌴", pump: 0.15, bpm: [100, 112], swing: 55, scales: ["major", "dorian", "mixolydian"],
    moods: ["pop", "nostalgic", "royal"], ext: ["7th", "triad"], drums: "afro", bass: ["funk", "followKick"],
    melody: ["pluck", "hook"], chordRhythm: ["rnb", "stabs"], harmonicRhythm: "bar",
    sounds: { drums: "percussion", bass: "sub", melody: ["marimba", "pluck"], chords: ["keys", "stab"] }, bassOctave: 40,
  },
  reggaeton: {
    name: "Reggaeton", emoji: "💃", pump: 0.2, bpm: [90, 98], swing: 50, scales: ["minor", "harmonicMinor"],
    moods: ["sad", "nostalgic", "andalusian"], ext: ["triad"], drums: "reggaeton", bass: ["reggaeton"],
    melody: ["pluck", "hook"], chordRhythm: ["stabs", "sustain"], harmonicRhythm: "bar",
    sounds: { drums: "electronic", bass: "808", melody: ["pluck", "bell"], chords: ["stab", "pad"] }, bassOctave: 38,
  },
  synthwave: {
    name: "Synthwave", emoji: "🌆", pump: 0.4, bpm: [95, 115], swing: 50, scales: ["minor"],
    moods: ["epic", "sad", "nostalgic"], ext: ["triad", "7th"], drums: "synthwave", bass: ["pulse"],
    melody: ["lead", "arp"], chordRhythm: ["sustain"], harmonicRhythm: "bar",
    sounds: { drums: "analog", bass: "pluckBass", melody: ["saw", "square"], chords: ["pad"] }, bassOctave: 38,
  },
  rnb: {
    name: "R&B", emoji: "🌹", bpm: [68, 84], swing: 56, scales: ["major", "dorian", "minor"],
    moods: ["jazzy", "royal", "dreamy", "lofi"], ext: ["7th", "9th"], drums: "rnb", bass: ["root", "followKick"],
    melody: ["counter", "lead"], chordRhythm: ["rnb", "sustain"], harmonicRhythm: "bar",
    sounds: { drums: "hiphop", bass: "sub", melody: ["keys", "bell"], chords: ["keys", "pad"] }, bassOctave: 38,
  },
  pop: {
    name: "Pop", emoji: "⭐", pump: 0.25, bpm: [100, 124], swing: 50, scales: ["major"],
    moods: ["pop", "nostalgic", "rock", "royal"], ext: ["triad"], drums: "pop", bass: ["pulse", "root"],
    melody: ["hook", "lead"], chordRhythm: ["pulse", "sustain"], harmonicRhythm: "bar",
    sounds: { drums: "electronic", bass: "pluckBass", melody: ["piano", "pluck"], chords: ["piano", "pad"] }, bassOctave: 40,
  },
};

const MELODY_OCTAVE: Record<string, number> = { bell: 79, marimba: 74, pluck: 74, keys: 72, piano: 72, strings: 74, saw: 72, square: 76 };

export function createDefaultProject(): Project {
  const p: Project = {
    version: 1,
    name: "Untitled idea",
    genre: "trap",
    bpm: 140,
    swing: 50,
    humanize: 0.15,
    key: 9, // A
    scale: "minor",
    bars: 4,
    meter: "4/4",
    chords: [],
    tracks: {
      drums: { preset: "synth808", volume: 0.8, mute: false, solo: false, locked: false, reverb: 0.05, delay: 0, seed: 1, hits: [], settings: { genre: "trap", complexity: 0.5, variation: 0.3, fills: true } },
      bass: { preset: "808", volume: 0.75, mute: false, solo: false, locked: false, reverb: 0, delay: 0, seed: 2, notes: [], settings: { style: "808", octave: 36, density: 0.5, slides: 0.5 } },
      melody: { preset: "bell", volume: 0.6, mute: false, solo: false, locked: false, reverb: 0.3, delay: 0.25, seed: 3, notes: [], settings: { style: "hook", octave: 76, density: 0.5, range: 14, movement: 0.4, repetition: 0.6 } },
      chords: { preset: "pad", volume: 0.5, mute: false, solo: false, locked: false, reverb: 0.4, delay: 0, seed: 4, notes: [], settings: { mood: "trap", ext: "triad", rhythm: "sustain", harmonicRhythm: "bar", centre: 62 } },
    },
  };
  return generateAll(p, createRng(20261128), false);
}

/** Regenerate one track from its settings and seed. Chords also regenerate the progression. */
export function regenerateTrack(p: Project, kind: TrackKind, seed: number): Project {
  const rng = createRng(seed);
  const t = p.tracks;
  switch (kind) {
    case "drums":
      return { ...p, tracks: { ...t, drums: { ...t.drums, seed, hits: generateDrums(t.drums.settings, p.bars, rng, p.meter) } } };
    case "bass":
      return { ...p, tracks: { ...t, bass: { ...t.bass, seed, notes: generateBass(p.key, p.scale, p.chords, p.bars, kickSteps(t.drums.hits), t.bass.settings, rng, p.meter) } } };
    case "melody":
      return { ...p, tracks: { ...t, melody: { ...t.melody, seed, notes: generateMelody(p.key, p.scale, p.chords, p.bars, t.melody.settings, rng, p.meter) } } };
    case "chords": {
      const chords = generateProgression(p.key, p.scale, p.bars, t.chords.settings, rng, p.meter);
      return { ...p, chords, tracks: { ...t, chords: { ...t.chords, seed, notes: renderChordNotes(chords, t.chords.settings, rng, p.meter) } } };
    }
  }
}

/** Re-render chord notes from the (possibly hand-edited) chord events, keeping the progression. */
export function rerenderChordNotes(p: Project): Project {
  const t = p.tracks;
  return { ...p, tracks: { ...t, chords: { ...t.chords, notes: renderChordNotes(p.chords, t.chords.settings, createRng(t.chords.seed), p.meter) } } };
}

/**
 * "Inspire me": pick a genre's tempo, key, sounds and styles, then generate every unlocked track.
 * Chords go first because bass and melody follow them; drums go before bass for "lock to kick".
 */
export function inspire(p: Project, genreId: string, rng: Rng): Project {
  const g = GENRES[genreId] ?? GENRES.trap;
  const melodyPreset = rng.pick(g.sounds.melody);
  let next: Project = { ...p, genre: genreId, name: `${g.name} idea` };
  const anyLockedMusical = p.tracks.chords.locked || p.tracks.bass.locked || p.tracks.melody.locked;
  if (!anyLockedMusical) {
    next.bpm = rng.int(g.bpm[0], g.bpm[1]);
    next.key = rng.int(0, 11);
    next.scale = rng.pick(g.scales);
  }
  if (!p.tracks.drums.locked) next.swing = g.swing;
  const t = next.tracks;
  const pump = g.pump ?? 0;
  next.tracks = {
    drums: t.drums.locked ? t.drums : { ...t.drums, preset: g.sounds.drums, drumPatch: undefined, settings: { ...t.drums.settings, genre: g.drums } },
    bass: t.bass.locked ? t.bass : { ...t.bass, preset: g.sounds.bass, patch: undefined, pump: pump * 0.8, settings: { ...t.bass.settings, style: rng.pick(g.bass), octave: g.bassOctave } },
    melody: t.melody.locked ? t.melody : {
      ...t.melody, preset: melodyPreset, patch: undefined, pump: pump * 0.4,
      settings: { ...t.melody.settings, style: rng.pick(g.melody), octave: MELODY_OCTAVE[melodyPreset] ?? 74, density: rng.range(0.35, 0.7) },
    },
    chords: t.chords.locked ? t.chords : {
      ...t.chords, preset: rng.pick(g.sounds.chords), patch: undefined, pump,
      settings: { ...t.chords.settings, mood: rng.pick(g.moods), ext: rng.pick(g.ext), rhythm: rng.pick(g.chordRhythm), harmonicRhythm: g.harmonicRhythm },
    },
  };
  return generateAll(next, rng, true);
}

export function generateAll(p: Project, rng: Rng, respectLocks: boolean): Project {
  let next = p;
  for (const kind of ["chords", "drums", "bass", "melody"] as TrackKind[]) {
    if (respectLocks && next.tracks[kind].locked) continue;
    next = generateBest(next, kind, rng);
  }
  return next;
}

// ─── Generate many, keep the best ───────────────────────────────────────────

/** How many candidates to try per Generate. Each takes well under a millisecond. */
export const TRIES: Record<TrackKind, number> = { drums: 32, bass: 40, melody: 60, chords: 12 };

/** Score a track in the context of the rest of the project (chords, kick, bass). */
export function scoreTrack(p: Project, kind: TrackKind): Score {
  const ctx = { key: p.key, scale: p.scale, chords: p.chords, bars: p.bars, meter: p.meter };
  const t = p.tracks;
  switch (kind) {
    case "drums": return scoreDrums(t.drums.hits, ctx, t.drums.settings);
    case "bass": return scoreBass(t.bass.notes, ctx, t.bass.settings, kickSteps(t.drums.hits));
    case "melody": return scoreMelody(t.melody.notes, ctx, t.melody.settings, t.bass.notes);
    case "chords": return scoreChords(p.chords, p.key);
  }
}

/** Generate `tries` candidates with different seeds and return the project with the best one. */
export function generateBest(p: Project, kind: TrackKind, rng: Rng, tries = TRIES[kind]): Project {
  // A fixed chord mood always gives the same progression, so one try is enough.
  const n = kind === "chords" && p.tracks.chords.settings.mood !== "random" ? 1 : tries;
  let best = p;
  let bestScore = -Infinity;
  for (let i = 0; i < n; i++) {
    const cand = regenerateTrack(p, kind, rng.int(1, 2 ** 31 - 1));
    const s = scoreTrack(cand, kind).total;
    if (s > bestScore) {
      best = cand;
      bestScore = s;
    }
  }
  return best;
}
