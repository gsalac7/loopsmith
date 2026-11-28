// Music theory helpers: scales, diatonic chords, naming, voicing, fitting.
import type { ChordEvent, ChordExt, Note } from "./types";

export const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export const pc = (pitch: number) => ((pitch % 12) + 12) % 12;
export const noteName = (pitch: number, names: string[] = NOTE_NAMES) => `${names[pc(pitch)]}${Math.floor(pitch / 12) - 1}`;
export const isBlackKey = (pitch: number) => [1, 3, 6, 8, 10].includes(pc(pitch));

export interface ScaleDef {
  name: string;
  vibe: string; // plain-language name for people who don't know theory
  desc: string; // what it sounds like / where it's used
  intervals: number[];
  family: "major" | "minor";
  /** Scale used to build chords when this scale has fewer than 7 notes. */
  chordParent?: string;
}

export const SCALES: Record<string, ScaleDef> = {
  minor: { name: "Minor", vibe: "Dark & emotional", desc: "The go-to for trap, drill, R&B and most beats", intervals: [0, 2, 3, 5, 7, 8, 10], family: "minor" },
  major: { name: "Major", vibe: "Happy & bright", desc: "Pop, feel-good, uplifting", intervals: [0, 2, 4, 5, 7, 9, 11], family: "major" },
  harmonicMinor: { name: "Harmonic Minor", vibe: "Dramatic & exotic", desc: "Minor with a spicy twist: drill, dark trap, reggaeton", intervals: [0, 2, 3, 5, 7, 8, 11], family: "minor" },
  dorian: { name: "Dorian", vibe: "Smooth & soulful", desc: "Minor but warmer: lo-fi, house, neo-soul", intervals: [0, 2, 3, 5, 7, 9, 10], family: "minor" },
  phrygian: { name: "Phrygian", vibe: "Tense & mysterious", desc: "Dark, Middle-Eastern flavor: techno, hard trap", intervals: [0, 1, 3, 5, 7, 8, 10], family: "minor" },
  lydian: { name: "Lydian", vibe: "Dreamy & floating", desc: "Bright with a magical edge: film, ambient", intervals: [0, 2, 4, 6, 7, 9, 11], family: "major" },
  mixolydian: { name: "Mixolydian", vibe: "Bluesy & confident", desc: "Major with attitude: funk, afrobeats, rock", intervals: [0, 2, 4, 5, 7, 9, 10], family: "major" },
  majorPentatonic: { name: "Major Pentatonic", vibe: "Simple & sunny", desc: "Only 5 notes, can't go wrong: catchy hooks", intervals: [0, 2, 4, 7, 9], family: "major", chordParent: "major" },
  minorPentatonic: { name: "Minor Pentatonic", vibe: "Simple & moody", desc: "Only 5 notes, can't go wrong: hip-hop hooks", intervals: [0, 3, 5, 7, 10], family: "minor", chordParent: "minor" },
  blues: { name: "Blues", vibe: "Gritty & bluesy", desc: "Minor pentatonic plus the 'blue' note", intervals: [0, 3, 5, 6, 7, 10], family: "minor", chordParent: "minor" },
};

export const scaleDef = (scale: string) => SCALES[scale] ?? SCALES.minor;

/**
 * Note names spelled for the key, the way a musician would write them: F minor gets Db/Eb/Ab/Bb,
 * E major gets C#/D#/F#/G#. Picks the spelling where each scale note has its own letter.
 */
export function noteNamesFor(key: number, scale: string): string[] {
  const def = scaleDef(scale);
  const parent = def.chordParent ? scaleDef(def.chordParent) : def;
  const pcs = parent.intervals.map((i) => pc(key + i));
  const distinct = (names: string[]) => new Set(pcs.map((p) => names[p][0])).size === pcs.length;
  const accidentals = (names: string[]) => pcs.filter((p) => names[p].length > 1).length;
  const sharpOk = distinct(SHARPS);
  const flatOk = distinct(FLATS);
  if (sharpOk && !flatOk) return SHARPS;
  if (flatOk && !sharpOk) return FLATS;
  const s = accidentals(SHARPS), f = accidentals(FLATS);
  return f < s ? FLATS : s < f ? SHARPS : NOTE_NAMES;
}

export function scalePcs(key: number, scale: string): number[] {
  return scaleDef(scale).intervals.map((i) => pc(key + i));
}

export function inScale(pitch: number, key: number, scale: string): boolean {
  return scalePcs(key, scale).includes(pc(pitch));
}

/** All scale pitches within [lo, hi], ascending. */
export function scalePitches(key: number, scale: string, lo: number, hi: number): number[] {
  const pcs = scalePcs(key, scale);
  const out: number[] = [];
  for (let p = lo; p <= hi; p++) if (pcs.includes(pc(p))) out.push(p);
  return out;
}

/** Move `steps` scale degrees from `pitch` (pitch is snapped into the scale first). */
export function scaleStep(pitch: number, steps: number, key: number, scale: string): number {
  const all = scalePitches(key, scale, 0, 127);
  let idx = nearestIndex(all, pitch);
  idx = Math.max(0, Math.min(all.length - 1, idx + steps));
  return all[idx];
}

