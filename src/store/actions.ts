import type { ChordEvent, DrumHit, Note, NoteTrackKind, Project, TrackKind } from "../lib/types";
import { totalSteps } from "../lib/types";
import { METERS, stepsPerBar } from "../lib/meter";

const meterDesc = (m: string) => `${METERS[m]?.name.toLowerCase()} (${METERS[m]?.desc})`;
import { createRng, newSeed } from "../lib/rng";
import { generateAll, generateBest, inspire, regenerateTrack, rerenderChordNotes } from "../lib/generators/genres";
import { applyCandidate, breed, generateOptions, snapshot } from "../lib/generators/candidates";
import { applyFill, dedupeHits, DRUM_GENRES } from "../lib/generators/drums";
import * as T from "../lib/generators/transforms";
import { bestTransposition, diatonicChord, pc, scalePcs, snapToScale } from "../lib/theory";
import { downloadBytes, midiFileName, parseMidi, projectToMidi } from "../lib/midi";
import type { ModelId } from "../lib/ai/magenta";
import { getProject, useStore } from "./useStore";
import { engine } from "../audio/engine";
import { clonePatch, kitPatch, presetPatch, randomDrumPatch, randomPatch, SYNTH_PRESETS, type DrumPatch, type PresetCategory, type SynthPatch } from "../audio/patches";
import { describeLoop, describeTrack, keyText } from "../lib/describe";
import { autoArrange, flattenSong, formatTime, makeSection, SECTION_TYPES, songSeconds, type Section, type SectionType } from "../lib/song";

const st = () => useStore.getState();

// ─── Small immutable helpers ────────────────────────────────────────────────

export function setNotes(p: Project, kind: NoteTrackKind, notes: Note[]): Project {
  return { ...p, tracks: { ...p.tracks, [kind]: { ...p.tracks[kind], notes } } };
}

export function setHits(p: Project, hits: DrumHit[]): Project {
  return { ...p, tracks: { ...p.tracks, drums: { ...p.tracks.drums, hits } } };
}

export function patchTrack<K extends TrackKind>(kind: K, patch: Partial<Project["tracks"][K]>, history = false) {
  const fn = (p: Project): Project => ({ ...p, tracks: { ...p.tracks, [kind]: { ...p.tracks[kind], ...patch } } });
  if (history) st().commit(fn);
  else st().update(fn);
}

/**
 * Change a generator setting and immediately regenerate that track with the same seed, so you hear
 * how the setting changes *this* idea. Unlocked tracks only; a slider drag is one undo step.
 */
export function patchSettings<K extends TrackKind>(kind: K, patch: Partial<Project["tracks"][K]["settings"]>) {
  const chordsBefore = getProject().chords;
  st().commit((p) => {
    const next: Project = {
      ...p,
      tracks: { ...p.tracks, [kind]: { ...p.tracks[kind], settings: { ...p.tracks[kind].settings, ...patch } } },
    };
    return next.tracks[kind].locked ? next : regenerateTrack(next, kind, next.tracks[kind].seed);
  }, `settings:${kind}:${Object.keys(patch).join(",")}`);
  if (!getProject().tracks[kind].locked) explain(kind);
  if (kind === "chords" && JSON.stringify(getProject().chords) !== JSON.stringify(chordsBefore)) st().set({ chordsDirty: true });
}

// ─── Generation ─────────────────────────────────────────────────────────────

const LABEL: Record<TrackKind, string> = { drums: "Drums", bass: "Bass", melody: "Melody", chords: "Chords" };

/** Show a plain-English caption of what a track now contains. */
function explain(kind: TrackKind, prefix = "") {
  st().set({ caption: { kind, text: prefix + describeTrack(getProject(), kind) } });
}

export function generate(kind: TrackKind) {
  const p = getProject();
  if (p.tracks[kind].locked) return st().toast(`${LABEL[kind]} is locked. Unlock it to regenerate.`, "info");
  // Tries dozens of takes and keeps the best-scoring one (see generators/scoring.ts).
  st().commit((proj) => generateBest(proj, kind, createRng(newSeed())));
  explain(kind);
  if (kind === "chords") {
    st().set({ chordsDirty: true });
    offerRefit("New chords");
  }
}

