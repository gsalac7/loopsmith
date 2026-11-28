// MIDI controllers and the computer keyboard as a piano.
import { useStore } from "../store/useStore";
import { engine } from "./engine";

/** A W S E D F T G Y H U J K O L P ; → C up to E an octave above (DAW-style layout). */
export const KEY_TO_SEMITONE: Record<string, number> = {
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16,
};

export function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return (tag === "INPUT" && !["range", "checkbox", "button"].includes((el as HTMLInputElement).type)) || tag === "TEXTAREA" || el.isContentEditable;
}

export function setupComputerKeyboard(): () => void {
  const held = new Map<string, number>();
  const down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    const k = e.key.toLowerCase();
    const s = useStore.getState();
    if (k === "z" || k === "x") {
      if (e.repeat) return;
      const oct = Math.max(0, Math.min(7, s.keyboardOctave + (k === "z" ? -1 : 1)));
      s.set({ keyboardOctave: oct });
      return;
    }
    const semi = KEY_TO_SEMITONE[k];
    if (semi === undefined) return;
    e.preventDefault();
    if (e.repeat || held.has(k)) return;
    const pitch = (s.keyboardOctave + 1) * 12 + semi;
    held.set(k, pitch);
    engine.noteOn(pitch, 100);
  };
  const up = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const pitch = held.get(k);
    if (pitch === undefined) return;
    held.delete(k);
    engine.noteOff(pitch);
  };
  const blur = () => {
    held.forEach((p) => engine.noteOff(p));
    held.clear();
  };
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
  };
}

export async function setupMidi(): Promise<void> {
  if (!navigator.requestMIDIAccess) return;
  try {
    const access = await navigator.requestMIDIAccess();
    const attach = () => {
      const names: string[] = [];
      access.inputs.forEach((input) => {
        names.push(input.name ?? "MIDI input");
        input.onmidimessage = (msg) => {
          const data = msg.data;
          if (!data || data.length < 3) return;
          const [status, note, velocity] = data;
          const cmd = status & 0xf0;
          if (cmd === 0x90 && velocity > 0) engine.noteOn(note, velocity);
          else if (cmd === 0x80 || (cmd === 0x90 && velocity === 0)) engine.noteOff(note);
        };
      });
      useStore.getState().set({ midiInputs: names });
    };
    attach();
    access.onstatechange = attach; // hot-plugging
  } catch {
    /* permission denied: computer keyboard still works */
  }
}
