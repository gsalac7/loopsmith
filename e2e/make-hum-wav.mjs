// A synthetic "hum": voice-like tones (harmonics + vibrato), with short gaps, as a 16-bit WAV.
import fs from "fs";
const SR = 48000;
const notes = [72, 76, 79, 76, 81, 79, 76, 72]; // C5 E5 G5 E5 A5 G5 E5 C5
const on = 0.38, off = 0.12;
const total = notes.length * (on + off);
const n = Math.round(total * SR);
const data = new Int16Array(n);
let phase = 0;
for (let i = 0; i < n; i++) {
  const t = i / SR;
  const k = Math.floor(t / (on + off));
  const inNote = t - k * (on + off) < on;
  const hz = 440 * Math.pow(2, (notes[k] - 69) / 12) * (1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * t));
  phase += (2 * Math.PI * hz) / SR;
  const local = t - k * (on + off);
  const env = inNote ? Math.min(1, local / 0.02, (on - local) / 0.03) : 0;
  const v = env * (0.5 * Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase));
  data[i] = Math.round(v * 0.8 * 32767);
}
const header = Buffer.alloc(44);
header.write("RIFF", 0); header.writeUInt32LE(36 + n * 2, 4); header.write("WAVE", 8);
header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
header.writeUInt32LE(SR, 24); header.writeUInt32LE(SR * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
header.write("data", 36); header.writeUInt32LE(n * 2, 40);
fs.writeFileSync(process.argv[2], Buffer.concat([header, Buffer.from(data.buffer)]));
console.log("wrote", process.argv[2], total.toFixed(2), "s");
