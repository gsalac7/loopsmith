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
for (const m of ["7/8", "6/8", "3/4", "4/4"]) {
  await p.select("select.meter-select", m);
  await sleep(200);
  const s = await p.evaluate(() => { const st = window.__store.getState(); return { meter: st.project.meter, cells: document.querySelectorAll(".drum-row:nth-of-type(2) .cell").length, cap: st.caption?.text }; });
  const spb = { "7/8": 14, "6/8": 12, "3/4": 12, "4/4": 16 }[m];
  ok(`meter ${m}`, s.meter === m && s.cells === spb * 4, `${s.cells} cells | ${s.cap?.slice(0, 80)}`);
  if (m === "7/8") {
    await p.click("button.play");
    await sleep(1500);
    await p.screenshot({ path: `${OUT}/60-drums-7-8.png` });
    await p.keyboard.press("3");
    await sleep(300);
    await p.screenshot({ path: `${OUT}/61-melody-7-8.png` });
    await p.keyboard.press("1");
    await p.keyboard.press(" ");
  }
}
console.log("errors:", errors.length ? errors : "none");
await b.close();
