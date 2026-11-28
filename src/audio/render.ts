// Offline WAV export: renders the loop faster than real time with the same rig as live playback.
import * as Tone from "tone";
import type { Project } from "../lib/types";
import { totalSteps } from "../lib/types";
import { createRng } from "../lib/rng";
import { loopSeconds, Rig } from "./rig";

export async function renderWav(p: Project, loops = 2): Promise<Uint8Array> {
  const tail = 2.5;
  const duration = loopSeconds(p) * loops + tail;
  const rng = createRng(1234);
  const buffer = await Tone.Offline(async () => {
    const rig = await Rig.create(p);
    const sec = rig.stepSeconds(p);
    const total = totalSteps(p);
    for (let i = 0; i < total * loops; i++) {
      rig.scheduleStep(p, i % total, 0.05 + i * sec, rng.next);
    }
  }, duration, 2, 44100);
  return encodeWav(buffer.get() as AudioBuffer);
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
