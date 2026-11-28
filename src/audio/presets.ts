// Sound presets shown in the UI. Building them lives in rig.ts.
export const DRUM_KITS: Record<string, string> = {
  synth808: "808 (synth)",
  hiphop: "Hip Hop",
  electronic: "Electronic",
  analog: "Analog",
  percussion: "Percussion",
  dubstep: "Dubstep",
};

export const BASS_PRESETS: Record<string, string> = {
  "808": "808 Boom",
  sub: "Clean Sub",
  acid: "Acid 303",
  reese: "Reese",
  pluckBass: "Pluck Bass",
};

export const POLY_PRESETS: Record<string, string> = {
  bell: "Bell",
  pluck: "Pluck",
  marimba: "Marimba",
  piano: "Piano",
  keys: "Electric Piano",
  strings: "Strings",
  pad: "Warm Pad",
  saw: "Saw Lead",
  square: "Chip Square",
  stab: "Chord Stab",
};

/** Sampled instruments; the folder holds MIDI-numbered mp3s every 4 semitones from 36 to 96. */
export const SAMPLED = ["piano", "keys", "marimba", "strings"];

export const KIT_FILES = ["kick", "snare", "clap", "hihat-closed", "hihat-open", "ride", "tom-low", "tom-mid", "tom-high"];
