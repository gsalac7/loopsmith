import puppeteer from "puppeteer-core";
const OUT = process.argv[2];
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
await p.goto(process.env.E2E_URL, { waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);
await p.evaluate(() => window.__store.getState().set({ welcomeOpen: false, pro: true }));
const proj = () => p.evaluate(() => window.__store.getState().project);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const waitIdle = async () => { await sleep(300); await p.waitForFunction(() => !window.__store.getState().aiBusy, { timeout: 120000 }); };
const run = async (track, label) => {
  await p.evaluate((t) => window.__store.getState().set({ selected: t }), track);
  await sleep(200);
  const before = JSON.stringify(await proj());
  const t0 = Date.now();
  await p.evaluate((label) => [...document.querySelectorAll(".ai-item")].find(b => b.textContent.startsWith(label)).click(), label);
  await waitIdle();
  const after = await proj();
  const changed = JSON.stringify(after) !== before;
  const toast = await p.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | "));
  return { changed, ms: Date.now() - t0, after, toast };
};
const { inScale } = { inScale: (pitch, key, scale) => true };
for (const [track, label] of [["drums", "AI groove"], ["drums", "AI: similar"], ["melody", "AI melody"], ["melody", "AI: similar"], ["melody", "AI over chords"], ["melody", "AI continue"], ["drums", "AI band"]]) {
  const r = await run(track, label);
  const mel = r.after.tracks.melody.notes, hits = r.after.tracks.drums.hits;
  console.log(`${r.changed ? "PASS" : "FAIL"} ${track}/${label} (${r.ms} ms) melody=${mel.length} hits=${hits.length} bass=${r.after.tracks.bass.notes.length} maxStep=${Math.max(0, ...mel.map(n => n.start + n.dur), ...hits.map(h => h.step))} ${r.changed ? "" : "toast: " + r.toast}`);
}
await p.evaluate(() => window.__store.getState().set({ selected: "melody" }));
await sleep(300);
await p.screenshot({ path: `${OUT}/30-ai-melody.png` });
console.log("errors:", errors.length ? errors : "none");
await b.close();
