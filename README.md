# Loopsmith

An idea generator for music producers. Loopsmith writes basslines, melodies, chord progressions and drum grooves that fit together, lets you shape them by hand, and gets them into your DAW as MIDI or audio.

It is a ground-up rewrite of my master's project, [SampleMusicTool (Harmonix)](https://github.com/gsalac7/SampleMusicTool).

## Features

**Made for people who don't read music**
- **Welcome screen:** pick a genre card and a full loop starts playing.
- **Plain-English captions** after every action explain what was made, for example "Catchy hook with about 6 notes per bar, repeats a phrase so it sticks in your head, follows your chords (Am → F → Dm → Em), and ends on a resolved, home note."
- **Mood instead of theory:** key and scale are one picker ("Dark & emotional", "Smooth & soulful", "Dreamy & floating"…), with the moods that suit your genre listed first.
- **Sliders with plain ends:** "Fewer ↔ More notes", "Smooth ↔ Jumpy", "Keeps changing ↔ Catchy".
- **Simple / Pro switch.** Simple hides note names, roman numerals and advanced tools; Pro shows everything.
- **Visual cues:** the chord playing right now lights up, shaded rows mark that chord's notes, ⌂ marks the home note, and "Only show notes that fit" hides notes that would clash.


**Generate**
- **Inspire me.** Pick a genre (Trap, UK Drill, Lo-fi, Boom Bap, House, Techno, Drum & Bass, Afrobeats, Reggaeton, Synthwave, R&B, Pop) to get a full loop: tempo, key, sounds, chords, drums, bass and melody.
- **Lock tracks** you like. Inspire and regenerate leave locked tracks alone.
- **Chords drive everything.** The progression comes from a mood (Pop Anthem, Dark Trap, Lo-fi ii–v–i…), and the bass and melody generators follow it. Strong beats land on chord tones.
- **Drums:** 12 genre grooves with complexity, bar-to-bar variation, end-of-loop fills and trap hi-hat rolls.
- **Bass:** 808 glides, lock-to-kick, acid 303, walking, funk, house offbeat, dembow, octave pulse, root notes.
- **Melody:** catchy hooks (call-and-response motifs), flowing leads, arpeggios, syncopated plucks, counter-melodies.
- **Generate many, keep the best.** Every Generate tries 30–60 takes and keeps the one that scores highest on musical rules: chord tones on strong beats, leaps that resolve, catchy repetition, a resolved ending, bass locked to the kick, groove consistency.
- **🔀 Show 4 options:** audition four distinct takes in the loop, keep one, or **♥ More like this** to breed variations of your favorite.
- **Every generation has a seed.** Moving a slider re-shapes the same idea instead of replacing it.
- **Optional AI (Google Magenta)**, downloaded only when you first use it:
  - AI groove, and "similar" grooves that keep your groove's character
  - AI melody and "similar" melodies, moved into your key with their shape preserved
  - AI improvisation over your exact chord progression
  - AI continuation of the melody you started
  - AI trio: melody, bass and drums written together

**Music theory that holds up**
- Modes are built the way producers use them: plain major/minor chords plus each mode's color chord (Dorian's bright IV, Phrygian's dark ♭II, harmonic minor's major V), with no accidental diminished or augmented chords.
- Minor-feel moods in a major key (and the reverse) borrow from the parallel key, as the mood name promises.
- Pentatonic and blues melodies stay in their 5–6 notes, even over full chords.
- Notes are spelled for the key (D♭ in F minor, C# in E major).

**Shape**
- **Drum grid:** paint with drag, accents with Shift, ghost notes with Alt, rolls with right-click.
- **Piano roll:** draw, move and resize notes. Scale lock hides out-of-key notes, chord tones are highlighted, and right-click on a bass note adds an 808 glide.
- **Chord strip:** click any chord to swap it (diatonic choices, flavors, roots), then re-fit bass and melody to the new chords.
- **Tools:** variation, humanize, transpose by scale step or octave, reverse, invert, double or half time, shift, fit to scale, copy bar 1.
- **Key, scale and loop length are non-destructive.** Changing the key transposes everything, changing the scale keeps each chord's scale degree, and a longer loop repeats the existing content.
- **Mixer:** volume, mute, solo, reverb and dotted-8th echo sends, swing and humanized playback.
- **Undo/redo** for everything. A slider drag counts as one step.

**From loop to song**
- **🎬 Song mode:** sections (Intro, Verse, Build-up, Hook, Bridge, Breakdown, Outro) are variations of your loop. Each track can be Off, Light (e.g. just kick & snare, roots only, a sparse melody), Full, or Alt (hats only, octave up, rhythmic chords), with an optional fill at the end. Edit the loop and every section updates.
- **✨ Auto-arrange** builds a typical structure for your genre. Play from any section, reorder, duplicate, and export the full song as MIDI or WAV.

**Your voice and your hands**
- **🎤 Hum it:** hum or sing a line. After a one-loop count-in, Loopsmith tracks your pitch (YIN), splits it into notes, snaps them to the beat and the key, and moves them into the melody's (or bass's) register.
- **Velocity lane** under the piano roll and drum grid: drag to paint how hard notes play, for example a hi-hat roll swell.
- **Pump (sidechain):** the kick ducks bass, chords or melody, for the classic house/EDM breathing sound.