/** After chords change, offer to re-fit bass & melody to them (same seeds = same ideas, new harmony). */
function offerRefit(prefix: string) {
  const p = getProject();
  const refittable = (["bass", "melody"] as const).filter((k) => !p.tracks[k].locked);
  if (refittable.length === 0) return;
  st().toast(`${prefix}. Update bass & melody to match?`, "info", { label: "Re-fit", run: refitToChords });
}

export function refitToChords() {
  st().commit((p) => {
    let next = p;
    for (const k of ["bass", "melody"] as const) {
      if (!next.tracks[k].locked) next = regenerateTrack(next, k, next.tracks[k].seed);
    }
    return next;
  });
  st().set({ chordsDirty: false, caption: { kind: "melody", text: `↻ Bass & melody now follow your new chords. ${describeTrack(getProject(), "melody")}` } });
}

export function inspireMe(genreId: string) {
  st().commit((p) => inspire(p, genreId, createRng(newSeed())));
  st().set({ chordsDirty: false, caption: { kind: "all", text: describeLoop(getProject()) } });
}

export function regenerateAllUnlocked() {
  st().commit((p) => generateAll(p, createRng(newSeed()), true));
}

/** Variation = the best of many mutations that still sound related to the current part. */
export function variation(kind: TrackKind) {
  const p = getProject();
  if (p.tracks[kind].locked) return st().toast(`${LABEL[kind]} is locked. Unlock it to change it.`, "info");
  const parent = snapshot(p, kind);
  const [child] = breed(p, kind, parent, createRng(newSeed()), 1);
  if (!child) return st().toast("Nothing to vary yet. Generate or draw something first.");
  st().commit((q) => applyCandidate(q, kind, child));
  explain(kind, "Variation: ");
  if (kind === "chords") st().set({ chordsDirty: true });
}

// ─── Options picker ("4 options" / "more like this") ────────────────────────

export function showOptions(kind: TrackKind) {
  const p = getProject();
  if (p.tracks[kind].locked) return st().toast(`${LABEL[kind]} is locked. Unlock it to try options.`, "info");
  cancelOptions();
  const fresh = getProject();
  st().set({
    picker: { kind, candidates: generateOptions(fresh, kind, createRng(newSeed())), active: null, original: snapshot(fresh, kind), before: fresh },
  });
}

/** Hear an option in the loop (starts playback if needed). */
export function previewOption(index: number) {
  const pk = st().picker;
  if (!pk || !pk.candidates[index]) return;
  st().update((p) => applyCandidate(p, pk.kind, pk.candidates[index]));
  st().set({ picker: { ...pk, active: index } });
  explain(pk.kind, `Previewing ${pk.candidates[index].parent ? "your pick" : `option ${index + 1}`}: `);
  if (!st().playing) engine.play();
}

export function keepOption() {
  const pk = st().picker;
  if (!pk) return;
  st().set({ picker: null });
  if (pk.active === null) return;
  st().pushHistory(pk.before);
  explain(pk.kind, "Kept: ");
  if (pk.kind === "chords") {
    st().set({ chordsDirty: true });
    offerRefit("Chords changed");
  }
}

export function cancelOptions() {
  const pk = st().picker;
  if (!pk) return;
  if (pk.active !== null) st().update((p) => applyCandidate(p, pk.kind, pk.original));
  st().set({ picker: null, caption: null });
}

/** Breed three children from an option; the parent stays as the first card. */
export function moreLikeThis(index: number) {
  const pk = st().picker;
  const parent = pk?.candidates[index];
  if (!pk || !parent) return;
  const kids = breed(getProject(), pk.kind, parent, createRng(newSeed()), 3);
  st().set({ picker: { ...pk, candidates: [{ ...parent, parent: true }, ...kids], active: null } });
  previewOption(0);
}

export function newOptions() {
  const pk = st().picker;
  if (!pk) return;
  const restored = pk.active !== null ? applyCandidate(getProject(), pk.kind, pk.original) : getProject();
  if (restored !== getProject()) st().update(() => restored);
  st().set({ picker: { ...pk, candidates: generateOptions(restored, pk.kind, createRng(newSeed())), active: null } });
}

