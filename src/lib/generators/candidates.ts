// "4 options" picker and "more like this" breeding. Pure functions over projects.
import type { Rng } from "../rng";
import type { BassStyle, ChordEvent, ChordSettings, DrumHit, MelodyStyle, Note, Project, TrackKind } from "../types";
import { totalSteps } from "../types";
import { diatonicChord, scaleDef } from "../theory";
import { regenerateTrack, scoreTrack, TRIES } from "./genres";
import { MOODS, renderChordNotes } from "./chords";
import { BASS_STYLES } from "./bass";
import { MELODY_STYLES } from "./melody";
import { mutateHits, mutateNotes } from "./transforms";
import { similarity, type Score } from "./scoring";

export interface Candidate {
  seed: number;
  score: Score;
  hits?: DrumHit[];
  notes?: Note[];
  chords?: ChordEvent[];
  mood?: string; // chord options can come from different moods
  style?: string; // bass/melody options can come from other styles
  parent?: boolean; // the pick that "more like this" was bred from
}

function extract(p: Project, kind: TrackKind): Candidate {
  const score = scoreTrack(p, kind);
  const seed = p.tracks[kind].seed;
  if (kind === "drums") return { seed, score, hits: p.tracks.drums.hits };
  if (kind === "chords") return { seed, score, chords: p.chords, notes: p.tracks.chords.notes, mood: p.tracks.chords.settings.mood };
  return { seed, score, notes: p.tracks[kind].notes, style: p.tracks[kind].settings.style };
}

/** Put a candidate's content into the project (the rest of the project is untouched). */
export function applyCandidate(p: Project, kind: TrackKind, c: Candidate): Project {
  const t = p.tracks;
  switch (kind) {
    case "drums":
      return { ...p, tracks: { ...t, drums: { ...t.drums, seed: c.seed, hits: c.hits ?? [] } } };
    case "chords": {
      const settings: ChordSettings = c.mood ? { ...t.chords.settings, mood: c.mood } : t.chords.settings;
      return { ...p, chords: c.chords ?? p.chords, tracks: { ...t, chords: { ...t.chords, seed: c.seed, settings, notes: c.notes ?? [] } } };
    }
    case "bass": {
      const settings = c.style ? { ...t.bass.settings, style: c.style as BassStyle } : t.bass.settings;
      return { ...p, tracks: { ...t, bass: { ...t.bass, seed: c.seed, settings, notes: c.notes ?? [] } } };
    }
    case "melody": {
      const settings = c.style ? { ...t.melody.settings, style: c.style as MelodyStyle } : t.melody.settings;
      return { ...p, tracks: { ...t, melody: { ...t.melody, seed: c.seed, settings, notes: c.notes ?? [] } } };
    }
  }
}

/** Snapshot of the track as it is now, so a cancelled preview can be restored exactly. */
export function snapshot(p: Project, kind: TrackKind): Candidate {
  return extract(p, kind);
}

const keysOf = (c: Candidate) =>
  c.hits ? c.hits.map((h) => ({ key: `${h.lane}:${h.step}` }))
    : c.chords ? c.chords.map((ch) => ({ key: `${ch.start}:${ch.root}:${ch.intervals.join(",")}` }))
    : (c.notes ?? []).map((n) => ({ key: `${n.pitch}:${n.start}` }));

/** Highest-scoring candidates that aren't near-duplicates of each other (or of `avoid`). */
function pickDiverse(pool: Candidate[], count: number, maxSimilarity: number, avoid: Candidate[] = []): Candidate[] {
  // Never offer an exact copy of something to avoid (e.g. what you already have).
  const avoidKeys = new Set(avoid.map((a) => keysOf(a).map((k) => k.key).sort().join("|")));
  const sorted = [...pool]
    .filter((c) => !avoidKeys.has(keysOf(c).map((k) => k.key).sort().join("|")))
    .sort((a, b) => b.score.total - a.score.total);
  const chosen: Candidate[] = [];
  for (const c of sorted) {
    if (chosen.length >= count) break;
    const others = [...avoid, ...chosen];
    if (others.every((o) => similarity(keysOf(o), keysOf(c)) < maxSimilarity)) chosen.push(c);
  }
  // Not enough distinct ones? Fill with the next best non-identical ones rather than show fewer.
  const fp = (c: Candidate) => keysOf(c).map((k) => k.key).sort().join("|");
  for (const c of sorted) {
    if (chosen.length >= count) break;
    if (!chosen.some((x) => fp(x) === fp(c))) chosen.push(c);
  }
  return chosen;
}

