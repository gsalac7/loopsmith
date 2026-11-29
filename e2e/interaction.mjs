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
const S = (fn, ...a) => p.evaluate(fn, ...a);
const ok = (name, cond, extra = "") => console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);

await p.goto(process.env.E2E_URL, { waitUntil: "networkidle0" });
await S(() => { localStorage.clear(); localStorage.setItem("loopsmith:welcomed", "1"); });
await p.reload({ waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);
const proj = () => S(() => window.__store.getState().project);

// 1. Inspire
const before = await proj();
await p.select(".inspire select", "house");
await p.click(".inspire .btn.primary");
let after = await proj();
ok("inspire changes loop", JSON.stringify(after.tracks.melody.notes) !== JSON.stringify(before.tracks.melody.notes), `genre=${after.genre} bpm=${after.bpm} key=${after.key} ${after.scale}`);
ok("inspire house drums", after.tracks.drums.settings.genre === "house");

// 2. Drum cell toggle + undo/redo
await p.keyboard.press("1");
await sleep(200);
const hitsBefore = (await proj()).tracks.drums.hits.length;
const cell = await p.$('.drum-row:nth-of-type(7) .cell:nth-of-type(4)');
const pressed = await cell.evaluate(el => el.getAttribute("aria-pressed"));
await cell.click();
const hitsAfter = (await proj()).tracks.drums.hits.length;
ok("drum cell toggles", hitsAfter === hitsBefore + (pressed === "true" ? -1 : 1), `${hitsBefore} -> ${hitsAfter}`);
await S(() => window.__store.getState().undo());
ok("undo drum toggle", (await proj()).tracks.drums.hits.length === hitsBefore);
await S(() => window.__store.getState().redo());
ok("redo drum toggle", (await proj()).tracks.drums.hits.length === hitsAfter);
// drag-paint across 4 cells on the ride lane = 1 undo step
const histBefore = await S(() => window.__store.getState().past.length);
const c1 = await (await p.$('.drum-row:nth-of-type(7) .cell:nth-of-type(10)')).boundingBox();
await p.mouse.move(c1.x + 4, c1.y + 4); await p.mouse.down();
await p.mouse.move(c1.x + 4 + c1.width * 3, c1.y + 4, { steps: 8 }); await p.mouse.up();
const histAfter = await S(() => window.__store.getState().past.length);
ok("drag-paint is one undo step", histAfter === histBefore + 1, `${histBefore}->${histAfter}`);

// 3. Piano roll draw / move / delete on melody
await p.keyboard.press("3");
await sleep(300);
await S(() => window.__store.getState().commit(pr => ({ ...pr, tracks: { ...pr.tracks, melody: { ...pr.tracks.melody, notes: [] } } })));
await sleep(100);
const grid = await p.$(".roll-grid");
const box = await grid.boundingBox();
const vis = await p.$eval(".roll-scroll", el => ({ top: el.getBoundingClientRect().top, h: el.clientHeight }));
const y = vis.top + vis.h / 2;
const cw = box.width / ((await proj()).bars * 16);
await p.mouse.click(box.x + cw * 0.5, y);
let mel = (await proj()).tracks.melody.notes;
ok("click draws a note", mel.length === 1, JSON.stringify(mel[0]));
await p.mouse.move(box.x + cw * 0.5, y); await p.mouse.down(); await p.mouse.move(box.x + cw * 4.5, y, { steps: 6 }); await p.mouse.up();
mel = (await proj()).tracks.melody.notes;
ok("drag moves the note", mel.length === 1 && mel[0].start === 4, JSON.stringify(mel[0]));
// resize from the right edge: note is 2 steps (1/8) long at start 4 -> edge at 6
await p.mouse.move(box.x + cw * 6 - 2, y); await p.mouse.down(); await p.mouse.move(box.x + cw * 9.5, y, { steps: 6 }); await p.mouse.up();
mel = (await proj()).tracks.melody.notes;
ok("edge drag resizes", mel.length === 1 && mel[0].dur >= 5, JSON.stringify(mel[0]));
await p.mouse.click(box.x + cw * 4.5, y);
ok("click deletes the note", (await proj()).tracks.melody.notes.length === 0);

// 4. Generate + settings regenerate
await p.click(".gen-main .btn.primary");
ok("generate melody", (await proj()).tracks.melody.notes.length > 0);
const seedBefore = (await proj()).tracks.melody.seed;
const notesBefore = JSON.stringify((await proj()).tracks.melody.notes);
await p.select(".genpanel select", (await proj()).tracks.melody.settings.style === "counter" ? "lead" : "counter");
after = await proj();
ok("style change regenerates with same seed", after.tracks.melody.settings.style !== JSON.parse(notesBefore).style && after.tracks.melody.seed === seedBefore && JSON.stringify(after.tracks.melody.notes) !== notesBefore);

// 5. Chord edit -> refit
await p.keyboard.press("4");
await sleep(200);
await p.click(".chord-chip");
await sleep(150);
const firstChord = (await proj()).chords[0];
const chips = await p.$$(".chord-picker .chip-row:first-of-type .chip");
await chips[3].click();
await sleep(100);
const editedChord = (await proj()).chords[0];
ok("chord picker changes chord", editedChord.root !== firstChord.root || JSON.stringify(editedChord.intervals) !== JSON.stringify(firstChord.intervals), `${firstChord.root}->${editedChord.root}`);
await p.keyboard.press("Escape");
const refit = await p.$(".btn.refit");
ok("refit button appears", !!refit);
await p.screenshot({ path: `${OUT}/10-chords-edited.png` });
if (refit) { await refit.click(); ok("refit clears flag", !(await S(() => window.__store.getState().chordsDirty))); }

// 6. Key / scale / bars
const k0 = await proj();
await p.click(".mood-menu > .btn");
await sleep(150);
const newKey = k0.key === 2 ? 4 : 2;
await p.evaluate((k) => document.querySelectorAll(".key-grid .chip")[k].click(), newKey);
const k1 = await proj();
ok("key change transposes", k1.key === newKey && k1.tracks.melody.notes[0].pitch !== k0.tracks.melody.notes[0].pitch);
await p.evaluate(() => [...document.querySelectorAll(".mood-option")].find(o => o.textContent.includes("Smooth & soulful")).click());
ok("scale change", (await proj()).scale === "dorian");
await p.click(".seg[aria-label='Loop length in bars'] button:nth-child(4)");
const b8 = await proj();
ok("8 bars tiles content", b8.bars === 8 && Math.max(...b8.tracks.drums.hits.map(h => h.step)) >= 64);
await p.click(".seg[aria-label='Loop length in bars'] button:nth-child(3)");
ok("back to 4 bars", (await proj()).bars === 4);

// 7. Play + record with computer keyboard
await p.keyboard.press("3");
await S(() => window.__store.getState().commit(pr => ({ ...pr, tracks: { ...pr.tracks, melody: { ...pr.tracks.melody, notes: [] } } })));
await p.click("button.play");
await sleep(1200);
await p.keyboard.press("r");
await p.keyboard.down("a"); await sleep(400); await p.keyboard.up("a");
await sleep(200);
await p.keyboard.down("g"); await sleep(250); await p.keyboard.up("g");
await sleep(300);
const rec = (await proj()).tracks.melody.notes;
ok("recording captures notes", rec.length === 2, JSON.stringify(rec.map(n => [n.pitch, n.start, n.dur])));
await p.keyboard.press("r");
await p.screenshot({ path: `${OUT}/11-playing-melody.png` });
await p.keyboard.press(" ");
await sleep(200);
ok("space stops", !(await S(() => window.__store.getState().playing)));

// 8. Exports
await p.evaluate(() => [...document.querySelectorAll(".menu > .btn")].find(b => b.textContent.includes("Export")).click());
await p.evaluate(() => [...document.querySelectorAll(".menu-pop button")].find(b => b.textContent.includes("all tracks")).click());
await sleep(800);
await p.evaluate(() => [...document.querySelectorAll(".menu > .btn")].find(b => b.textContent.includes("Export")).click());
await p.evaluate(() => [...document.querySelectorAll(".menu-pop button")].find(b => b.textContent.includes("WAV")).click());
for (let i = 0; i < 60; i++) { await sleep(500); if (fs.readdirSync(DL).some(f => f.endsWith(".wav"))) break; }
const files = fs.readdirSync(DL).map(f => `${f} (${fs.statSync(`${DL}/${f}`).size} bytes)`);
ok("exports downloaded", files.some(f => f.includes(".mid")) && files.some(f => f.includes(".wav")), files.join(", "));

// 9. Idea bank
await p.evaluate(() => [...document.querySelectorAll(".group.right .btn")].find(b => b.textContent.includes("Ideas")).click());
await sleep(200);
await p.evaluate(() => document.querySelector(".modal .btn.primary").click());
await sleep(200);
ok("idea saved", (await p.$$(".bank li:not(.empty)")).length === 1);
await p.keyboard.press("Escape");

// 10. Every track: generate & variation; every genre: inspire
for (const k of ["drums", "bass", "melody", "chords"]) {
  await S((k) => window.__store.getState().set({ selected: k }), k);
  await sleep(100);
  await p.keyboard.press("Enter");
  await p.keyboard.press("v");
}
const genres = await p.$$eval(".inspire select option", os => os.map(o => o.value));
for (const g of genres) { await p.select(".inspire select", g); await p.click(".inspire .btn.primary"); }
ok("all genres inspire without errors", errors.length === 0, `${genres.length} genres`);

await S(() => window.__store.getState().set({ selected: "drums" }));
await p.select(".inspire select", "trap");
await p.click(".inspire .btn.primary");
for (const k of ["drums", "bass", "melody", "chords"]) {
  await S((k) => window.__store.getState().set({ selected: k }), k);
  await sleep(250);
  await p.screenshot({ path: `${OUT}/20-${k}.png` });
}
console.log("errors:", errors.length ? errors : "none");
await b.close();