/** Nearest in-scale pitch (ties go down). */
export function snapToScale(pitch: number, key: number, scale: string): number {
  if (inScale(pitch, key, scale)) return pitch;
  for (let d = 1; d < 7; d++) {
    if (inScale(pitch - d, key, scale)) return pitch - d;
    if (inScale(pitch + d, key, scale)) return pitch + d;
  }
  return pitch;
}

function nearestIndex(sorted: number[], value: number): number {
  let best = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i] - value) < Math.abs(sorted[best] - value)) best = i;
  }
  return best;
}

/** Pick the pitch of a given pitch class closest to `target`. */
export function nearestPitchOfClass(pitchClass: number, target: number): number {
  const base = target - pc(target) + pc(pitchClass);
  const options = [base - 12, base, base + 12];
  return options.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
}

// ─── Chords ──────────────────────────────────────────────────────────────────

/** Chord on a scale degree (0-based), stacked in thirds from the scale's notes. */
function stackedChord(key: number, scale: string, degree: number, ext: ChordExt): { root: number; intervals: number[] } {
  const def = scaleDef(scale);
  const parent = def.chordParent ? scaleDef(def.chordParent) : def;
  const iv = parent.intervals;
  const n = iv.length;
  const d = ((degree % n) + n) % n;
  const tones = ext === "triad" ? 3 : ext === "7th" ? 4 : 5;
  const rootOffset = iv[d];
  const intervals: number[] = [];
  for (let t = 0; t < tones; t++) {
    const idx = d + t * 2;
    const semis = iv[idx % n] + 12 * Math.floor(idx / n) - rootOffset;
    intervals.push(semis);
  }
  return { root: pc(key + rootOffset), intervals };
}

const isUnstable = (c: { intervals: number[] }) =>
  (c.intervals[1] === 3 && c.intervals[2] === 6) || (c.intervals[1] === 4 && c.intervals[2] === 8); // dim / aug triad

/**
 * The chord on a scale degree, built the way producers actually use modes: plain major/minor
 * chords plus each mode's one "color" chord (Dorian's bright IV, Phrygian's dark ♭II, harmonic
 * minor's major V). A diminished or augmented chord the mode would accidentally produce is swapped
 * for the plain major/minor chord on that degree. Moods from the other family (a "sad" minor
 * progression in a major key) borrow from the parallel key, as the mood name promises.
 */
export function diatonicChord(
  key: number, scale: string, degree: number, ext: ChordExt, family?: "major" | "minor",
): { root: number; intervals: number[] } {
  const def = scaleDef(scale);
  const base = (family ?? def.family) === "major" ? "major" : "minor";
  if (family && family !== def.family) return stackedChord(key, base, degree, ext);
  const chord = stackedChord(key, scale, degree, ext);
  const plain = stackedChord(key, base, degree, ext);
  return isUnstable(chord) && !isUnstable(plain) ? plain : chord;
}

/**
 * Notes that "fit": the scale plus every note of the chords in the progression. Over a borrowed
 * chord (say F major in A Dorian) its notes sound right even though they're outside the scale.
 */
export function fittingPcs(key: number, scale: string, chords: Pick<ChordEvent, "root" | "intervals">[]): Set<number> {
  const out = new Set(scalePcs(key, scale));
  for (const c of chords) for (const p of chordPcs(c)) out.add(p);
  return out;
}

export const CHORD_QUALITIES: { id: string; label: string; intervals: number[] }[] = [
  { id: "maj", label: "Major", intervals: [0, 4, 7] },
  { id: "min", label: "Minor", intervals: [0, 3, 7] },
  { id: "dim", label: "Dim", intervals: [0, 3, 6] },
  { id: "aug", label: "Aug", intervals: [0, 4, 8] },
  { id: "sus2", label: "Sus2", intervals: [0, 2, 7] },
  { id: "sus4", label: "Sus4", intervals: [0, 5, 7] },
  { id: "7", label: "Dom 7", intervals: [0, 4, 7, 10] },
  { id: "maj7", label: "Maj 7", intervals: [0, 4, 7, 11] },
  { id: "m7", label: "Min 7", intervals: [0, 3, 7, 10] },
  { id: "m7b5", label: "Half-dim", intervals: [0, 3, 6, 10] },
  { id: "add9", label: "Add 9", intervals: [0, 4, 7, 14] },
  { id: "madd9", label: "m Add 9", intervals: [0, 3, 7, 14] },
  { id: "9", label: "Dom 9", intervals: [0, 4, 7, 10, 14] },
  { id: "maj9", label: "Maj 9", intervals: [0, 4, 7, 11, 14] },
  { id: "m9", label: "Min 9", intervals: [0, 3, 7, 10, 14] },
];

