import puppeteer from "puppeteer-core";
const OUT = process.argv[2];
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (name, cond, extra = "") => console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
await p.goto(process.env.E2E_URL, { waitUntil: "networkidle0" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("loopsmith:welcomed", "1"); });
await p.reload({ waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);

// 1. Pump: a sustained pad with a four-on-the-floor kick, measured just after kicks vs between them.
const r = await p.evaluate(async () => {
  const { renderWav } = await import("/src/audio/render.ts");
  const base = window.__store.getState().project;
  const make = (pump) => {
    const proj = { ...base, bpm: 120, bars: 1, swing: 50, humanize: 0, meter: "4/4" };
    proj.tracks = {
      drums: { ...base.tracks.drums, mute: true, hits: [0, 4, 8, 12].map((s) => ({ lane: 0, step: s, vel: 110 })) },
      bass: { ...base.tracks.bass, mute: true, notes: [] },
      melody: { ...base.tracks.melody, mute: true, notes: [] },
      chords: { ...base.tracks.chords, mute: false, solo: false, reverb: 0, delay: 0, volume: 0.8, preset: "organ", patch: undefined, pump, notes: [{ pitch: 60, start: 0, dur: 16, vel: 110 }, { pitch: 64, start: 0, dur: 16, vel: 110 }] },
    };
    return proj;
  };
  const rms = (bytes, from, to) => {
    const view = new DataView(bytes.buffer);
    let sum = 0, n = 0;
    for (let i = 44 + Math.floor(from * 44100) * 4; i < 44 + Math.floor(to * 44100) * 4 && i + 1 < bytes.length; i += 2) { const v = view.getInt16(i, true) / 32768; sum += v * v; n++; }
    return Math.sqrt(sum / Math.max(1, n));
  };
  const out = {};
  for (const pump of [0, 0.8]) {
    const wav = await renderWav(make(pump), 1);
    // Beats at 0.5 s (120 BPM); start offset 0.05 s. Skip beat 1 (attack). Measure beats 2-4.
    let dip = 0, mid = 0;
    for (const beat of [1, 2, 3]) {
      const t = 0.05 + beat * 0.5;
      dip += rms(wav, t + 0.01, t + 0.06);
      mid += rms(wav, t + 0.3, t + 0.45);
    }
    out[pump] = { dip: dip / 3, mid: mid / 3 };
  }
  return out;
});
const ratioOff = r[0].dip / r[0].mid, ratioOn = r[0.8].dip / r[0.8].mid;
ok("no pump: level steady", ratioOff > 0.85, `after-kick/mid-beat ${ratioOff.toFixed(2)}`);
ok("pump 80%: ducks after each kick", ratioOn < 0.5, `after-kick/mid-beat ${ratioOn.toFixed(2)}`);

// 2. Pump slider in the UI
await p.evaluate(() => window.__store.getState().set({ selected: "chords" }));
await sleep(200);
ok("pump slider shows on the selected track", !!(await p.$(".track.chords.selected input[type=range][max='0.95']")));

// 3. Velocity lane: drag across hi-hats in the drum grid
await p.evaluate(() => window.__store.getState().set({ selected: "drums" }));
await sleep(300);
await p.evaluate(() => [...document.querySelectorAll(".lane-label")].find((b) => b.textContent.includes("Closed Hat")).click());
await sleep(100);
const label = await p.$eval(".vel-label em", (e) => e.textContent);
ok("velocity lane follows the clicked drum", label === "Closed Hat", label);
const hatsBefore = await p.evaluate(() => window.__store.getState().project.tracks.drums.hits.filter((h) => h.lane === 3).map((h) => h.vel));
const area = await (await p.$(".drumgrid .vel-area")).boundingBox();
const past0 = await p.evaluate(() => window.__store.getState().past.length);
await p.mouse.move(area.x + 2, area.y + area.height - 4);
await p.mouse.down();
await p.mouse.move(area.x + area.width - 2, area.y + 4, { steps: 20 }); // ramp up across the loop
await p.mouse.up();
const hatsAfter = await p.evaluate(() => window.__store.getState().project.tracks.drums.hits.filter((h) => h.lane === 3).sort((a, b) => a.step - b.step).map((h) => h.vel));
const past1 = await p.evaluate(() => window.__store.getState().past.length);
ok("drag paints a velocity ramp", hatsAfter[0] < 30 && hatsAfter[hatsAfter.length - 1] > 100, `${hatsAfter[0]} → ${hatsAfter[hatsAfter.length - 1]}`);
ok("velocity drag is one undo step", past1 === past0 + 1);
await p.screenshot({ path: `${OUT}/80-velocity-drums.png` });
await p.evaluate(() => window.__store.getState().undo());
const restored = await p.evaluate(() => window.__store.getState().project.tracks.drums.hits.filter((h) => h.lane === 3).map((h) => h.vel));
ok("undo restores velocities", JSON.stringify(restored) === JSON.stringify(hatsBefore));

// 4. Piano roll velocity lane
await p.evaluate(() => window.__store.getState().set({ selected: "melody" }));
await sleep(300);
const va = await (await p.$(".pianoroll .vel-area")).boundingBox();
await p.mouse.move(va.x + 2, va.y + 6);
await p.mouse.down();
await p.mouse.move(va.x + va.width - 2, va.y + 6, { steps: 10 });
await p.mouse.up();
const mel = await p.evaluate(() => window.__store.getState().project.tracks.melody.notes.map((n) => n.vel));
ok("piano roll velocity paint", mel.every((v) => v > 110), `min ${Math.min(...mel)}`);
await p.screenshot({ path: `${OUT}/81-velocity-melody.png` });
console.log("errors:", errors.length ? errors : "none");
await b.close();
