// Live playback: a 16th-note scheduler on Tone's transport that reads the current project every
// step, so edits are heard on the very next step without rebuilding anything.
import * as Tone from "tone";
import type { Note, Project, TrackKind } from "../lib/types";
import { TRACK_KINDS, totalSteps } from "../lib/types";
import { getProject, usePlayhead, useStore } from "../store/useStore";
import { Rig } from "./rig";
import { locate, sectionProject, songTotalSteps } from "../lib/song";

class Engine {
  private rig: Rig | null = null;
  private rigPromise: Promise<Rig> | null = null;
  private repeatId: number | null = null;
  private counter = 0;
  private recordingNotes = new Map<number, { start: number; vel: number }>();

  /** Must be called from a user gesture the first time (browser autoplay rules). */
  async ensure(): Promise<Rig> {
    if (this.rig) return this.rig;
    if (!this.rigPromise) {
      this.rigPromise = (async () => {
        await Tone.start();
        Tone.getContext().lookAhead = 0.08;
        const rig = await Rig.create(getProject());
        this.rig = rig;
        this.subscribe();
        useStore.getState().set({ audioReady: true });
        return rig;
      })();
      this.rigPromise.catch(() => (this.rigPromise = null));
    }
    return this.rigPromise;
  }

  private subscribe() {
    useStore.subscribe((s, prev) => {
      const rig = this.rig;
      if (!rig || s.project === prev.project) return;
      const p = s.project;
      for (const k of TRACK_KINDS) {
        type Sound = { preset: string; patch?: unknown; drumPatch?: unknown };
        const now = p.tracks[k] as Sound, before = prev.project.tracks[k] as Sound;
        const changed = now.preset !== before.preset || now.patch !== before.patch || now.drumPatch !== before.drumPatch;
        if (changed) rig.setSound(k, p).catch(() => useStore.getState().toast(`Couldn't load the ${now.preset} sound`, "error"));
      }
      rig.applyMix(p);
      if (p.bpm !== prev.project.bpm) Tone.getTransport().bpm.value = p.bpm;
    });
  }

  /** Start playback (in song mode, optionally from a song step, e.g. the start of a section). */
  async play(fromSongStep = 0) {
    const rig = await this.ensure();
    const transport = Tone.getTransport();
    if (transport.state === "started") return this.seek(fromSongStep);
    transport.bpm.value = getProject().bpm;
    this.counter = fromSongStep;
    this.repeatId = transport.scheduleRepeat((time) => this.tick(rig, time), "16n", 0);
    transport.start("+0.05");
    useStore.getState().set({ playing: true });
  }

  stop() {
    const transport = Tone.getTransport();
    transport.stop();
    if (this.repeatId !== null) transport.clear(this.repeatId);
    this.repeatId = null;
    this.rig?.releaseAll();
    this.flushRecording();
    usePlayhead.setState({ step: -1, songStep: -1 });
    useStore.getState().set({ playing: false });
  }

  toggle() {
    return Tone.getTransport().state === "started" ? this.stop() : this.play();
  }

  /** Jump to a song position; takes effect on the next 16th. */
  seek(songStep: number) {
    this.counter = songStep;
  }

  private tick(rig: Rig, time: number) {
    const p = getProject();
    if (useStore.getState().songMode && p.song?.sections.length) {
      // Song mode: walk the arrangement; each repeat plays its section's variation of the loop.
      const songStep = this.counter % songTotalSteps(p);
      this.counter++;
      const at = locate(p, songStep)!;
      rig.scheduleStep(sectionProject(p, at.segment.section, at.segment.last), at.step, time);
      Tone.getDraw().schedule(() => usePlayhead.setState({ step: at.step, songStep }), time);
      return;
    }
    const total = totalSteps(p);
    const step = this.counter % total;
    this.counter++;
    rig.scheduleStep(p, step, time);
    Tone.getDraw().schedule(() => usePlayhead.setState({ step, songStep: -1 }), time);
  }

  /** Position within the loop in (fractional) steps, for recording. */
  private stepNow(p: Project): number {
    const transport = Tone.getTransport();
    const ticksPerStep = transport.PPQ / 4;
    return (transport.ticks / ticksPerStep) % totalSteps(p);
  }

  async audition(kind: TrackKind, pitchOrLane: number, vel = 100, steps = 2) {
    const rig = await this.ensure();
    rig.audition(kind, pitchOrLane, vel, steps, getProject());
  }

  /** Live input from the on-screen keyboard, computer keyboard or a MIDI controller. */
  async noteOn(pitch: number, vel = 100) {
    const rig = await this.ensure();
    const s = useStore.getState();
    const kind = s.selected;
    const lane = kind === "drums" ? drumLaneForPitch(pitch) : pitch;
    if (lane === undefined) return;
    rig.noteOn(kind, lane, vel);
    useStore.getState().set({ activeNotes: [...new Set([...s.activeNotes, pitch])] });
    if (s.recording && s.playing) {
      const p = getProject();
      const start = Math.round(this.stepNow(p)) % totalSteps(p);
      if (kind === "drums") {
        s.commit((proj) => ({
          ...proj,
          tracks: { ...proj.tracks, drums: { ...proj.tracks.drums, hits: [...proj.tracks.drums.hits.filter((h) => !(h.lane === lane && h.step === start)), { lane, step: start, vel }] } },
        }));
      } else {
        this.recordingNotes.set(pitch, { start, vel });
      }
    }
  }

  noteOff(pitch: number) {
    const s = useStore.getState();
    const kind = s.selected;
    this.rig?.noteOff(kind, pitch);
    s.set({ activeNotes: s.activeNotes.filter((n) => n !== pitch) });
    const rec = this.recordingNotes.get(pitch);
    if (rec && kind !== "drums") {
      this.recordingNotes.delete(pitch);
      const p = getProject();
      const total = totalSteps(p);
      const now = this.stepNow(p);
      const dur = Math.max(1, Math.round((now - rec.start + total) % total));
      this.addRecorded(kind, { pitch, start: rec.start, dur: Math.min(dur, total - rec.start), vel: rec.vel });
    }
  }

  private addRecorded(kind: Exclude<TrackKind, "drums">, note: Note) {
    useStore.getState().commit((proj) => ({
      ...proj,
      tracks: { ...proj.tracks, [kind]: { ...proj.tracks[kind], notes: [...proj.tracks[kind].notes.filter((n) => !(n.start === note.start && n.pitch === note.pitch)), note] } },
    }));
  }

  private flushRecording() {
    const kind = useStore.getState().selected;
    if (kind === "drums") return this.recordingNotes.clear();
    const p = getProject();
    for (const [pitch, rec] of this.recordingNotes) {
      this.addRecorded(kind, { pitch, start: rec.start, dur: Math.min(4, totalSteps(p) - rec.start), vel: rec.vel });
    }
    this.recordingNotes.clear();
  }
}

/** On the keyboard, drums are laid out from C: kick, snare, clap, hats, ride, toms. */
export function drumLaneForPitch(pitch: number): number | undefined {
  const map: Record<number, number> = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6, 1: 7, 3: 8 };
  return map[((pitch % 12) + 12) % 12];
}

export const engine = new Engine();
