import { Midi } from "@tonejs/midi";
import type { DrumHit, Note, Project, TrackKind } from "./types";
import { totalSteps } from "./types";
import { meterGrid } from "./meter";
import { DRUM_LANES, gmToLane } from "./generators/drums";

const TRACK_NAMES: Record<TrackKind, string> = { drums: "Drums", bass: "Bass", melody: "Melody", chords: "Chords" };

function stepSeconds(bpm: number) {
  return 60 / bpm / 4;
}

function addTrack(midi: Midi, p: Project, kind: TrackKind) {
  const sec = stepSeconds(p.bpm);
  const track = midi.addTrack();
  track.name = TRACK_NAMES[kind];
  if (kind === "drums") {
    track.channel = 9;
    for (const h of p.tracks.drums.hits) {
      const n = Math.max(1, h.ratchet ?? 1);
      for (let r = 0; r < n; r++) {
        track.addNote({
          midi: DRUM_LANES[h.lane].gm,
          time: (h.step + r / n) * sec,
          duration: sec / n,
          velocity: h.vel / 127,
        });
      }
    }
  } else {
    track.channel = { bass: 1, melody: 2, chords: 3 }[kind];
    for (const n of p.tracks[kind].notes) {
      track.addNote({ midi: n.pitch, time: n.start * sec, duration: n.dur * sec, velocity: n.vel / 127 });
    }
  }
}

export function projectToMidi(p: Project, kinds: TrackKind[]): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(p.bpm);
  const m = meterGrid(p.meter).meter;
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [m.num, m.den] });
  midi.header.name = p.name;
  for (const k of kinds) addTrack(midi, p, k);
  return midi.toArray();
}

export function midiFileName(p: Project, kind?: TrackKind) {
  const safe = p.name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "loopsmith";
  return `${safe}-${p.bpm}bpm${kind ? `-${kind}` : ""}.mid`;
}

export function downloadBytes(bytes: Uint8Array, filename: string, type = "audio/midi") {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/**
 * Lets you drag a clip straight out of the browser to the desktop or a DAW (Chromium browsers).
 * Other browsers fall back to the download button.
 */
export function setDragMidi(e: DragEvent, bytes: Uint8Array, filename: string) {
  if (!e.dataTransfer) return;
  const url = `data:audio/midi;base64,${toBase64(bytes)}`;
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("DownloadURL", `audio/midi:${filename}:${url}`);
  e.dataTransfer.setData("text/uri-list", url);
}

export interface ImportedMidi {
  notes: Note[];
  hits: DrumHit[];
  bars: number;
  bpm?: number;
}

/** Parse a MIDI file and quantize to the 16th grid. Max 8 bars of the given meter. */
export function parseMidi(data: ArrayBuffer, asDrums: boolean, meter = "4/4"): ImportedMidi {
  const STEPS_PER_BAR = meterGrid(meter).spb;
  const midi = new Midi(data);
  const bpm = midi.header.tempos[0]?.bpm;
  const ppq = midi.header.ppq;
  const stepTicks = ppq / 4;
  const notes: Note[] = [];
  const hits: DrumHit[] = [];
  const maxSteps = 8 * STEPS_PER_BAR;
  for (const track of midi.tracks) {
    const isDrumTrack = track.channel === 9;
    for (const n of track.notes) {
      const start = Math.round(n.ticks / stepTicks);
      if (start >= maxSteps) continue;
      const dur = Math.max(1, Math.round(n.durationTicks / stepTicks));
      const vel = Math.max(1, Math.round(n.velocity * 127));
      if (asDrums || isDrumTrack) {
        const lane = gmToLane(n.midi);
        if (lane !== undefined) hits.push({ lane, step: start, vel });
      } else {
        notes.push({ pitch: n.midi, start, dur: Math.min(dur, maxSteps - start), vel });
      }
    }
  }
  const lastStep = Math.max(0, ...notes.map((n) => n.start + n.dur), ...hits.map((h) => h.step + 1));
  const neededBars = Math.ceil(lastStep / STEPS_PER_BAR);
  const bars = [1, 2, 4, 8].find((b) => b >= neededBars) ?? 8;
  return { notes, hits, bars, bpm };
}

export const loopLengthSteps = totalSteps;