/** Several good, clearly different takes for one track. */
export function generateOptions(p: Project, kind: TrackKind, rng: Rng, count = 4): Candidate[] {
  const pool: Candidate[] = [];
  if (kind === "chords") {
    // Options = different progressions: the current mood, other moods in this scale family, and surprises.
    const family = scaleDef(p.scale).family;
    const moods = Object.entries(MOODS).filter(([id, m]) => id !== "random" && m.family === family).map(([id]) => id);
    for (const mood of [...moods, "random", "random", "random", "random"]) {
      const withMood: Project = { ...p, tracks: { ...p.tracks, chords: { ...p.tracks.chords, settings: { ...p.tracks.chords.settings, mood } } } };
      pool.push(extract(regenerateTrack(withMood, "chords", rng.int(1, 2 ** 31 - 1)), "chords"));
    }
    return pickDiverse(pool, count, 0.5, [extract(p, kind)]);
  }
  const tries = Math.round(TRIES[kind] * 1.5);
  for (let i = 0; i < tries; i++) pool.push(extract(regenerateTrack(p, kind, rng.int(1, 2 ** 31 - 1)), kind));
  const current = extract(p, kind);
  let options = pickDiverse(pool, count, 0.55, [current]);
  // Some styles (lock-to-kick, root notes, counter-melody) give nearly the same line every time.
  // Then the remaining options come from other styles, so you always get real choices.
  if (options.length < count && (kind === "bass" || kind === "melody")) {
    const styles = Object.keys(kind === "bass" ? BASS_STYLES : MELODY_STYLES).filter((s) => s !== p.tracks[kind].settings.style);
    for (const style of styles) {
      const restyled = applyCandidate(p, kind, { ...current, style });
      for (let i = 0; i < 6; i++) pool.push(extract(regenerateTrack(restyled, kind, rng.int(1, 2 ** 31 - 1)), kind));
    }
    options = pickDiverse(pool, count, 0.55, [current]);
  }
  return options;
}

/**
 * "More like this": mutate the parent many times, score each child in context, and keep the best
 * children that are recognisably related to the parent but not identical to it.
 */
export function breed(p: Project, kind: TrackKind, parent: Candidate, rng: Rng, count = 3): Candidate[] {
  const base = applyCandidate(p, kind, parent);
  const total = totalSteps(p);
  const pool: Candidate[] = [];
  for (let i = 0; i < 28; i++) {
    const amount = rng.range(0.12, 0.38);
    let child: Project;
    if (kind === "drums") {
      child = applyCandidate(base, kind, { ...parent, hits: mutateHits(parent.hits ?? [], amount, total, rng, p.meter) });
    } else if (kind === "chords") {
      // Swap one chord for another chord in the key, then re-voice.
      const chords = [...(parent.chords ?? [])];
      if (chords.length === 0) break;
      const idx = rng.int(0, chords.length - 1);
      const degrees = scaleDef(p.scale).chordParent ? 7 : scaleDef(p.scale).intervals.length;
      chords[idx] = { ...chords[idx], ...diatonicChord(p.key, p.scale, rng.int(0, degrees - 1), p.tracks.chords.settings.ext) };
      const notes = renderChordNotes(chords, p.tracks.chords.settings, rng, p.meter);
      child = applyCandidate(base, kind, { ...parent, chords, notes });
    } else {
      const notes = mutateNotes(parent.notes ?? [], amount, p.key, p.scale, p.chords, total, rng, p.meter);
      child = applyCandidate(base, kind, { ...parent, notes });
    }
    const c = extract(child, kind);
    const sim = similarity(keysOf(parent), keysOf(c));
    if (sim < 0.98 && sim > 0.25) pool.push({ ...c, mood: parent.mood, style: parent.style }); // related, not identical
  }
  return pickDiverse(pool, count, 0.85, [parent]);
}
