// Offline WAV export: renders the loop faster than real time with the same rig as live playback.
import * as Tone from "tone";
import type { Project } from "../lib/types";
import { totalSteps } from "../lib/types";
import { createRng } from "../lib/rng";
import { Rig } from "./rig";
import { locate, sectionProject, songTotalSteps } from "../lib/song";

/**
 * Render offline in short pieces that run in parallel, then mix them together (including each
 * piece's reverb/release tail). Two reasons:
 *  - one long render piles thousands of automation events onto the same parameters, which browsers
 *    process in worse-than-linear time;
 *  - each offline render runs on its own audio thread, so pieces render side by side.
 */
async function renderSteps(
  p: Project, steps: number,
  scheduleStep: (rig: Rig, i: number, time: number, random: () => number) => void,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const sec = 60 / p.bpm / 4;
  const lead = 0.05;
  const tail = 2.5;
  const rate = 44100;
  const pieceSteps = Math.max(totalSteps(p), Math.round(8 / sec / totalSteps(p)) * totalSteps(p)); // ~8 s, whole loops
  const original = Tone.getContext();
  const jobs: { offset: number; done: Promise<Tone.ToneAudioBuffer> }[] = [];
  let finished = 0;
  const pieces = Math.ceil(steps / pieceSteps);
  for (let from = 0; from < steps; from += pieceSteps) {
    const count = Math.min(pieceSteps, steps - from);
    const ctx = new Tone.OfflineContext(2, lead + count * sec + tail, rate);
    Tone.setContext(ctx);
    try {
      const rig = await Rig.create(p);
      const rng = createRng(1234 + from);
      for (let i = 0; i < count; i++) scheduleStep(rig, from + i, lead + i * sec, rng.next);
    } finally {
      Tone.setContext(original);
    }
    const done = ctx.render().then((b) => {
      onProgress?.(++finished, pieces);
      return b;
    });
    jobs.push({ offset: from * sec, done });
  }
  const buffers = await Promise.all(jobs.map((j) => j.done));
  // Mix the pieces (and their tails) into one buffer.
  const length = Math.ceil((lead + steps * sec + tail) * rate);
  const left = new Float32Array(length), right = new Float32Array(length);
  buffers.forEach((b, k) => {
    const raw = b.get() as AudioBuffer;
    const at = Math.round(jobs[k].offset * rate);
    const l = raw.getChannelData(0), r = raw.numberOfChannels > 1 ? raw.getChannelData(1) : l;
    for (let i = 0; i < raw.length && at + i < length; i++) {
      left[at + i] += l[i];
      right[at + i] += r[i];
    }
  });
  return encodeWav({ numberOfChannels: 2, length, sampleRate: rate, getChannelData: (c: number) => (c === 0 ? left : right) } as unknown as AudioBuffer);
}

export async function renderWav(p: Project, loops = 2): Promise<Uint8Array> {
  const total = totalSteps(p);
  return renderSteps(p, total * loops, (rig, i, time, random) => rig.scheduleStep(p, i % total, time, random));
}

/** Render the whole arrangement (song mode). */
export async function renderSongWav(p: Project, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  return renderSteps(p, songTotalSteps(p), (rig, g, time, random) => {
    const at = locate(p, g)!;
    rig.scheduleStep(sectionProject(p, at.segment.section, at.segment.last), at.step, time, random);
  }, onProgress);
}

/** 16-bit PCM WAV encoder. */
export function encodeWav(audio: AudioBuffer): Uint8Array {
  const channels = audio.numberOfChannels;
  const length = audio.length;
  const rate = audio.sampleRate;
  const bytes = 44 + length * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const writeStr = (off: number, str: string) => [...str].forEach((c, i) => view.setUint8(off + i, c.charCodeAt(0)));
  writeStr(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, length * channels * 2, true);
  const data = Array.from({ length: channels }, (_, c) => audio.getChannelData(c));
  let off = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Uint8Array(view.buffer);
}
