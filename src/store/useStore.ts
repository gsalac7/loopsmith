import { create } from "zustand";
import type { Project, TrackKind } from "../lib/types";
import { createDefaultProject } from "../lib/generators/genres";
import { loadProject, saveProjectSoon } from "./persist";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
  action?: { label: string; run: () => void };
}

export type AiStatus = "idle" | "loading" | "ready" | "error";

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  selected: TrackKind;
  playing: boolean;
  recording: boolean;
  audioReady: boolean;
  chordsDirty: boolean; // chords were hand-edited after bass/melody were generated
  toasts: Toast[];
  ai: Record<string, AiStatus>;
  aiBusy: boolean;
  temperature: number;
  keyboardOctave: number;
  midiInputs: string[];
  activeNotes: number[];
  bankOpen: boolean;
  helpOpen: boolean;
  foldScale: boolean; // piano roll shows only in-scale rows ("no wrong notes")
  drawLen: Record<"bass" | "melody" | "chords", number>;

  /**
   * Apply a content change and record it for undo. Calls sharing a `coalesce` key within a second
   * (e.g. one slider drag) become a single undo step.
   */
  commit: (fn: (p: Project) => Project, coalesce?: string) => void;
  /** Change without an undo entry (mixer, tempo, in-progress drags). */
  update: (fn: (p: Project) => Project) => void;
  /** Record a snapshot taken before a drag, once the drag finishes. */
  pushHistory: (before: Project) => void;
  undo: () => void;
  redo: () => void;
  replaceProject: (p: Project) => void;
  set: (partial: Partial<State>) => void;
  toast: (text: string, kind?: Toast["kind"], action?: Toast["action"]) => number;
  dismissToast: (id: number) => void;
}

const HISTORY_LIMIT = 100;
let toastId = 0;
let lastCoalesce: { key: string; at: number } | null = null;

export const useStore = create<State>((set, get) => ({
  project: loadProject() ?? createDefaultProject(),
  past: [],
  future: [],
  selected: "drums",
  playing: false,
  recording: false,
  audioReady: false,
  chordsDirty: false,
  toasts: [],
  ai: {},
  aiBusy: false,
  temperature: 1,
  keyboardOctave: 4,
  midiInputs: [],
  activeNotes: [],
  bankOpen: false,
  helpOpen: false,
  foldScale: true,
  drawLen: { bass: 4, melody: 2, chords: 16 },

  commit: (fn, coalesce) => {
    const before = get().project;
    const after = fn(before);
    if (after === before) return;
    const now = Date.now();
    const merge = coalesce && lastCoalesce?.key === coalesce && now - lastCoalesce.at < 1000;
    lastCoalesce = coalesce ? { key: coalesce, at: now } : null;
    if (merge) set({ project: after, future: [] });
    else set({ project: after, past: [...get().past.slice(-HISTORY_LIMIT + 1), before], future: [] });
  },
  update: (fn) => set({ project: fn(get().project) }),
  pushHistory: (before) => {
    if (before === get().project) return;
    set({ past: [...get().past.slice(-HISTORY_LIMIT + 1), before], future: [] });
  },
  undo: () => {
    const { past, project, future } = get();
    if (past.length === 0) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future] });
  },
  redo: () => {
    const { past, project, future } = get();
    if (future.length === 0) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1) });
  },
  replaceProject: (p) => set({ project: p, past: [...get().past, get().project], future: [], chordsDirty: false }),
  set: (partial) => set(partial),
  toast: (text, kind = "info", action) => {
    const id = ++toastId;
    set({ toasts: [...get().toasts.slice(-1), { id, text, kind, action }] });
    setTimeout(() => get().dismissToast(id), action ? 7000 : 3500);
    return id;
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

// Autosave the working project.
useStore.subscribe((s, prev) => {
  if (s.project !== prev.project) saveProjectSoon(s.project);
});

/** Playhead lives in its own tiny store so the 16th-note updates only re-render the playhead. */
export const usePlayhead = create<{ step: number }>(() => ({ step: -1 }));

export const getProject = () => useStore.getState().project;
