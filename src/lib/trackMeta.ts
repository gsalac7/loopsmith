import type { TrackKind } from "./types";

export const TRACK_META: Record<TrackKind, { name: string; icon: string; key: string }> = {
  drums: { name: "Drums", icon: "🥁", key: "1" },
  bass: { name: "Bass", icon: "🎸", key: "2" },
  melody: { name: "Melody", icon: "🎹", key: "3" },
  chords: { name: "Chords", icon: "🎼", key: "4" },
};