**Sound design (all synthesized in code)**
- **~30 presets** across Bass, Lead, Pad, Keys, Pluck, Bell, plus sampled piano, electric piano, marimba and strings.
- **Mono or poly for any sound.** Mono plays one note at a time with glide (legato on the keyboard too); poly plays chords.
- **Two synth engines:** analog (oscillators → resonant filter with its own envelope) and FM (bells, electric pianos, growls).
- **🎛 Sound tab:** waveform, unison voices and detune, octave, filter type/cutoff/resonance/envelope amount, amp and filter ADSR (with envelope views), LFO to filter, pitch or volume, glide, drive, chorus, volume. Simple mode shows 8 plain macros instead: Brightness, Attack, Length, Width, Grit, Wobble, Glide, Volume.
- **🎲 New random sound** designs a patch from scratch with musical rules for the track's category.
- **6 synthesized drum kits** (808, 909, Techno, Lo-fi, Trap Hard, Minimal) plus 4 sample kits, with per-drum Tune, Length and Level and kit-wide Drive and bit-Crush.
- Knob edits update the playing sound live, presets are level-matched, and edited sounds are saved with your idea.
- **Time signatures:** 4/4, 3/4, 6/8, 12/8, 5/4 and 7/8. Grooves, basslines and melodies adapt to the beat grouping.

**Play and export**
- Play live from the computer keyboard (A–K row), a MIDI controller (hot-plug), or the on-screen keyboard. Record into any track while the loop plays.
- Export MIDI for all tracks or a single track, or a WAV render of the loop.
- **Drag a track's ⠿ MIDI handle** straight onto your desktop or into your DAW (Chrome/Edge).
- **Idea bank:** save and reload ideas. Your current work autosaves.

## Quick start

```sh
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```sh
npm test           # unit tests for theory, generators, transforms and MIDI
npm run e2e        # browser tests in headless Chrome (starts its own dev server)
E2E_AI=1 npm run e2e   # ...including the AI suite (downloads models)
npm run lint       # oxlint
npm run check      # types + lint + tests
npm run build      # production build in dist/ (static, host anywhere)
```

Use a Chromium-based browser for MIDI input and drag-to-DAW. Everything else works in any modern browser.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play / stop |
| Enter | Generate the selected track |
| V | Variation |
| B | Show 4 options |
| I | Inspire me |
| 1–4 | Select drums / bass / melody / chords |
| M | Mute selected track |
| R | Record |
| A W S E D F T G Y H U J K O L P | Play notes |
| Z / X | Octave down / up |
| ⌘Z / ⇧⌘Z | Undo / redo |

## How it works

```
src/
  lib/                 Pure TypeScript, no browser APIs, fully unit-tested
    types.ts           Project model (time is in 16th-note steps)
    theory.ts          Scales, diatonic chords, naming/spelling, voice leading, fitting
    rng.ts             Seeded RNG, so every idea can be reproduced
    generators/        drums, bass, melody, chords, genres (Inspire), transforms,
                       scoring (musical quality), candidates (options & breeding)
    midi.ts            MIDI export/import, drag-to-DAW
    song.ts            Song sections derived from the loop, timeline, flattening
    pitch.ts           YIN pitch detection and hummed-pitch → notes
    meter.ts           Time signatures and beat groupings
    ai/magenta.ts      Lazy-loaded Magenta models and conversions
  audio/
    patches.ts         Sound presets as data, random sound design, drum kit recipes
    voices.ts          Builds Tone.js synths/kits from patches; live parameter updates
    rig.ts             Tracks' instruments, mixer, effects; schedules one step at a time
    engine.ts          Live transport, reads the current project every 16th note
    render.ts          Offline WAV rendering (parallel pieces) using the same rig as playback
    hum.ts             Microphone recording for hum-to-melody
    input.ts           MIDI controllers and computer keyboard
  store/               Zustand state, undo/redo, autosave, actions
  components/          React UI
```

Design choices:
- **The generators are pure functions** of `(settings, chords, seed)`. That makes them testable and makes "same idea, new settings" possible.
- **The audio engine reads the project every step** instead of rebuilding sequences, so edits are heard on the next 16th note. Playback plans are cached per notes array.
- **AI is optional and lazy.** TensorFlow and the models load only when you click an AI button. The models run locally in the browser.
- **One rig** (the instrument and mixer setup) serves both live playback and offline WAV export.

## Credits

- [Tone.js](https://tonejs.github.io/) for audio, [@tonejs/midi](https://github.com/Tonejs/Midi) for MIDI files
- [Magenta.js](https://magenta.tensorflow.org/) models by Google (MusicVAE, MusicRNN, ImprovRNN)
- Sampled instruments and 4 sample drum kits carried over from the original Harmonix project; all synths and synth kits are generated in code