// ─── Transforms ─────────────────────────────────────────────────────────────

export type NoteTransform =
  | "up" | "down" | "octUp" | "octDown" | "reverse" | "invert" | "double" | "half"
  | "left" | "right" | "humanize" | "fit" | "repeat" | "clear";

export function transformNotes(kind: NoteTrackKind, op: NoteTransform) {
  st().commit((p) => {
    const notes = p.tracks[kind].notes;
    const total = totalSteps(p);
    const rng = createRng(newSeed());
    const map: Record<NoteTransform, () => Note[]> = {
      up: () => T.transposeInScale(notes, 1, p.key, p.scale),
      down: () => T.transposeInScale(notes, -1, p.key, p.scale),
      octUp: () => T.transpose(notes, 12),
      octDown: () => T.transpose(notes, -12),
      reverse: () => T.reverse(notes, total),
      invert: () => T.invert(notes, p.key, p.scale),
      double: () => T.doubleTime(notes, total),
      half: () => T.halfTime(notes, total),
      left: () => T.shiftNotes(notes, -1, total),
      right: () => T.shiftNotes(notes, 1, total),
      humanize: () => T.humanizeNotes(notes, rng),
      fit: () => T.fitToScale(notes, p.key, p.scale),
      repeat: () => T.repeatFirstBar(notes, p.bars, stepsPerBar(p.meter)),
      clear: () => [],
    };
    return setNotes(p, kind, map[op]());
  });
}

export type DrumTransform = "left" | "right" | "humanize" | "repeat" | "fill" | "clear";

export function transformDrums(op: DrumTransform) {
  st().commit((p) => {
    const hits = p.tracks.drums.hits;
    const total = totalSteps(p);
    const rng = createRng(newSeed());
    switch (op) {
      case "left": return setHits(p, T.shiftHits(hits, -1, total));
      case "right": return setHits(p, T.shiftHits(hits, 1, total));
      case "humanize": return setHits(p, T.humanizeHits(hits, rng));
      case "repeat": return setHits(p, T.repeatFirstBar(hits, p.bars, stepsPerBar(p.meter)));
      case "clear": return setHits(p, []);
      case "fill": {
        const copy = hits.map((h) => ({ ...h }));
        applyFill(copy, DRUM_GENRES[p.tracks.drums.settings.genre]?.fill ?? "snare", p.bars, rng, stepsPerBar(p.meter));
        return setHits(p, dedupeHits(copy));
      }
    }
  });
}

// ─── Song-level edits ───────────────────────────────────────────────────────

/** Change key: transposes everything by the shortest distance, so your idea is kept. */
export function setKey(key: number) {
  st().commit((p) => {
    let d = pc(key - p.key);
    if (d > 6) d -= 12;
    const tr = (notes: Note[]) => T.transpose(notes, d);
    return {
      ...p,
      key,
      chords: p.chords.map((c) => ({ ...c, root: pc(c.root + d) })),
      tracks: {
        ...p.tracks,
        bass: { ...p.tracks.bass, notes: tr(p.tracks.bass.notes) },
        melody: { ...p.tracks.melody, notes: tr(p.tracks.melody.notes) },
        chords: { ...p.tracks.chords, notes: tr(p.tracks.chords.notes) },
      },
    };
  });
}

/** Change scale: chords keep their scale degree, notes snap to the new scale. */
export function setScale(scale: string) {
  st().commit((p) => {
    const oldPcs = scalePcs(p.key, p.scale);
    const parentLen = 7;
    const chords: ChordEvent[] = p.chords.map((c) => {
      const deg = oldPcs.indexOf(c.root);
      if (deg < 0) return c; // borrowed chord: leave it
      const tones = c.intervals.length >= 5 ? "9th" : c.intervals.length === 4 ? "7th" : "triad";
      const degree = oldPcs.length === parentLen ? deg : Math.round((deg / oldPcs.length) * parentLen);
      return { ...c, ...diatonicChord(p.key, scale, degree, tones) };
    });
    const fit = (notes: Note[]) => notes.map((n) => ({ ...n, pitch: snapToScale(n.pitch, p.key, scale) }));
    const next: Project = {
      ...p, scale, chords,
      tracks: { ...p.tracks, bass: { ...p.tracks.bass, notes: fit(p.tracks.bass.notes) }, melody: { ...p.tracks.melody, notes: fit(p.tracks.melody.notes) } },
    };
    return rerenderChordNotes(next);
  });
}

