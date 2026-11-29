// Renders a short loop offline through the real rig for every preset and kit, and measures output.
import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
await p.goto(process.env.E2E_URL, { waitUntil: "networkidle0" });
await p.evaluate(() => { localStorage.setItem("loopsmith:welcomed", "1"); });
await p.reload({ waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);

const results = await p.evaluate(async () => {
  const { renderWav } = await import("/src/audio/render.ts");
  const { SYNTH_PRESETS, DRUM_KITS, randomPatch } = await import("/src/audio/patches.ts");
  const { createRng } = await import("/src/lib/rng.ts");
  const base = window.__store.getState().project;
  // Peak and RMS of the rendered 16-bit WAV.
  const measure = (bytes) => {
    const view = new DataView(bytes.buffer);
    let peak = 0, sum = 0, n = 0;
    for (let i = 44; i + 1 < bytes.length; i += 2) {
      const v = Math.abs(view.getInt16(i, true)) / 32768;
      if (v > peak) peak = v;
      sum += v * v; n++;
    }
    return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(4) };
  };
  const solo = (proj, kind) => {
    const tracks = { ...proj.tracks };
    for (const k of ["drums", "bass", "melody", "chords"]) tracks[k] = { ...tracks[k], mute: k !== kind, solo: false, reverb: 0, delay: 0, volume: 0.8 };
    return { ...proj, bars: 1, tracks };
  };
  const out = [];
  for (const [id, preset] of Object.entries(SYNTH_PRESETS)) {
    const kind = preset.category === "Bass" ? "bass" : preset.category === "Pad" || preset.category === "Keys" ? "chords" : "melody";
    const proj = solo(base, kind);
    proj.tracks[kind] = { ...proj.tracks[kind], preset: id, patch: undefined };
    const t0 = performance.now();
    try { out.push({ id, kind, poly: preset.patch.poly, engine: preset.patch.engine, ...measure(await renderWav(proj, 1)), ms: Math.round(performance.now() - t0) }); }
    catch (e) { out.push({ id, error: String(e) }); }
  }
  for (const [id] of Object.entries(DRUM_KITS)) {
    const proj = solo(base, "drums");
    proj.tracks.drums = { ...proj.tracks.drums, preset: id, drumPatch: undefined };
    try { out.push({ id: `kit:${id}`, ...measure(await renderWav(proj, 1)) }); } catch (e) { out.push({ id: `kit:${id}`, error: String(e) }); }
  }
  // A few code-generated random sounds
  for (const cat of ["Bass", "Lead", "Pad", "Pluck", "Bell", "Keys"]) {
    const kind = cat === "Bass" ? "bass" : cat === "Pad" || cat === "Keys" ? "chords" : "melody";
    const proj = solo(base, kind);
    proj.tracks[kind] = { ...proj.tracks[kind], patch: randomPatch(cat, createRng(42)) };
    try { out.push({ id: `random:${cat}`, ...measure(await renderWav(proj, 1)) }); } catch (e) { out.push({ id: `random:${cat}`, error: String(e) }); }
  }
  return out;
});
let bad = 0;
for (const r of results) {
  const status = r.error ? "ERROR" : r.peak < 0.01 ? "SILENT" : r.peak >= 0.999 ? "CLIPPING" : "ok";
  if (status !== "ok") bad++;
  console.log(`${status.padEnd(8)} ${r.id.padEnd(22)} ${r.error ?? `peak ${r.peak}  rms ${r.rms}${r.kind ? `  (${r.kind}, ${r.engine}, ${r.poly ? "poly" : "mono"})` : ""}`}`);
}
console.log(`\n${results.length} sounds rendered, ${bad} problems`);
console.log("errors:", errors.length ? errors.slice(0, 5) : "none");
await b.close();
