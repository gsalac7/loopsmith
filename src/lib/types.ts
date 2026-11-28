// Core data model. Time is measured in 16th-note steps (16 per bar, 4/4).

import { stepsPerBar } from "./meter";
import type { DrumPatch, SynthPatch } from "../audio/patches";
import type { Song } from "./song";

/** Steps per bar in 4/4. Other meters: see meter.ts (stepsPerBar). */
export const STEPS_PER_BAR = 16;

export type TrackKind = "drums" | "bass" | "melody" | "chords";
export const TRACK_KINDS: TrackKind[] = ["drums", "bass", "melody", "chords"];

export interface Note {
  pitch: number; // MIDI note number
  start: number; // step
  dur: number; // steps, >= 1
  vel: number; // 1..127
  slide?: boolean; // glide into this note from the previous one (mono bass)
}

export interface DrumHit {
  lane: number; // index into DRUM_LANES
  step: number;
  vel: number;
  ratchet?: number; // 1..4 hits within the step (trap rolls)
}

export interface ChordEvent {
  start: number;
  dur: number;
  root: number; // pitch class 0..11
  intervals: number[]; // semitones above root, e.g. [0, 3, 7, 10]
}

export type DrumGenre =
  | "trap" | "drill" | "boombap" | "lofi" | "house" | "techno"
  | "dnb" | "afro" | "reggaeton" | "synthwave" | "pop" | "rnb";

export type BassStyle =
  | "followKick" | "808" | "root" | "pulse" | "acid" | "walking" | "funk" | "house" | "reggaeton";

export type MelodyStyle = "hook" | "lead" | "arp" | "pluck" | "counter";

export type ChordRhythm = "sustain" | "pulse" | "stabs" | "offbeat" | "rnb";
export type HarmonicRhythm = "half" | "bar" | "twoBars";
export type ChordExt = "triad" | "7th" | "9th";

export interface DrumSettings {
  genre: DrumGenre;
  complexity: number; // 0..1
  variation: number; // 0..1, how much bars differ from bar 1
  fills: boolean;
}

export interface BassSettings {
  style: BassStyle;
  octave: number; // centre MIDI pitch
  density: number; // 0..1
  slides: number; // 0..1 probability of glides
}

export interface MelodySettings {
  style: MelodyStyle;
  octave: number; // centre MIDI pitch
  density: number; // 0..1
  range: number; // semitones
  movement: number; // 0..1 leapiness
  repetition: number; // 0..1 how much the motif repeats
}

export interface ChordSettings {
  mood: string; // key into MOODS, or "random"
  ext: ChordExt;
  rhythm: ChordRhythm;
  harmonicRhythm: HarmonicRhythm;
  centre: number; // voicing centre pitch
}

export interface TrackBase {
  preset: string;
  volume: number; // 0..1
  mute: boolean;
  solo: boolean;
  locked: boolean; // "Inspire me" leaves locked tracks alone
  reverb: number; // 0..1 send
  pump?: number; // 0..1 sidechain: how much the kick ducks this track
  delay: number; // 0..1 send
  seed: number; // last generation seed, so chord edits can re-fit with the same idea
}

/** `preset` picks a sound; an edited sound is stored as a patch and overrides the preset. */
export interface DrumTrack extends TrackBase { hits: DrumHit[]; settings: DrumSettings; drumPatch?: DrumPatch }
export interface BassTrack extends TrackBase { notes: Note[]; settings: BassSettings; patch?: SynthPatch }
export interface MelodyTrack extends TrackBase { notes: Note[]; settings: MelodySettings; patch?: SynthPatch }
export interface ChordTrack extends TrackBase { notes: Note[]; settings: ChordSettings; patch?: SynthPatch }

export interface Tracks {
  drums: DrumTrack;
  bass: BassTrack;
  melody: MelodyTrack;
  chords: ChordTrack;
}

export type NoteTrackKind = "bass" | "melody" | "chords";

export interface Project {
  version: 1;
  name: string;
  genre: string; // last "Inspire" genre id
  bpm: number;
  swing: number; // 50 (straight) .. 75
  humanize: number; // 0..1 playback timing/velocity looseness
  key: number; // pitch class 0..11
  scale: string; // key into SCALES
  bars: number; // 1 | 2 | 4 | 8
  meter: string; // time signature id, e.g. "4/4", "6/8" (see meter.ts)
  chords: ChordEvent[];
  tracks: Tracks;
  song?: Song; // arrangement of sections (song mode)
}

export const totalSteps = (p: Pick<Project, "bars" | "meter">) => p.bars * stepsPerBar(p.meter);