/** Change loop length: repeats content when growing, trims when shrinking. */
export function setMood(key: number, scale: string) {
  const p = getProject();
  if (scale !== p.scale) setScale(scale);
  if (key !== getProject().key) setKey(key);
  st().set({ caption: { kind: "all", text: `🎨 Now ${keyText(getProject())}. Everything was moved over, so your ideas are kept.` } });
}

/**
 * Change the time signature. Unlocked tracks are rebuilt for the new meter with the same seeds
 * (same ideas, new feel). Locked tracks keep whatever fits in the new bar length.
 */
export function setMeter(meter: string) {
  const p = getProject();
  if (meter === p.meter) return;
  const oldSpb = stepsPerBar(p.meter);
  const newSpb = stepsPerBar(meter);
  const keep = <T extends { start?: number; step?: number }>(items: T[]) =>
    items.flatMap((x) => {
      const pos = (x.start ?? x.step) as number;
      const bar = Math.floor(pos / oldSpb), s = pos % oldSpb;
      if (s >= newSpb) return [];
      const at = bar * newSpb + s;
      return ["start" in x ? { ...x, start: at } : { ...x, step: at }];
    });
  st().commit((proj) => {
    let next: Project = { ...proj, meter };
    // Chords first (bass and melody follow them), then drums (bass can lock to the kick).
    const t = next.tracks;
    if (t.chords.locked) {
      next = { ...next, chords: keep(next.chords).map((c) => ({ ...c, dur: Math.min(c.dur, newSpb) })), tracks: { ...t, chords: { ...t.chords, notes: keep(t.chords.notes) } } };
    } else next = regenerateTrack(next, "chords", t.chords.seed);
    for (const k of ["drums", "bass", "melody"] as const) {
      const tr = next.tracks[k];
      if (!tr.locked) next = regenerateTrack(next, k, tr.seed);
      else if (k === "drums") next = setHits(next, keep(next.tracks.drums.hits));
      else next = setNotes(next, k, keep(next.tracks[k].notes));
    }
    return next;
  });
  st().set({ chordsDirty: false, caption: { kind: "all", text: `🕒 Now in ${meter}: ${meterDesc(meter)}. Every unlocked track was rebuilt for the new feel with the same ideas.` } });
}

export function setBars(bars: number) {
  st().commit((p) => resizeProject(p, bars));
}

export function resizeProject(p: Project, bars: number): Project {
  {
    if (bars === p.bars) return p;
    const oldTotal = totalSteps(p);
    const total = bars * stepsPerBar(p.meter);
    const tileNotes = (notes: Note[]) => {
      const out: Note[] = [];
      for (let off = 0; off < total; off += oldTotal) for (const n of notes) if (n.start + off < total) out.push({ ...n, start: n.start + off, dur: Math.min(n.dur, total - n.start - off) });
      return out;
    };
    const hits: DrumHit[] = [];
    for (let off = 0; off < total; off += oldTotal) for (const h of p.tracks.drums.hits) if (h.step + off < total) hits.push({ ...h, step: h.step + off });
    const chords: ChordEvent[] = [];
    for (let off = 0; off < total; off += oldTotal) for (const c of p.chords) if (c.start + off < total) chords.push({ ...c, start: c.start + off, dur: Math.min(c.dur, total - c.start - off) });
    return {
      ...p, bars, chords,
      tracks: {
        drums: { ...p.tracks.drums, hits },
        bass: { ...p.tracks.bass, notes: tileNotes(p.tracks.bass.notes) },
        melody: { ...p.tracks.melody, notes: tileNotes(p.tracks.melody.notes) },
        chords: { ...p.tracks.chords, notes: tileNotes(p.tracks.chords.notes) },
      },
    };
  }
}

export function editChord(index: number, chord: Pick<ChordEvent, "root" | "intervals">) {
  st().commit((p) => rerenderChordNotes({ ...p, chords: p.chords.map((c, i) => (i === index ? { ...c, ...chord } : c)) }));
  st().set({ chordsDirty: true });
}

