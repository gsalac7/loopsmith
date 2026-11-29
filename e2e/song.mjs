import puppeteer from "puppeteer-core";
import fs from "fs";
const OUT = process.argv[2], DL = process.argv[3];
fs.mkdirSync(DL, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const cdp = await p.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (name, cond, extra = "") => console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
await p.goto(process.env.E2E_URL, { waitUntil: "networkidle0" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("loopsmith:welcomed", "1"); });
await p.reload({ waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);
const st = () => p.evaluate(() => { const s = window.__store.getState(); return { sections: s.project.song?.sections ?? [], songMode: s.songMode, selected: s.selectedSection, caption: s.caption?.text }; });

ok("empty state offers to arrange", !!(await p.$(".song-empty")));
await p.click(".song-empty .btn.primary");
await sleep(200);
let s = await st();
ok("auto-arrange creates sections and turns on song mode", s.sections.length >= 6 && s.songMode, s.sections.map((x) => x.name).join(" → "));
ok("caption explains", /song/.test(s.caption ?? ""), s.caption?.slice(0, 90));
await p.screenshot({ path: `${OUT}/90-song-bar.png` });

// Play in song mode: song playhead advances
await p.click("button.play");
await sleep(2500);
const pos = await p.evaluate(() => window.__store && (window.__playhead ?? null));
const ph1 = await p.$eval(".song-playhead", (e) => parseFloat(e.style.left)).catch(() => -1);
await sleep(600);
const ph2 = await p.$eval(".song-playhead", (e) => parseFloat(e.style.left)).catch(() => -1);
ok("song playhead advances", ph2 > ph1 && ph1 >= 0, `${ph1.toFixed(2)}% → ${ph2.toFixed(2)}%`);
ok("song playhead drawn", !!(await p.$(".song-playhead")));

// Edit a section: open the hook, turn melody off
const hookIdx = s.sections.findIndex((x) => x.type === "hook");
await p.evaluate((i) => document.querySelectorAll(".section-btn")[i].click(), hookIdx);
await sleep(200);
ok("section editor opens", !!(await p.$(".section-editor")));
await p.screenshot({ path: `${OUT}/91-section-editor.png` });
await p.evaluate(() => [...document.querySelectorAll(".se-part.melody .seg button")].find((b) => b.textContent === "Off").click());
s = await st();
ok("variant change saved", s.sections[hookIdx].parts.melody === "off");
// Longer
await p.evaluate(() => document.querySelector(".se-row .stepper button[aria-label='Longer']").click());
s = await st();
ok("length stepper", s.sections[hookIdx].loops === 3);
// Play from here
await p.evaluate(() => [...document.querySelectorAll(".se-actions .btn")].find((b) => b.textContent.includes("Play from here")).click());
await sleep(400);
const segStart = await p.evaluate(async (i) => {
  const { songSegments } = await import("/src/lib/song.ts");
  const proj = window.__store.getState().project;
  return songSegments(proj).find((x) => x.index === i && x.loop === 0).start;
}, hookIdx);
const total = await p.evaluate(async () => { const { songTotalSteps } = await import("/src/lib/song.ts"); return songTotalSteps(window.__store.getState().project); });
const songStep2 = Math.round((await p.$eval(".song-playhead", (e) => parseFloat(e.style.left))) / 100 * total);
ok("play from here jumps to the section", songStep2 >= segStart && songStep2 < segStart + 40, `${songStep2} (section starts at ${segStart})`);
// Move & delete
const firstId = s.sections[0].id;
await p.evaluate(() => [...document.querySelectorAll(".se-actions .icon-btn")].find((b) => b.textContent === "←").click());
s = await st();
ok("move section earlier", s.sections[hookIdx - 1].type === "hook");
await p.keyboard.press("Escape");
await p.keyboard.press(" ");

// Loop mode toggle
await p.evaluate(() => [...document.querySelectorAll(".songbar .seg button")].find((b) => b.textContent.includes("Loop")).click());
ok("switch back to loop mode", !(await st()).songMode);

// Exports
await p.evaluate(() => [...document.querySelectorAll(".menu > .btn")].find((b) => b.textContent.includes("Export")).click());
await p.evaluate(() => [...document.querySelectorAll(".menu-pop button")].find((b) => b.textContent.includes("Full song — MIDI")).click());
await sleep(600);
await p.evaluate(() => [...document.querySelectorAll(".menu > .btn")].find((b) => b.textContent.includes("Export")).click());
await p.evaluate(() => [...document.querySelectorAll(".menu-pop button")].find((b) => b.textContent.includes("Full song — WAV")).click());
for (let i = 0; i < 120; i++) { await sleep(500); if (fs.readdirSync(DL).some((f) => f.endsWith("-song.wav"))) break; }
const files = fs.readdirSync(DL).map((f) => `${f} (${(fs.statSync(`${DL}/${f}`).size / 1e6).toFixed(1)} MB)`);
ok("song MIDI + WAV downloaded", files.some((f) => f.includes("-song.mid")) && files.some((f) => f.includes("-song.wav")), files.join(", "));

// Do sections sound different? Render the song and compare intro vs hook loudness.
const loud = await p.evaluate(async () => {
  const { renderSongWav } = await import("/src/audio/render.ts");
  const { songSegments } = await import("/src/lib/song.ts");
  const { totalSteps } = await import("/src/lib/types.ts");
  const proj = window.__store.getState().project;
  const wav = await renderSongWav(proj);
  const view = new DataView(wav.buffer);
  const sec = 60 / proj.bpm / 4;
  const rms = (fromStep, steps) => {
    const a = 44 + Math.floor((0.05 + fromStep * sec) * 44100) * 4, z = a + Math.floor(steps * sec * 44100) * 4;
    let s = 0, n = 0;
    for (let i = a; i < z && i + 1 < wav.length; i += 2) { const v = view.getInt16(i, true) / 32768; s += v * v; n++; }
    return Math.sqrt(s / n);
  };
  const segs = songSegments(proj);
  const L = totalSteps(proj);
  const intro = segs.find((x) => x.section.type === "intro");
  const hook = segs.find((x) => x.section.type === "hook" && x.section.parts.drums === "full" && x.section.parts.bass === "full");
  return { intro: rms(intro.start, L), hook: rms(hook.start, L) };
});
ok("hook is clearly louder/fuller than the intro", loud.hook > loud.intro * 1.5, `intro ${loud.intro.toFixed(4)} vs hook ${loud.hook.toFixed(4)}`);
console.log("errors:", errors.length ? errors : "none");
await b.close();
