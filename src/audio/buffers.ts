// Loads and caches sample buffers. AudioBuffers are context-independent, so the same
// buffers serve both live playback and offline WAV rendering.
import * as Tone from "tone";
/** One file per drum lane, in lane order. */
const KIT_FILES = ["kick", "snare", "clap", "hihat-closed", "hihat-open", "ride", "tom-low", "tom-mid", "tom-high"];

const BASE = `${import.meta.env.BASE_URL}samples`;
const cache = new Map<string, Promise<Tone.ToneAudioBuffer>>();

function load(url: string): Promise<Tone.ToneAudioBuffer> {
  let p = cache.get(url);
  if (!p) {
    p = Tone.ToneAudioBuffer.fromUrl(url);
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

export async function loadKit(kit: string): Promise<Tone.ToneAudioBuffer[]> {
  return Promise.all(
    KIT_FILES.map((f) => load(`${BASE}/kits/${kit}/${f}.${kit === "dubstep" && f === "ride" ? "wav" : "mp3"}`)),
  );
}

export async function loadInstrument(id: string): Promise<Record<number, Tone.ToneAudioBuffer>> {
  const out: Record<number, Tone.ToneAudioBuffer> = {};
  const pitches = Array.from({ length: 16 }, (_, i) => 36 + i * 4);
  const buffers = await Promise.all(pitches.map((p) => load(`${BASE}/inst/${id}/${p}.mp3`)));
  pitches.forEach((p, i) => (out[p] = buffers[i]));
  return out;
}