// ─── AI ─────────────────────────────────────────────────────────────────────

export type AiAction = "drums" | "drumsSimilar" | "melody" | "melodySimilar" | "trio" | "continue" | "improvise";

export const AI_MODEL_FOR: Record<AiAction, ModelId> = {
  drums: "drumsVae", drumsSimilar: "drumsVae", melody: "melodyVae", melodySimilar: "melodyVae",
  trio: "trioVae", continue: "melodyRnn", improvise: "improvRnn",
};

export async function runAi(action: AiAction) {
  if (st().aiBusy) return;
  st().set({ aiBusy: true }); // claim the slot before any await, so double-clicks can't start two runs
  const model = AI_MODEL_FOR[action];
  let downloadToast: number | null = null;
  try {
    const ai = await import("../lib/ai/magenta");
    const wasLoaded = ai.isLoaded(model);
    st().set({ ai: { ...st().ai, [model]: wasLoaded ? "ready" : "loading" } });
    if (!wasLoaded) downloadToast = st().toast(`Downloading ${ai.MODELS[model].name} model (~${ai.MODELS[model].sizeMb} MB, first time only)…`);
    await ai.loadModel(model);
    if (downloadToast) st().dismissToast(downloadToast);
    st().set({ ai: { ...st().ai, [model]: "ready" } });
    const p = getProject();
    const temp = st().temperature;
    const total = totalSteps(p);
    // AI output comes back in a random key: shift it (keeping its shape) into yours.
    const intoKey = (notes: Note[], lo: number, hi: number) => {
      const t = bestTransposition(notes, p.key, p.scale);
      return notes.map((n) => {
        let pitch = snapToScale(n.pitch + t, p.key, p.scale);
        while (pitch < lo) pitch += 12;
        while (pitch > hi) pitch -= 12;
        return { ...n, pitch };
      });
    };
    const mel = p.tracks.melody.settings;
    const melLo = mel.octave - 14, melHi = mel.octave + 14;
    let next: Project | null = null;
    if (action === "drums" || action === "drumsSimilar") {
      const hits = await ai.aiDrums(total, temp, p.tracks.drums.hits, action === "drumsSimilar" ? 0.8 : undefined, stepsPerBar(p.meter));
      next = setHits(getProject(), dedupeHits(hits));
    } else if (action === "melody") {
      next = setNotes(getProject(), "melody", intoKey(await ai.aiMelody(total, temp, undefined, undefined, stepsPerBar(p.meter)), melLo, melHi));
    } else if (action === "melodySimilar") {
      // Short melodies can decode back to themselves; loosen the similarity until something changes.
      const current = JSON.stringify(p.tracks.melody.notes.map((n) => [n.pitch, n.start]));
      let notes: Note[] = [];
      for (const similarity of [0.7, 0.5, 0.3]) {
        notes = intoKey(await ai.aiMelody(total, temp, p.tracks.melody.notes, similarity, stepsPerBar(p.meter)), melLo, melHi);
        if (JSON.stringify(notes.map((n) => [n.pitch, n.start])) !== current) break;
      }
      next = setNotes(getProject(), "melody", notes);
    } else if (action === "continue") {
      next = setNotes(getProject(), "melody", intoKey(await ai.aiContinue(p.tracks.melody.notes, total, temp, stepsPerBar(p.meter)), melLo, melHi));
    } else if (action === "improvise") {
      const notes = await ai.aiImprovise(p.chords, total, temp, stepsPerBar(p.meter));
      next = setNotes(getProject(), "melody", notes.map((n) => {
        let pitch = n.pitch;
        while (pitch < melLo) pitch += 12;
        while (pitch > melHi) pitch -= 12;
        return { ...n, pitch };
      }));
    } else if (action === "trio") {
      const out = await ai.aiTrio(total, temp, stepsPerBar(p.meter));
      const t = bestTransposition([...out.melody, ...out.bass], p.key, p.scale);
      const shift = (notes: Note[], lo: number, hi: number) => notes.map((n) => {
        let pitch = snapToScale(n.pitch + t, p.key, p.scale);
        while (pitch < lo) pitch += 12;
        while (pitch > hi) pitch -= 12;
        return { ...n, pitch };
      });
      let q = getProject();
      if (!q.tracks.melody.locked) q = setNotes(q, "melody", shift(out.melody, melLo, melHi));
      if (!q.tracks.bass.locked) q = setNotes(q, "bass", shift(out.bass, p.tracks.bass.settings.octave - 12, p.tracks.bass.settings.octave + 12));
      // The trio model occasionally returns near-empty drums; keep yours rather than wipe them.
      const usableDrums = out.drums.length >= 8;
      if (!q.tracks.drums.locked && usableDrums) q = setHits(q, dedupeHits(out.drums));
      if (!usableDrums) st().toast("The AI drums came back almost empty, so your drums were kept.");
      next = q;
    }
    if (next) {
      const result = next;
      st().commit(() => result);
      if (action === "trio") st().set({ caption: { kind: "all", text: `🤖 AI band wrote melody, bass and drums together, then moved them into your ${keyText(getProject())} key.` } });
      else explain(st().selected, "🤖 AI: ");
    }
  } catch (e) {
    if (downloadToast) st().dismissToast(downloadToast);
    st().set({ ai: { ...st().ai, [model]: "error" } });
    st().toast(e instanceof Error ? e.message : "The AI model failed. Check your connection and try again.", "error");
  } finally {
    st().set({ aiBusy: false });
  }
}

