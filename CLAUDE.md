# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Loopsmith is a browser-only music idea generator (React 19 + Vite + Tone.js + Zustand, no backend). It writes drums, bass, melody and chords that fit together, lets the user edit them, arrange them into a song, and export MIDI/WAV. See README.md for the full feature list.

## Commands

```sh
npm run dev                         # Vite dev server, http://localhost:5173
npm test                            # vitest unit tests (src/lib/**/*.test.ts)
npx vitest run src/lib/song.test.ts # one test file
npx vitest run -t "builds diatonic" # tests matching a name
npm run lint                        # oxlint (config: .oxlintrc.json)
npm run check                       # tsc -b + oxlint + vitest: run before committing
npm run build                       # tsc -b && vite build → dist/ (relative base "./", host anywhere)
npm run e2e                         # all browser suites in headless Chrome
npm run e2e -- song hum             # only the named suites
E2E_AI=1 npm run e2e                # also the AI suite (downloads Magenta models)
E2E_URL=http://localhost:5173 npm run e2e   # reuse a running dev server
```

E2E notes:
- `e2e/run.mjs` starts its own Vite server on port 5199 (`--bypass-lock`, so it can run alongside your dev server), generates a synthetic hum WAV, then runs each `e2e/<suite>.mjs` as a separate Node process with puppeteer-core.
- It needs a local Chrome: macOS default path, otherwise set `CHROME_PATH`.
- Suites print `PASS`/`FAIL` lines plus a final `errors: none` line. The runner counts a suite as failed on any `FAIL|ERROR|SILENT|CLIPPING` line, a non-zero exit, or an errors line other than `errors: none`. New suites must follow this protocol and be added to the `all` list in `run.mjs`.
- Tests drive the app through `window.__store`, the Zustand store, which `src/main.tsx` exposes in dev builds only. Screenshots and downloads go to `e2e/.out/` (gitignored).

TypeScript is strict with `noUnusedLocals`/`noUnusedParameters`, `verbatimModuleSyntax` (use `import type` for type-only imports) and `erasableSyntaxOnly` (no enums, namespaces or parameter properties).

## Architecture

Layers, from pure to impure:

1. **`src/lib/`: pure TypeScript, no browser APIs.** All the unit tests live here. `types.ts` defines the `Project` model, the single serializable object that is the whole document (tracks, chords, key/scale, meter, song arrangement, sounds).
2. **`src/store/`: Zustand state and actions.** `useStore.ts` holds `project` plus undo history and UI state. `actions.ts` holds every user-level operation as plain functions that call the store; components call these instead of mutating the project themselves. `persist.ts` handles localStorage autosave and the idea bank.
3. **`src/audio/`: Tone.js.** Turns a `Project` into sound.
4. **`src/components/`: React UI.** Reads the store and calls actions.

### Time and meter
- All time is in **16th-note steps**. `STEPS_PER_BAR = 16` only holds for 4/4. For loop length use `totalSteps(p)` and `stepsPerBar(meter)` / `meterGrid` from `lib/meter.ts`.
- Meters such as 7/8 have uneven beat groupings (`beats: [4, 4, 6]`), so generators ask the meter where strong beats are instead of assuming every 4 steps.

### Generation pipeline
- Generators (`lib/generators/{drums,bass,melody,chords}.ts`) are **pure functions of settings + chords + a seeded RNG** (`lib/rng.ts`). Each track stores its last `seed`.
- `genres.ts` connects them. `regenerateTrack(p, kind, seed)` rebuilds one track deterministically. `generateBest` runs `TRIES[kind]` takes and keeps the best one by `scoring.ts`. `inspire()` sets up a whole genre loop.
- **Chords drive bass and melody.** `project.chords` (`ChordEvent[]`, root pitch class + intervals) is the harmony. The chords *track's* `notes` are a rendered voicing of it (`renderChordNotes`). When chords change, "Re-fit" calls `regenerateTrack` with the *same* seeds, giving the same ideas over the new harmony.
- Moving a slider re-runs the generator with the stored seed, so it reshapes the same idea instead of replacing it. Keep generators deterministic for a given seed.
- `candidates.ts` is the "4 options" picker and "more like this" breeding: it extracts a track as a `Candidate` and applies it with `applyCandidate`.
- Locked tracks (`track.locked`) must be skipped by any bulk regenerate or inspire.
- `theory.ts` holds scales, modes, diatonic chords, note spelling and fit-to-scale. Modes deliberately avoid accidental dim/aug chords, and minor-feel moods in major keys borrow from the parallel key (README, "Music theory that holds up"). `describe.ts` writes the plain-English captions shown after actions.

### State and undo
- `commit(fn, coalesce?)` applies a `Project → Project` change and pushes undo history. Calls sharing a `coalesce` key within 1 s merge into one undo step, which is how one slider drag becomes one step. `update(fn)` changes the project without history (mixer, tempo, in-progress drags), and `pushHistory(before)` records a drag once it ends.
- Project updates are **immutable**. The audio engine detects changes by reference (`s.project !== prev.project`, `patch !==`), and playback plans are cached in `WeakMap`s keyed on the `notes`/`hits` arrays. Mutating in place breaks both undo and audio.
- Any `commit` closes an open options picker and keeps the candidate being previewed.
- `persist.ts` validates saves (`version: 1`) and fills new fields through `withDefaults`. **When you add a field to `Project`, make it optional or give it a default there**, so older autosaves and bank entries still load.

### Audio
- `patches.ts`: sounds as data (`SynthPatch`, `DrumPatch`), presets, random sound design and kit recipes. A track uses `patch ?? presetPatch(preset)`, so an edited sound overrides its preset.
- `voices.ts` builds Tone synths and kits from patches and applies live parameter changes.
- `rig.ts` is the full instrument + mixer + effects setup for one audio context and schedules **one step at a time**. The same `Rig` class serves live playback and offline export, so exports sound like playback.
- `engine.ts` runs a 16th-note `scheduleRepeat` that reads the *current* project on every tick, so edits are heard on the next step. Audio has to start from a user gesture (`engine.ensure()`).
- `render.ts` renders WAVs offline in ~8 s pieces in parallel and then mixes them. This works around browser automation-event slowdowns.
- Song mode (`lib/song.ts`) derives each section on the fly from the loop (`sectionProject`, `locate`) using per-track variants (off/light/full/alt), so editing the loop updates the whole song. Playback and export flatten through these same functions.

### Lazy-loaded code
`lib/ai/magenta.ts` (TensorFlow + Magenta) and `audio/render.ts` are loaded only through dynamic `import()` in `actions.ts`. Keep them out of static imports so the main bundle stays small. `vite.config.ts` pre-bundles the Magenta ESM entry points so the dev server doesn't reload the page on first AI use.

### UI conventions
- The app is for producers who don't read music. Simple mode (the default) hides note names, roman numerals and advanced tools. Pro mode (`pro` in the store) shows them. Label new controls in plain language (e.g. "Fewer ↔ More notes").
- localStorage keys use the `loopsmith:` prefix: `loopsmith:project:v1`, `loopsmith:bank:v1`, `loopsmith:pro`, `loopsmith:welcomed`.
