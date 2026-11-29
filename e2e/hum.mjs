import puppeteer from "puppeteer-core";
const [OUT, WAV] = process.argv.slice(2);
const b = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH, headless: true,
  args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}`],
});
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
// Slow it down so one loop is long enough to hum a phrase: 4 bars at 100 BPM = 9.6 s
await p.evaluate(() => window.__store.getState().update((pr) => ({ ...pr, bpm: 100 })));
await p.evaluate(() => window.__store.getState().set({ selected: "melody" }));
await sleep(300);
// Replace the mic with a live synthesized voice singing C5 E5 G5 E5 A5 G5 E5 C5 (0.38 s on, 0.12 s off), looping.
await p.evaluate(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 0.5, 0.25, 0.12])));
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
    const vibGain = ctx.createGain(); vibGain.gain.value = 3; vib.connect(vibGain).connect(osc.detune);
    const amp = ctx.createGain(); amp.gain.value = 0;
    osc.connect(amp).connect(dest);
    const notes = [72, 76, 79, 76, 81, 79, 76, 72];
    const t0 = ctx.currentTime + 0.05;
    for (let i = 0; i < 160; i++) {
      const t = t0 + i * 0.5, hz = 440 * Math.pow(2, (notes[i % notes.length] - 69) / 12);
      osc.frequency.setValueAtTime(hz, t);
      amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(0.4, t + 0.02);
      amp.gain.setValueAtTime(0.4, t + 0.35); amp.gain.linearRampToValueAtTime(0, t + 0.38);
    }
    osc.start(); vib.start();
    return dest.stream;
  };
});
await p.click(".hum-btn");
await sleep(200);
ok("hum panel opens", !!(await p.$(".modal")));
await p.screenshot({ path: `${OUT}/95-hum-intro.png` });
await p.evaluate(() => [...document.querySelectorAll(".modal .btn.primary")].find((b) => b.textContent.includes("Start")).click());
await sleep(2500);
const countin = await p.$eval(".hum-status", (e) => e.textContent).catch(() => "");
ok("count-in shows", /Get ready/.test(countin), countin);
const melodyMuted = await p.evaluate(() => window.__store.getState().project.tracks.melody.mute);
ok("melody muted while humming", melodyMuted === true);
await sleep(9000);
const rec = await p.$eval(".hum-status", (e) => e.textContent).catch(() => "");
let live = "—";
for (let i = 0; i < 10 && live === "—"; i++) { live = await p.$eval(".hum-pitch", (e) => e.textContent).catch(() => "—"); await sleep(70); }
ok("recording phase with live pitch", /Hum now/.test(rec) && live !== "—", `${rec} | live note ${live}`);
await p.screenshot({ path: `${OUT}/96-hum-live.png` });
await p.waitForFunction(() => /Heard|didn't catch/.test(document.querySelector(".modal")?.textContent ?? ""), { timeout: 20000 });
const heard = await p.$eval(".modal .welcome-lead", (e) => e.textContent);
ok("review shows heard notes", /Heard \d+ notes/.test(heard), heard);
await p.screenshot({ path: `${OUT}/97-hum-review.png` });
await p.evaluate(() => [...document.querySelectorAll(".modal .btn.primary")].find((b) => b.textContent.includes("Keep")).click());
await sleep(200);
const s = await p.evaluate(() => { const st = window.__store.getState(); return { notes: st.project.tracks.melody.notes, mute: st.project.tracks.melody.mute, caption: st.caption?.text }; });
const pcs = new Set(s.notes.map((n) => n.pitch % 12));
const sung = new Set([0, 4, 7, 9]); // C E G A
ok("kept notes are the sung pitches", s.notes.length >= 6 && [...pcs].every((x) => sung.has(x)), `${s.notes.length} notes, pitch classes ${[...pcs].join(",")}`);
ok("notes land on the grid in the melody register", s.notes.every((n) => Number.isInteger(n.start) && n.pitch >= 60 && n.pitch <= 90));
ok("melody unmuted afterwards", s.mute === false);
ok("caption explains", /humming/.test(s.caption ?? ""), s.caption?.slice(0, 80));
console.log("errors:", errors.length ? errors : "none");
await b.close();