// ─── Import / export ────────────────────────────────────────────────────────

export function exportMidi(kinds: TrackKind[]) {
  const p = getProject();
  downloadBytes(projectToMidi(p, kinds), midiFileName(p, kinds.length === 1 ? kinds[0] : undefined));
}

export async function exportWav() {
  const { renderWav } = await import("../audio/render");
  engine.stop();
  st().toast("Rendering WAV…");
  try {
    const p = getProject();
    const bytes = await renderWav(p, 2);
    downloadBytes(bytes, midiFileName(p).replace(/\.mid$/, ".wav"), "audio/wav");
    st().toast("WAV exported", "success");
  } catch (e) {
    st().toast(`WAV export failed: ${e instanceof Error ? e.message : e}`, "error");
  }
}

export async function importMidiFile(file: File, kind: TrackKind) {
  try {
    const data = await file.arrayBuffer();
    const imported = parseMidi(data, kind === "drums", getProject().meter);
    if (kind === "drums" ? imported.hits.length === 0 : imported.notes.length === 0) {
      return st().toast("That MIDI file had no usable notes for this track.", "error");
    }
    st().commit((p) => {
      // Grow the loop to fit the import (the other parts repeat to fill).
      const next = imported.bars > p.bars ? resizeProject(p, imported.bars) : p;
      return kind === "drums" ? setHits(next, dedupeHits(imported.hits)) : setNotes(next, kind, imported.notes);
    });
    st().toast(`Imported ${file.name} into ${LABEL[kind]}`, "success");
  } catch {
    st().toast("Couldn't read that MIDI file.", "error");
  }
}

// ─── Sound design ───────────────────────────────────────────────────────────

type NoteKind = Exclude<TrackKind, "drums">;

/** Pick a preset (clears any edits to the previous sound). */
export function choosePreset(kind: TrackKind, id: string) {
  st().commit((p) => ({
    ...p,
    tracks: { ...p.tracks, [kind]: { ...p.tracks[kind], preset: id, ...(kind === "drums" ? { drumPatch: undefined } : { patch: undefined }) } },
  }));
}

/** Edit a synth patch. A knob drag becomes one undo step. */
export function editPatch(kind: NoteKind, param: string, fn: (patch: SynthPatch) => SynthPatch) {
  st().commit((p) => {
    const current = p.tracks[kind].patch ?? presetPatch(p.tracks[kind].preset);
    return { ...p, tracks: { ...p.tracks, [kind]: { ...p.tracks[kind], patch: fn(clonePatch(current)) } } };
  }, `patch:${kind}:${param}`);
}

export function editDrumPatch(param: string, fn: (patch: DrumPatch) => DrumPatch) {
  st().commit((p) => {
    const d = p.tracks.drums;
    const current = d.drumPatch ?? kitPatch(d.preset);
    return { ...p, tracks: { ...p.tracks, drums: { ...d, drumPatch: fn(JSON.parse(JSON.stringify(current))) } } };
  }, `drumpatch:${param}`);
}

