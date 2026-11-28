// Plain-English captions that explain what was just generated, for people who don't read music.
import type { Project, TrackKind } from "./types";
import { isBeat, meterGrid, METERS } from "./meter";
import { chordAt, chordName, chordPcs, noteNamesFor, pc, scaleDef } from "./theory";
import { DRUM_GENRES, kickSteps, LANE } from "./generators/drums";
import { BASS_STYLES } from "./generators/bass";
import { MELODY_STYLES } from "./generators/melody";
import { MOODS } from "./generators/chords";
import { barRepetition } from "./generators/scoring";

/** "Am → F → Dm → Em" with repeats collapsed. */
export function progressionText(p: Project, max = 4): string {
  const names = noteNamesFor(p.key, p.scale);
  const seq: string[] = [];
  for (const c of p.chords) {
    const n = chordName(c, names);
    if (seq[seq.length - 1] !== n) seq.push(n);
  }
  const unique = seq.slice(0, max);
  return unique.join(" → ") + (seq.length > max ? " …" : "");
}

export function keyText(p: Project): string {
  const def = scaleDef(p.scale);
  return `${def.vibe.toLowerCase()} (${noteNamesFor(p.key, p.scale)[p.key]} ${def.name.toLowerCase()})`;
}

/** "a few notes", "about 5 notes", "lots of notes (9)" per bar. */
const perBar = (count: number, bars: number, noun: string) => {
  const n = Math.round(count / bars);
  return n <= 3 ? `a few ${noun} per bar` : n <= 6 ? `about ${n} ${noun} per bar` : `lots of ${noun} (${n} per bar)`;
};

export function describeTrack(p: Project, kind: TrackKind): string {
  const bars = p.bars;
  switch (kind) {
    case "drums": {
      const t = p.tracks.drums;
      const genre = DRUM_GENRES[t.settings.genre]?.name ?? "custom";
      const rolls = t.hits.some((h) => (h.ratchet ?? 1) > 1);
      const spbD = meterGrid(p.meter).spb;
      const lastBar = (bars - 1) * spbD;
      const fill = bars > 1 && t.hits.some((h) => h.step >= lastBar + spbD - 4 && (h.lane === LANE.snare || h.lane >= LANE.tomLow));
      const parts = [`${genre} groove with ${perBar(t.hits.length, bars, "hits")}`];
      if (rolls) parts.push("hi-hat rolls");
      if (fill) parts.push("a fill at the end to lead back in");
      return `🥁 ${parts.join(", ")}.`;
    }
    case "bass": {
      const t = p.tracks.bass;
      if (t.notes.length === 0) return "🎸 The bass is empty. Hit Generate or draw some notes.";
      const style = BASS_STYLES[t.settings.style] ?? "Bassline";
      const kicks = new Set(kickSteps(p.tracks.drums.hits));
      const onKick = t.notes.filter((n) => kicks.has(n.start)).length / t.notes.length;
      const onRoot = p.chords.length
        ? p.chords.filter((c) => t.notes.some((n) => n.start <= c.start && n.start + n.dur > c.start && pc(n.pitch) === c.root)).length / p.chords.length
        : 0;
      const glides = t.notes.filter((n) => n.slide).length;
      const parts = [`${style} bass`];
      if (onRoot > 0.7) parts.push("lands on each chord's root note so the harmony feels solid");
      if (onKick > 0.6) parts.push("hits with the kick drum for punch");
      if (glides) parts.push(`${glides} glide${glides > 1 ? "s" : ""} (notes sliding into each other)`);
      return `🎸 ${parts.join(", ")}.`;
    }
    case "melody": {
      const t = p.tracks.melody;
      if (t.notes.length === 0) return "🎹 The melody is empty. Hit Generate or draw some notes.";
      const style = MELODY_STYLES[t.settings.style] ?? "Melody";
      const repeats = barRepetition(t.notes.map((n) => n.start), bars, meterGrid(p.meter).spb) > 0.55;
      const sorted = [...t.notes].sort((a, b) => a.start - b.start);
      const last = sorted[sorted.length - 1];
      const lastChord = chordAt(p.chords, last.start);
      const endsHome = lastChord && pc(last.pitch) === lastChord.root;
      const onChord = p.chords.length
        ? sorted.filter((n) => isBeat(meterGrid(p.meter), n.start)).filter((n) => { const c = chordAt(p.chords, n.start); return !c || chordPcs(c).includes(pc(n.pitch)); }).length /
          Math.max(1, sorted.filter((n) => isBeat(meterGrid(p.meter), n.start)).length)
        : 0;
      const parts = [`${style} with ${perBar(t.notes.length, bars, "notes")}`];
      if (t.settings.style !== "arp" && t.settings.style !== "counter") parts.push(repeats ? "repeats a phrase so it sticks in your head" : "keeps evolving instead of repeating");
      if (onChord > 0.8) parts.push(`follows your chords (${progressionText(p)})`);
      if (endsHome) parts.push("and ends on a resolved, \"home\" note");
      return `🎹 ${parts.join(", ")}.`;
    }
    case "chords": {
      const mood = MOODS[p.tracks.chords.settings.mood];
      const moodName = mood && mood.degrees.length ? mood.name.split(" (")[0].toLowerCase() : "fresh";
      return `🎼 ${progressionText(p)}: a ${moodName} progression in a ${keyText(p)} mood. Bass and melody are built on these chords.`;
    }
  }
}

export function describeLoop(p: Project): string {
  const meter = p.meter && p.meter !== "4/4" ? ` in ${p.meter} (${METERS[p.meter]?.name.toLowerCase()})` : "";
  return `✨ New ${p.genre ? p.name.replace(/ idea$/, "") : ""} loop at ${p.bpm} BPM${meter}, ${keyText(p)}, chords ${progressionText(p)}. Lock 🔒 the tracks you like and hit Inspire again for the rest.`;
}
