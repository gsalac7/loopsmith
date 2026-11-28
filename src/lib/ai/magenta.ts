// Optional AI models (Google Magenta). This module is lazy-loaded the first time you use AI,
// so the ~1.5 MB TensorFlow bundle and the model weights never slow down normal use.
import type { MusicRNN } from "@magenta/music/esm/music_rnn";
import type { MusicVAE } from "@magenta/music/esm/music_vae";
import type { INoteSequence } from "@magenta/music/esm/protobuf";
import type { ChordEvent, DrumHit, Note } from "../types";
import { STEPS_PER_BAR } from "../types";
import { gmToLane, DRUM_LANES } from "../generators/drums";
import { chordAt, chordName } from "../theory";

const BASE = "https://storage.googleapis.com/magentadata/js/checkpoints";

export type ModelId = "drumsVae" | "melodyVae" | "trioVae" | "melodyRnn" | "improvRnn";

export const MODELS: Record<ModelId, { name: string; description: string; url: string; sizeMb: number; kind: "vae" | "rnn" }> = {
  drumsVae: { name: "AI Drums", description: "Neural drum grooves learned from real drummers.", url: `${BASE}/music_vae/drums_2bar_lokl_small`, sizeMb: 19, kind: "vae" },
  melodyVae: { name: "AI Melody", description: "Fresh 2-bar melodies, fitted to your key.", url: `${BASE}/music_vae/mel_2bar_small`, sizeMb: 9, kind: "vae" },
  trioVae: { name: "AI Trio", description: "Melody, bass and drums written together as a band.", url: `${BASE}/music_vae/trio_4bar`, sizeMb: 18, kind: "vae" },
  melodyRnn: { name: "AI Continue", description: "Keeps your melody's first bar and writes what comes next.", url: `${BASE}/music_rnn/melody_rnn`, sizeMb: 6, kind: "rnn" },
  improvRnn: { name: "AI Improvise", description: "Improvises a melody over your exact chord progression.", url: `${BASE}/music_rnn/chord_pitches_improv`, sizeMb: 6, kind: "rnn" },
};

type Model = MusicVAE | MusicRNN;
const loaded = new Map<ModelId, Promise<Model>>();

export function isLoaded(id: ModelId) {
  return loaded.has(id);
}

export async function loadModel(id: ModelId): Promise<Model> {
  const existing = loaded.get(id);
  if (existing) return existing;
  const promise = (async () => {
    const def = MODELS[id];
    let model: Model;
    if (def.kind === "vae") {
      const { MusicVAE } = await import("@magenta/music/esm/music_vae");
      model = new MusicVAE(def.url);
    } else {
      const { MusicRNN } = await import("@magenta/music/esm/music_rnn");
      model = new MusicRNN(def.url);
    }
    await model.initialize();
    return model;
  })();
  loaded.set(id, promise);
  promise.catch(() => loaded.delete(id)); // allow retry after network errors
  return promise;
}

// ─── Conversions ────────────────────────────────────────────────────────────

function seqToNotes(seq: INoteSequence, offset = 0): Note[] {
  return (seq.notes ?? [])
    .filter((n) => !n.isDrum)
    .map((n) => ({
      pitch: n.pitch ?? 60,
      start: (n.quantizedStartStep ?? 0) + offset,
      dur: Math.max(1, (n.quantizedEndStep ?? 1) - (n.quantizedStartStep ?? 0)),
      vel: n.velocity && n.velocity > 0 ? n.velocity : 100,
    }));
}

function seqToHits(seq: INoteSequence, offset = 0): DrumHit[] {
  const out: DrumHit[] = [];
  for (const n of seq.notes ?? []) {
    if (!n.isDrum) continue;
    const lane = gmToLane(n.pitch ?? 0);
    if (lane === undefined) continue;
    out.push({ lane, step: (n.quantizedStartStep ?? 0) + offset, vel: n.velocity && n.velocity > 0 ? n.velocity : 100 });
  }
  return out;
}

function quantized(notes: INoteSequence["notes"], steps: number): INoteSequence {
  return { notes, quantizationInfo: { stepsPerQuarter: 4 }, totalQuantizedSteps: steps, tempos: [{ time: 0, qpm: 120 }] };
}

/** Melody models need one note at a time: keep the highest note per onset and cut overlaps. */
function monophonic(notes: Note[], steps: number, lo = 48, hi = 83): INoteSequence {
  const byStart = new Map<number, Note>();
  for (const n of notes) {
    if (n.start >= steps) continue;
    const cur = byStart.get(n.start);
    if (!cur || n.pitch > cur.pitch) byStart.set(n.start, n);
  }
  const sorted = [...byStart.values()].sort((a, b) => a.start - b.start);
  return quantized(
    sorted.map((n, i) => {
      let pitch = n.pitch;
      while (pitch < lo) pitch += 12;
      while (pitch > hi) pitch -= 12;
      const end = Math.min(n.start + n.dur, sorted[i + 1]?.start ?? steps, steps);
      return { pitch, quantizedStartStep: n.start, quantizedEndStep: Math.max(n.start + 1, end) };
    }),
    steps,
  );
}

