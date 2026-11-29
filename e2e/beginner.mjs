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
await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: "networkidle0" });
await p.waitForFunction(() => window.__store);
ok("welcome shows on first visit", !!(await p.$(".genre-cards")));
await p.screenshot({ path: `${OUT}/50-welcome.png` });
await p.evaluate(() => [...document.querySelectorAll(".genre-card")].find(c => c.textContent.includes("Lo-fi")).click());
await sleep(1200);
const s1 = await p.evaluate(() => ({ playing: window.__store.getState().playing, genre: window.__store.getState().project.genre, caption: window.__store.getState().caption?.text, welcome: !!document.querySelector(".genre-cards") }));
ok("genre card starts a lo-fi loop playing", s1.playing && s1.genre === "lofi" && !s1.welcome, s1.caption);
await p.screenshot({ path: `${OUT}/51-after-welcome.png` });
await p.reload({ waitUntil: "networkidle0" });
ok("welcome doesn't come back", !(await p.$(".genre-cards")));
for (const k of ["melody", "bass"]) {
  await p.evaluate((k) => window.__store.getState().set({ selected: k }), k);
  await sleep(150);
  await p.click(".gen-main .btn.primary");
  await sleep(250);
  const cap = await p.$eval(".caption span", e => e.textContent).catch(() => null);
  ok(`${k}: caption after Generate`, !!cap, cap ?? "");
  await p.screenshot({ path: `${OUT}/52-simple-${k}.png` });
}
// Mood picker
await p.click(".mood-menu > .btn");
await sleep(200);
await p.screenshot({ path: `${OUT}/53-mood-picker.png` });
const before = await p.evaluate(() => window.__store.getState().project.scale);
await p.evaluate(() => [...document.querySelectorAll(".mood-option")].find(o => o.textContent.includes("Dreamy")).click());
const after = await p.evaluate(() => ({ scale: window.__store.getState().project.scale, cap: window.__store.getState().caption?.text }));
ok("mood picker changes scale", after.scale === "lydian" && before !== "lydian", after.cap);
// Pro mode
await p.evaluate(() => window.__store.getState().set({ pro: true }));
await sleep(200);
ok("pro shows roman numerals", !!(await p.$(".chord-chip .roman")));
await p.screenshot({ path: `${OUT}/54-pro-melody.png` });
await p.evaluate(() => window.__store.getState().set({ pro: false })); await sleep(150);
ok("simple hides roman numerals", !(await p.$(".chord-chip .roman")));
// Options with tags
await p.click(".options-btn");
await sleep(200);
const tags = await p.$$eval(".option .tag", els => els.map(e => e.textContent));
ok("options show plain-language tags", tags.length >= 2, tags.slice(0, 6).join(", "));
await p.screenshot({ path: `${OUT}/55-options-simple.png` });
await p.keyboard.press("Escape");
console.log("errors:", errors.length ? errors : "none");
await b.close();
