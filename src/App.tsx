import { useEffect } from "react";
import type { TrackKind } from "./lib/types";
import { TRACK_KINDS } from "./lib/types";
import { useStore } from "./store/useStore";
import { cancelOptions, generate, inspireMe, patchTrack, showOptions, variation } from "./store/actions";
import { engine } from "./audio/engine";
import { isTypingTarget, setupComputerKeyboard, setupMidi } from "./audio/input";
import { TopBar } from "./components/TopBar";
import { SongBar } from "./components/SongBar";
import { TrackList } from "./components/TrackList";
import { Editor } from "./components/Editor";
import { GeneratePanel } from "./components/GeneratePanel";
import { KeyboardBar } from "./components/KeyboardBar";
import { HelpModal, IdeaBank, Toasts, Welcome } from "./components/Overlays";

export default function App() {
  useEffect(() => {
    const cleanupKeys = setupComputerKeyboard();
    setupMidi();
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const s = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo(); else s.undo();
        return;
      }
      if (mod || e.altKey || e.repeat) return;
      // Let focused buttons and selects keep Space/Enter for themselves.
      const tag = (e.target as HTMLElement).tagName;
      if ((e.key === " " || e.key === "Enter") && (tag === "BUTTON" || tag === "SELECT")) return;
      switch (e.key) {
        case " ": e.preventDefault(); engine.toggle(); break;
        case "Enter": e.preventDefault(); generate(s.selected); break;
        case "v": case "V": variation(s.selected); break;
        case "i": case "I": inspireMe(s.project.genre || "trap"); break;
        case "r": case "R": s.set({ recording: !s.recording }); break;
        case "m": case "M": patchTrack(s.selected, { mute: !s.project.tracks[s.selected].mute }); break;
        case "?": s.set({ helpOpen: true }); break;
        case "b": case "B": showOptions(s.selected); break;
        case "Escape": cancelOptions(); break;
        case "1": case "2": case "3": case "4": s.set({ selected: TRACK_KINDS[Number(e.key) - 1] as TrackKind }); break;
      }
    };
    window.addEventListener("keydown", onKey);
    // Unlock audio on the first interaction so the first note isn't delayed.
    const unlock = () => engine.ensure().catch(() => {});
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      cleanupKeys();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  return (
    <div className="app">
      <TopBar />
      <SongBar />
      <main className="workspace">
        <TrackList />
        <Editor />
        <GeneratePanel />
      </main>
      <KeyboardBar />
      <Toasts />
      <IdeaBank />
      <HelpModal />
      <Welcome />
    </div>
  );
}