const SUFFIXES: Record<string, string> = {
  "0,4,7": "", "0,3,7": "m", "0,3,6": "dim", "0,4,8": "aug", "0,2,7": "sus2", "0,5,7": "sus4",
  "0,4,7,10": "7", "0,4,7,11": "maj7", "0,3,7,10": "m7", "0,3,6,10": "m7b5", "0,3,6,9": "dim7",
  "0,3,7,11": "mMaj7", "0,4,8,11": "maj7#5", "0,4,8,10": "aug7",
  "0,4,7,14": "add9", "0,3,7,14": "madd9",
  "0,4,7,10,14": "9", "0,4,7,11,14": "maj9", "0,3,7,10,14": "m9", "0,3,6,10,13": "m7b9",
  "0,3,6,10,14": "m9b5", "0,4,7,10,13": "7b9", "0,3,7,11,14": "mMaj9", "0,4,8,11,14": "maj9#5",
  "0,3,6,9,14": "dim9", "0,2,7,10": "7sus2", "0,5,7,10": "7sus4",
};

export function chordSuffix(intervals: number[]): string {
  const key = [...intervals].sort((a, b) => a - b).join(",");
  if (key in SUFFIXES) return SUFFIXES[key];
  // Fall back to the triad part.
  const triad = intervals.slice(0, 3).join(",");
  return SUFFIXES[triad] ?? "";
}

export function chordName(c: Pick<ChordEvent, "root" | "intervals">, names: string[] = NOTE_NAMES): string {
  return `${names[c.root]}${chordSuffix(c.intervals)}`;
}

const ROMAN = ["I", "♭II", "II", "♭III", "III", "IV", "♯IV", "V", "♭VI", "VI", "♭VII", "VII"];

/** Roman numeral relative to the key (major-scale reference, so minor keys read i ♭VI ♭III ♭VII). */
export function romanNumeral(c: Pick<ChordEvent, "root" | "intervals">, key: number): string {
  const num = ROMAN[pc(c.root - key)];
  const minor = c.intervals.includes(3) && !c.intervals.includes(4);
  const dim = minor && c.intervals.includes(6) && !c.intervals.includes(7);
  let out = minor ? num.toLowerCase() : num;
  if (dim) out += "°";
  if (c.intervals.includes(11)) out += "maj7";
  else if (c.intervals.includes(10) && !dim) out += "7";
  else if (dim && c.intervals.includes(10)) out = out.replace("°", "ø7");
  return out;
}

export function chordAt(chords: ChordEvent[], step: number): ChordEvent | undefined {
  return chords.find((c) => step >= c.start && step < c.start + c.dur) ?? chords[chords.length - 1];
}

export function chordPcs(c: Pick<ChordEvent, "root" | "intervals">): number[] {
  return c.intervals.map((i) => pc(c.root + i));
}

/**
 * Nearest chord tone to `target`. With `scale` given, chord tones that are also in the scale are
 * preferred, so a pentatonic melody stays pentatonic even over chords from the full scale.
 */
export function nearestChordTone(c: Pick<ChordEvent, "root" | "intervals">, target: number, scale?: { key: number; scale: string }): number {
  let best = target;
  let bestDist = Infinity;
  let pcs = chordPcs(c);
  if (scale) {
    const inside = pcs.filter((p) => scalePcs(scale.key, scale.scale).includes(p));
    if (inside.length) pcs = inside;
  }
  for (const p of pcs) {
    const cand = nearestPitchOfClass(p, target);
    const dist = Math.abs(cand - target);
    if (dist < bestDist) {
      best = cand;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Voice a chord near `centre`, choosing the inversion that moves least from the previous voicing
 * (smooth voice leading, like a keyboard player would).
 */
export function voiceChord(c: Pick<ChordEvent, "root" | "intervals">, centre: number, prev?: number[]): number[] {
  const rootPitch = nearestPitchOfClass(c.root, centre - 4);
  const base = c.intervals.map((i) => rootPitch + i);
  const candidates: number[][] = [];
  for (let inv = 0; inv < base.length; inv++) {
    const v = base.map((p, i) => (i < inv ? p + 12 : p)).sort((a, b) => a - b);
    for (const shift of [-12, 0, 12]) candidates.push(v.map((p) => p + shift));
  }
  const avg = (v: number[]) => v.reduce((s, p) => s + p, 0) / v.length;
  const cost = (v: number[]) => {
    const rangePenalty = Math.abs(avg(v) - centre) * (prev ? 0.35 : 1);
    if (!prev || prev.length === 0) return rangePenalty;
    let move = 0;
    for (const p of v) move += Math.min(...prev.map((q) => Math.abs(p - q)));
    return move + rangePenalty;
  };
  return candidates.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/**
 * Transposition (in semitones, -6..5) that puts the most notes into the scale.
 * Used for AI output, which comes back in a random key: keeps the melody's shape intact.
 */
export function bestTransposition(notes: Pick<Note, "pitch" | "dur">[], key: number, scale: string): number {
  const pcs = new Set(scalePcs(key, scale));
  let best = 0;
  let bestScore = -Infinity;
  for (let t = -6; t <= 5; t++) {
    let score = 0;
    for (const n of notes) {
      if (pcs.has(pc(n.pitch + t))) score += n.dur;
      if (pc(n.pitch + t) === pc(key)) score += n.dur * 0.25; // prefer landing on the tonic
    }
    score -= Math.abs(t) * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

export const KEYS = NOTE_NAMES.map((n, i) => ({ value: i, label: n }));