/** Repeat a generated phrase to fill the loop. */
function tile<T extends { start?: number; step?: number }>(items: T[], phraseSteps: number, totalSteps: number): T[] {
  const out: T[] = [];
  for (let off = 0; off < totalSteps; off += phraseSteps) {
    for (const x of items) {
      const s = ((x.start ?? x.step) as number) + off;
      if (s >= totalSteps) continue;
      out.push("start" in x ? { ...x, start: s } : { ...x, step: s });
    }
  }
  return out;
}

// ─── Actions ────────────────────────────────────────────────────────────────

export async function aiDrums(totalSteps: number, temperature: number, current?: DrumHit[], similarity?: number): Promise<DrumHit[]> {
  const vae = (await loadModel("drumsVae")) as MusicVAE;
  let seq: INoteSequence;
  const phrase = 2 * STEPS_PER_BAR;
  if (current && current.length > 0 && similarity !== undefined) {
    const input = quantized(
      current.filter((h) => h.step < phrase).map((h) => ({ pitch: DRUM_LANES[h.lane].gm, quantizedStartStep: h.step, quantizedEndStep: h.step + 1, isDrum: true })),
      phrase,
    );
    [seq] = await vae.similar(input, 1, similarity, temperature);
  } else {
    [seq] = await vae.sample(1, temperature);
  }
  return tile(seqToHits(seq).map((h) => ({ ...h, vel: h.lane === 0 ? 115 : h.lane === 3 ? 90 : 105 })), phrase, totalSteps);
}

export async function aiMelody(totalSteps: number, temperature: number, current?: Note[], similarity?: number): Promise<Note[]> {
  const vae = (await loadModel("melodyVae")) as MusicVAE;
  const phrase = 2 * STEPS_PER_BAR;
  let seq: INoteSequence;
  if (current && current.length > 0 && similarity !== undefined) {
    [seq] = await vae.similar(monophonic(current, phrase), 1, similarity, temperature);
  } else {
    [seq] = await vae.sample(1, temperature);
  }
  return tile(seqToNotes(seq), phrase, totalSteps);
}

export async function aiTrio(totalSteps: number, temperature: number): Promise<{ melody: Note[]; bass: Note[]; drums: DrumHit[] }> {
  const vae = (await loadModel("trioVae")) as MusicVAE;
  const [seq] = await vae.sample(1, temperature);
  const phrase = 4 * STEPS_PER_BAR;
  // Trio output: instrument 0 = melody, 1 = bass, drums flagged isDrum.
  const melody = seqToNotes({ notes: (seq.notes ?? []).filter((n) => !n.isDrum && n.instrument === 0) });
  const bass = seqToNotes({ notes: (seq.notes ?? []).filter((n) => !n.isDrum && n.instrument === 1) });
  const drums = seqToHits(seq).map((h) => ({ ...h, vel: 105 }));
  return { melody: tile(melody, phrase, totalSteps), bass: tile(bass, phrase, totalSteps), drums: tile(drums, phrase, totalSteps) };
}

export async function aiContinue(current: Note[], totalSteps: number, temperature: number): Promise<Note[]> {
  const rnn = (await loadModel("melodyRnn")) as MusicRNN;
  const seedSteps = STEPS_PER_BAR;
  const seed = monophonic(current, seedSteps);
  if ((seed.notes ?? []).length === 0) throw new Error("Put a few notes in bar 1 first — AI Continue builds on them.");
  const cont = await rnn.continueSequence(seed, Math.max(STEPS_PER_BAR, totalSteps - seedSteps), temperature);
  return [...seqToNotes(seed), ...seqToNotes(cont, seedSteps)].filter((n) => n.start < totalSteps);
}

export async function aiImprovise(chords: ChordEvent[], totalSteps: number, temperature: number): Promise<Note[]> {
  const rnn = (await loadModel("improvRnn")) as MusicRNN;
  // One chord symbol per step, so the model hears exactly when your chords change.
  const names = Array.from({ length: totalSteps + 1 }, (_, s) => {
    const c = chordAt(chords, Math.max(0, s - 1));
    return c ? chordName(c) : "N.C.";
  });
  const seed = quantized([], 1);
  const seq = await rnn.continueSequence(seed, totalSteps, temperature, names);
  return seqToNotes(seq).filter((n) => n.start < totalSteps);
}
