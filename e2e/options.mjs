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
const st = () => p.evaluate(() => { const s = window.__store.getState(); return { project: s.project, picker: s.picker, past: s.past.length, playing: s.playing }; });

for (const kind of ["melody", "bass", "drums", "chords"]) {
  await p.evaluate((k) => window.__store.getState().set({ selected: k }), kind);
  await sleep(200);
  const before = await st();
  const content = (s) => JSON.stringify(kind === "drums" ? s.project.tracks.drums.hits : kind === "chords" ? s.project.chords : s.project.tracks[kind].notes);

  await p.click(".options-btn");
  await sleep(200);
  const cards = await p.$$(".option");
  ok(`${kind}: 4 options shown`, cards.length === 4);
  const scores = await p.$$eval(".option .score", els => els.map(e => e.textContent));
  const descs = await p.$$eval(".option-desc", els => els.map(e => e.textContent));

  // Preview option 2 -> content changes, playback starts, no undo entry yet
  await p.click(".option:nth-child(2) .option-main");
  await sleep(400);
  let s = await st();
  ok(`${kind}: preview applies & plays`, content(s) !== content(before) && s.playing && s.past === before.past, `scores=${scores} | ${descs[1]}`);

  // Cancel restores exactly
  await p.click(".picker-actions .btn:not(.primary)");
  s = await st();
  ok(`${kind}: cancel restores`, content(s) === content(before) && s.picker === null);

  // Reopen, more like this, keep -> one undo entry, undo restores
  await p.click(".options-btn");
  await sleep(100);
  await p.click(".option:nth-child(3) .breed");
  await sleep(300);
  const labels = await p.$$eval(".option-label", els => els.map(e => e.textContent));
  ok(`${kind}: more like this breeds`, labels[0] === "Your pick" && labels.length === 4, labels.join(","));
  await p.click(".option:nth-child(2) .option-main");
  await sleep(200);
  const previewed = content(await st());
  await p.click(".picker-actions .btn.primary");
  s = await st();
  ok(`${kind}: keep commits one undo step`, content(s) === previewed && s.picker === null && s.past === before.past + 1);
  await p.evaluate(() => window.__store.getState().undo());
  ok(`${kind}: undo after keep restores original`, content(await st()) === content(before));
  if (kind === "melody") {
    await p.click(".options-btn");
    await sleep(100);
    await p.click(".option:nth-child(1) .option-main");
    await sleep(200);
    await p.screenshot({ path: `${OUT}/40-picker-${kind}.png` });
    await p.keyboard.press("Escape");
    ok(`${kind}: Esc cancels`, content(await st()) === content(before));
  }
  if (kind === "chords") {
    await p.click(".options-btn");
    await sleep(100);
    await p.screenshot({ path: `${OUT}/41-picker-chords.png` });
    await p.keyboard.press("Escape");
  }
}
// Generate timing in the browser
const ms = await p.evaluate(async () => {
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) document.querySelector(".gen-main .btn.primary").click();
  return (performance.now() - t0) / 5;
});
ok("generate click is fast", ms < 100, `${ms.toFixed(1)} ms per Generate (chords track)`);
await p.evaluate(() => window.__store.getState().set({ selected: "melody" }));
await sleep(100);
const ms2 = await p.evaluate(async () => {
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) document.querySelector(".gen-main .btn.primary").click();
  return (performance.now() - t0) / 5;
});
ok("melody generate (60 tries) is fast", ms2 < 100, `${ms2.toFixed(1)} ms`);
console.log("errors:", errors.length ? errors : "none");
await b.close();
