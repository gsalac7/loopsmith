// Hum-to-melody recording: plays the loop once as a count-in, records the microphone's pitch on
// the second pass, then hands the pitch track to framesToNotes.
import * as Tone from "tone";
import { freqToMidi, rms, yin, type PitchFrame } from "../lib/pitch";
import { totalSteps, type NoteTrackKind } from "../lib/types";
import { getProject, useStore } from "../store/useStore";
import { patchTrack } from "../store/actions";
import { engine } from "./engine";

export type HumPhase = "countin" | "record";

export interface HumLive {
  phase: HumPhase;
  progress: number; // 0..1 within the current phase
  midi: number | null; // what you're singing right now
}

export interface HumSession {
  cancel(): void;
}

/** Window delay of the analysis frame plus typical input latency. */
const LATENCY = 0.05;

export async function startHum(kind: NoteTrackKind, cb: {
  onLive(live: HumLive): void;
  onDone(frames: PitchFrame[]): void;
  onError(message: string): void;
}): Promise<HumSession> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    cb.onError("Microphone access was blocked. Allow the mic in your browser's address bar and try again.");
    return { cancel() {} };
  }
  const ctx = new AudioContext();
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  // Hear the beat and chords, but not the track you're replacing (it would leak into the mic).
  const s = useStore.getState();
  const wasMuted = s.project.tracks[kind].mute;
  const wasSongMode = s.songMode;
  patchTrack(kind, { mute: true });
  s.set({ songMode: false });
  engine.stop();
  await engine.play(0);

  const p = getProject();
  const loopSec = (totalSteps(p) * 60) / p.bpm / 4;
  const frames: PitchFrame[] = [];
  let finished = false;

  const cleanup = () => {
    finished = true;
    clearInterval(timer);
    engine.stop();
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
    patchTrack(kind, { mute: wasMuted });
    useStore.getState().set({ songMode: wasSongMode });
  };

  const timer = setInterval(() => {
    if (finished) return;
    analyser.getFloatTimeDomainData(buf);
    const level = rms(buf);
    const hz = level > 0.004 ? yin(buf, ctx.sampleRate) : null;
    const midi = hz ? freqToMidi(hz) : null;
    const pos = Tone.getTransport().seconds;
    if (pos < loopSec) {
      cb.onLive({ phase: "countin", progress: pos / loopSec, midi });
    } else if (pos < 2 * loopSec) {
      const t = pos - loopSec - LATENCY;
      if (t >= 0) frames.push({ t, midi, level });
      cb.onLive({ phase: "record", progress: (pos - loopSec) / loopSec, midi });
    } else {
      cleanup();
      cb.onDone(frames);
    }
  }, 20);

  return {
    cancel() {
      if (!finished) cleanup();
    },
  };
}
