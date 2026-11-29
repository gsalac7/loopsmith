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
const S = () => p.evaluate(() => { const s = window.__store.getState(); return { tracks: s.project.tracks, past: s.past.length, pro: s.pro }; });

// Start audio so live updates run through the rig.
await p.click("button.play");
await sleep(800);

// Bass, simple mode
await p.keyboard.press("2");
await p.evaluate(() => [...document.querySelectorAll(".tabs button")].find(b => b.textContent.includes("Sound")).click());
await sleep(300);
ok("sound tab opens", !!(await p.$(".sound-editor")));
const knobs = await p.$$eval(".knob-label", els => els.map(e => e.textContent));
ok("simple mode shows macro knobs", knobs.includes("Brightness") && knobs.includes("Grit") && !knobs.includes("Resonance"), knobs.join(", "));
await p.screenshot({ path: `${OUT}/70-sound-simple-bass.png` });

// Drag the Brightness knob up -> cutoff rises, one undo step
const before = await S();
const k = await p.$(".knob svg[aria-label='Brightness']");
const kb = await k.boundingBox();
await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2);
await p.mouse.down();
await p.mouse.move(kb.x + kb.width / 2, kb.y - 60, { steps: 10 });
await p.mouse.up();
await sleep(200);
let s = await S();
const cutBefore = before.tracks.bass.patch?.filter.cutoff;
ok("knob drag edits the patch", s.tracks.bass.patch && s.tracks.bass.patch.filter.cutoff > (cutBefore ?? 300), `cutoff ${Math.round(s.tracks.bass.patch?.filter.cutoff)}`);
ok("knob drag is one undo step", s.past === before.past + 1, `${before.past} -> ${s.past}`);
ok("track shows edited mark", !!(await p.$(".track.bass .edited-dot")));
await p.evaluate(() => window.__store.getState().undo());
s = await S();
ok("undo restores the preset sound", !s.tracks.bass.patch);

// Keyboard on knob
await p.evaluate(() => document.querySelector(".knob svg[aria-label='Grit']").focus());
for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowUp");
s = await S();
ok("arrow keys turn a knob", (s.tracks.bass.patch?.drive ?? 0) > 0, `drive ${s.tracks.bass.patch?.drive}`);

// Random sound
await p.evaluate(() => [...document.querySelectorAll(".sound-head .btn.primary")][0].click());
await sleep(300);
s = await S();
ok("random bass sound is mono", s.tracks.bass.patch && s.tracks.bass.patch.poly === false);

// Pro mode, melody: full synth
await p.evaluate(() => window.__store.getState().set({ pro: true, selected: "melody" }));
await sleep(300);
const proKnobs = await p.$$eval(".knob-label", els => els.map(e => e.textContent));
ok("pro shows the full synth", ["Cutoff", "Resonance", "Attack", "Release", "Rate", "Chorus"].every(x => proKnobs.includes(x)), `${proKnobs.length} knobs`);
// Toggle mono and switch engine to FM, then pick a wave (structural changes rebuild voices)
await p.evaluate(() => [...document.querySelectorAll(".seg[aria-label='Voice mode'] button")].find(b => b.textContent === "Mono").click());
await sleep(200);
await p.evaluate(() => [...document.querySelectorAll(".seg[aria-label='Engine'] button")].find(b => b.textContent === "FM").click());
await sleep(300);
s = await S();
ok("mono + FM engine", s.tracks.melody.patch?.poly === false && s.tracks.melody.patch?.engine === "fm");
const fmKnobs = await p.$$eval(".knob-label", els => els.map(e => e.textContent));
ok("FM controls appear", fmKnobs.includes("Ratio") && fmKnobs.includes("FM amount"));
await p.screenshot({ path: `${OUT}/71-sound-pro-melody-fm.png` });
// Play notes on the edited sound while the loop runs (live update path)
await p.keyboard.down("a"); await sleep(150); await p.keyboard.down("g"); await sleep(250); await p.keyboard.up("g"); await p.keyboard.up("a");

// Chords: pick a pad preset from the sound editor, analog
await p.evaluate(() => window.__store.getState().set({ selected: "chords" }));
await sleep(200);
await p.select(".sound-head select", "superSaw");
await sleep(300);
s = await S();
ok("preset picker sets the preset", s.tracks.chords.preset === "superSaw" && !s.tracks.chords.patch);
await p.screenshot({ path: `${OUT}/72-sound-pro-chords.png` });

// Drums kit editor
await p.evaluate(() => window.__store.getState().set({ selected: "drums" }));
await sleep(300);
ok("drum editor shows 9 drums", (await p.$$(".drum-strip")).length === 9);
await p.select(".sound-head select", "synth909");
await sleep(200);
await p.evaluate(() => document.querySelector(".drum-strip:first-child .knob svg[aria-label='Tune']").focus());
for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowDown");
s = await S();
ok("drum tune edit", s.tracks.drums.preset === "synth909" && s.tracks.drums.drumPatch?.tune[0] === -3, `tune ${s.tracks.drums.drumPatch?.tune[0]}`);
await p.evaluate(() => document.querySelector(".synth-panel .knob svg[aria-label='Crush']").focus());
for (let i = 0; i < 30; i++) await p.keyboard.press("ArrowUp");
s = await S();
ok("kit crush edit", (s.tracks.drums.drumPatch?.crush ?? 0) > 0.2, `crush ${s.tracks.drums.drumPatch?.crush}`);
await p.screenshot({ path: `${OUT}/73-sound-drums.png` });
await sleep(1200); // let the loop play with the edited kit
await p.keyboard.press(" ");
console.log("errors:", errors.length ? errors : "none");
await b.close();
