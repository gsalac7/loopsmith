import { describe, expect, it } from "vitest";
import { createRng } from "./rng";
import { DRUM_KITS, kitPatch, PRESET_CATEGORIES, presetPatch, randomDrumPatch, randomPatch, structureKey, SYNTH_PRESETS } from "../audio/patches";

describe("sound patches", () => {
  it("every category has presets, with both mono and poly sounds overall", () => {
    for (const c of PRESET_CATEGORIES) expect(Object.values(SYNTH_PRESETS).some((p) => p.category === c), c).toBe(true);
    const all = Object.values(SYNTH_PRESETS).map((p) => p.patch);
    expect(all.some((p) => !p.poly)).toBe(true);
    expect(all.some((p) => p.poly)).toBe(true);
    expect(all.some((p) => p.engine === "fm")).toBe(true);
    expect(Object.values(SYNTH_PRESETS).length).toBeGreaterThanOrEqual(25);
  });

  it("presets are sane", () => {
    for (const [id, { patch: p }] of Object.entries(SYNTH_PRESETS)) {
      expect(p.filter.cutoff, id).toBeGreaterThan(20);
      expect(p.amp.s, id).toBeGreaterThanOrEqual(0);
      expect(p.amp.s, id).toBeLessThanOrEqual(1);
      expect(p.unison, id).toBeGreaterThanOrEqual(1);
      expect(p.volume, id).toBeLessThan(6);
      if (p.engine === "sampler") expect(p.sample, id).toBeTruthy();
    }
  });

  it("presetPatch returns an independent copy", () => {
    const a = presetPatch("808");
    a.filter.cutoff = 1;
    expect(presetPatch("808").filter.cutoff).not.toBe(1);
  });

  it("random sounds stay in musical ranges and are reproducible", () => {
    for (const cat of ["Bass", "Lead", "Pad", "Keys", "Pluck", "Bell"] as const) {
      for (let seed = 1; seed < 30; seed++) {
        const p = randomPatch(cat, createRng(seed));
        expect(p.filter.cutoff, cat).toBeGreaterThan(50);
        expect(p.filter.cutoff, cat).toBeLessThan(16000);
        expect(p.unison).toBeGreaterThanOrEqual(1);
        expect(p.unison).toBeLessThanOrEqual(5);
        if (cat === "Bass") expect(p.poly).toBe(false);
        if (cat === "Pad") expect(p.poly).toBe(true);
      }
      expect(randomPatch(cat, createRng(5))).toEqual(randomPatch(cat, createRng(5)));
    }
  });

  it("knob-level edits don't change the structure key (so they update live)", () => {
    const p = presetPatch("acid");
    const k = structureKey(p);
    p.filter.cutoff = 900; p.amp.r = 1; p.drive = 0.7; p.chorus = 0.3; p.detune = 10; p.glide = 0.2;
    expect(structureKey(p)).toBe(k);
    p.wave = "square";
    expect(structureKey(p)).not.toBe(k);
  });

  it("drum kits: synth kits define all 9 lanes; random character stays in range", () => {
    for (const [id, k] of Object.entries(DRUM_KITS)) if (k.synth) expect(k.lanes?.length, id).toBe(9);
    const r = randomDrumPatch(kitPatch("synth909"), createRng(3));
    for (const t of r.tune) expect(Math.abs(t)).toBeLessThanOrEqual(5);
    for (const d of r.decay) expect(d).toBeGreaterThan(0.5);
  });
});