/** Design a brand-new sound in code for this track's category. */
export function randomSound(kind: TrackKind, category?: Exclude<PresetCategory, "Sampled">) {
  const rng = createRng(newSeed());
  if (kind === "drums") {
    editDrumPatch(`random-${Date.now()}`, (d) => randomDrumPatch(d, rng));
  } else {
    const cat = category ?? (kind === "bass" ? "Bass" : kind === "chords" ? rng.pick(["Pad", "Keys", "Pluck"] as const) : rng.pick(["Lead", "Pluck", "Bell", "Keys"] as const));
    editPatch(kind, `random-${Date.now()}`, () => randomPatch(cat, rng));
  }
  engine.audition(kind, kind === "drums" ? 0 : kind === "bass" ? 36 : 60, 110, 6);
  st().set({ caption: { kind, text: kind === "drums" ? "🎲 New kit character: retuned drums, new lengths and grit." : `🎲 A brand-new ${kind === "bass" ? "bass" : "synth"} sound, designed in code. Tweak the knobs or roll again.` } });
}

export const presetName = (id: string) => SYNTH_PRESETS[id]?.name ?? id;

// ─── Song mode ──────────────────────────────────────────────────────────────

const setSections = (fn: (sections: Section[]) => Section[], coalesce?: string) =>
  st().commit((p) => ({ ...p, song: { sections: fn(p.song?.sections ?? []) } }), coalesce);

export function autoArrangeSong() {
  st().commit((p) => ({ ...p, song: { sections: autoArrange(p) } }));
  const p = getProject();
  st().set({ songMode: true, selectedSection: null, caption: { kind: "all", text: `🎬 Arranged a ${formatTime(songSeconds(p))} song: ${p.song!.sections.map((s) => s.name).join(" → ")}. Each section is a variation of your loop, so edits to the loop update the whole song.` } });
}

export function addSection(type: SectionType) {
  const s = makeSection(type);
  setSections((list) => [...list, s]);
  st().set({ songMode: true, selectedSection: s.id, caption: { kind: "all", text: `${SECTION_TYPES[type].emoji} Added a ${SECTION_TYPES[type].name}: ${SECTION_TYPES[type].desc.toLowerCase()}.` } });
}

export function updateSection(id: string, patch: Partial<Section>, coalesce?: string) {
  setSections((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)), coalesce ? `section:${id}:${coalesce}` : undefined);
}

export function moveSection(id: string, dir: -1 | 1) {
  setSections((list) => {
    const i = list.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const copy = [...list];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy;
  });
}

export function duplicateSection(id: string) {
  setSections((list) => {
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return list;
    const copy = { ...makeSection(list[i].type), ...list[i], id: makeSection(list[i].type).id, parts: { ...list[i].parts } };
    return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
  });
}

export function removeSection(id: string) {
  setSections((list) => list.filter((s) => s.id !== id));
  if (st().selectedSection === id) st().set({ selectedSection: null });
  if ((getProject().song?.sections.length ?? 0) === 0) st().set({ songMode: false });
}

export function exportSongMidi() {
  const p = getProject();
  downloadBytes(projectToMidi(flattenSong(p), ["drums", "bass", "melody", "chords"]), midiFileName(p).replace(/\.mid$/, "-song.mid"));
}

export async function exportSongWav() {
  const { renderSongWav } = await import("../audio/render");
  engine.stop();
  const p = getProject();
  st().toast(`Rendering the full song (${formatTime(songSeconds(p))})…`);
  try {
    const bytes = await renderSongWav(p, (done, total) =>
      st().set({ caption: { kind: "all", text: `🎬 Rendering the song… ${Math.round((done / total) * 100)}%` } }));
    downloadBytes(bytes, midiFileName(p).replace(/\.mid$/, "-song.wav"), "audio/wav");
    st().set({ caption: null });
    st().toast("Song WAV exported", "success");
  } catch (e) {
    st().toast(`Song export failed: ${e instanceof Error ? e.message : e}`, "error");
  }
}
