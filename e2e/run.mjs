// Runs every browser test suite against a fresh dev server and prints one summary.
//   npm run e2e              all suites except AI (which downloads models from the internet)
//   E2E_AI=1 npm run e2e     include the AI suite
//   npm run e2e -- song hum  only these suites
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(root, ".out");
fs.mkdirSync(out, { recursive: true });
const PORT = 5199;
// Reuse a running dev server if you pass E2E_URL; otherwise start our own on PORT.
const external = !!process.env.E2E_URL;
process.env.E2E_URL ??= `http://localhost:${PORT}`;
process.env.CHROME_PATH ??= process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome";

const all = ["interaction", "options", "beginner", "meter", "sound-editor", "pump-velocity", "song", "hum", "sound-levels", ...(process.env.E2E_AI ? ["ai"] : [])];
const only = process.argv.slice(2);
const suites = only.length ? all.filter((s) => only.includes(s)) : all;

execFileSync("node", [path.join(root, "make-hum-wav.mjs"), path.join(out, "hum.wav")]);
// --bypass-lock: Vite normally refuses a second dev server for the same project (yours may be running).
const server = external ? null : spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--bypass-lock"], { cwd: path.join(root, ".."), stdio: "ignore", detached: true });
const stopServer = () => { try { if (server) process.kill(-server.pid); } catch { /* already gone */ } };
process.on("exit", stopServer);
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(process.env.E2E_URL)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 500));
}

let failed = 0;
for (const suite of suites) {
  const shots = path.join(out, suite);
  fs.mkdirSync(shots, { recursive: true });
  const second = suite === "hum" ? path.join(out, "hum.wav") : path.join(shots, "downloads");
  const started = Date.now();
  const result = await new Promise((resolve) => {
    let text = "";
    const child = spawn("node", [path.join(root, `${suite}.mjs`), shots, second], { env: process.env });
    child.stdout.on("data", (d) => (text += d));
    child.stderr.on("data", (d) => (text += d));
    child.on("close", (code) => resolve({ code, text }));
  });
  const pass = (result.text.match(/^PASS/gm) ?? []).length + (result.text.match(/^ok /gm) ?? []).length;
  const fails = result.text.split("\n").filter((l) => /^(FAIL|ERROR|SILENT|CLIPPING)/.test(l));
  const errorsLine = result.text.split("\n").find((l) => l.startsWith("errors:")) ?? "";
  const ok = result.code === 0 && fails.length === 0 && errorsLine === "errors: none";
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${suite.padEnd(14)} ${pass} checks  ${((Date.now() - started) / 1000).toFixed(0)}s`);
  if (!ok) console.log(result.text.split("\n").filter((l) => !/^(PASS|ok )/.test(l)).slice(0, 15).map((l) => `    ${l}`).join("\n"));
}
stopServer();
console.log(failed ? `\n${failed} suite(s) failed` : `\nAll ${suites.length} suites passed`);
process.exit(failed ? 1 : 0);
