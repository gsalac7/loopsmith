import type { Rng } from "../rng";
import type { DrumGenre, DrumHit, DrumSettings } from "../types";
import { mapFrom44, meterGrid, type Grid } from "../meter";

export const DRUM_LANES = [
  { id: "kick", name: "Kick", gm: 36 },
  { id: "snare", name: "Snare", gm: 38 },
  { id: "clap", name: "Clap", gm: 39 },
  { id: "hihat", name: "Closed Hat", gm: 42 },
  { id: "openhat", name: "Open Hat", gm: 46 },
  { id: "ride", name: "Ride", gm: 51 },
  { id: "tomLow", name: "Low Tom", gm: 45 },
  { id: "tomMid", name: "Mid Tom", gm: 47 },
  { id: "tomHigh", name: "High Tom", gm: 50 },
] as const;

export const LANE = { kick: 0, snare: 1, clap: 2, hihat: 3, openhat: 4, ride: 5, tomLow: 6, tomMid: 7, tomHigh: 8 } as const;

/**
 * Patterns are one bar of 16 steps per lane. Each character is a hit probability:
 * '.' = never, '1'..'9' = 10%..100% (9 means always).
 */
interface GenreDef {
  name: string;
  lanes: Partial<Record<keyof typeof LANE, string>>;
  /** Probability that a hat hit becomes a roll (2-4 hits inside the step). */
  hatRolls?: number;
  rollSizes?: number[];
  fill: "snare" | "toms" | "hats" | "kick";
}

export const DRUM_GENRES: Record<DrumGenre, GenreDef> = {
  trap: {
    name: "Trap",
    lanes: {
      kick: "9..3..7...6..3..",
      snare: "........9.......",
      clap: "........7.......",
      hihat: "9494949494949494",
      openhat: "..............3.",
    },
    hatRolls: 0.22, rollSizes: [2, 3, 4], fill: "hats",
  },
  drill: {
    name: "UK Drill",
    lanes: {
      kick: "9......4..6...3.",
      snare: "........9....5..",
      clap: "........6.......",
      hihat: "9..9..9..9..9.6.",
      openhat: "...........3....",
    },
    hatRolls: 0.18, rollSizes: [3], fill: "hats",
  },
  boombap: {
    name: "Boom Bap",
    lanes: {
      kick: "9......6..9...3.",
      snare: "....9.......9...",
      hihat: "9.7.9.7.9.7.9.7.",
      openhat: "..............3.",
    },
    fill: "snare",
  },
  lofi: {
    name: "Lo-fi",
    lanes: {
      kick: "9......5..7....3",
      snare: "....9..2....9.2.",
      hihat: "7.5.7.5.7.5.7.5.",
    },
    fill: "kick",
  },
  house: {
    name: "House",
    lanes: {
      kick: "9...9...9...9...",
      clap: "....9.......9...",
      snare: "....3.......3..2",
      hihat: "6..36..36..36..3",
      openhat: "..9...9...9...9.",
    },
    fill: "snare",
  },
  techno: {
    name: "Techno",
    lanes: {
      kick: "9...9...9...9...",
      clap: "....5.......5...",
      hihat: "5656565656565656",
      openhat: "..8...8...8...8.",
      ride: "..6...6...6...6.",
      tomLow: "...........3....",
    },
    fill: "toms",
  },
  dnb: {
    name: "Drum & Bass",
    lanes: {
      kick: "9.........9...3.",
      snare: "....9.......9..3",
      hihat: "9.7.9.7.9.7.9.7.",
      openhat: "......3.........",
      ride: "..3...3...3...3.",
    },
    fill: "snare",
  },
  afro: {
    name: "Afrobeats",
    lanes: {
      kick: "9..5..7...6..5..",
      snare: "...7..7....7..7.",
      clap: "....6.......6...",
      hihat: "7.57.57.57.57.5.",
      tomMid: ".5...4...5...4..",
      tomHigh: "...3.......3....",
    },
    fill: "toms",
  },
  reggaeton: {
    name: "Reggaeton",
    lanes: {
      kick: "9...9...9...9...",
      snare: "...9..9....9..9.",
      hihat: "7.7.7.7.7.7.7.7.",
      openhat: "..............3.",
    },
    fill: "snare",
  },
  synthwave: {
    name: "Synthwave",
    lanes: {
      kick: "9.......9.4.....",
      snare: "....9.......9...",
      clap: "....5.......5...",
      hihat: "8.8.8.8.8.8.8.8.",
    },
    fill: "toms",
  },
  pop: {
    name: "Pop",
    lanes: {
      kick: "9......39.5.....",
      snare: "....9.......9...",
      clap: "....4.......4...",
      hihat: "8.6.8.6.8.6.8.6.",
      openhat: "..............4.",
    },
    fill: "snare",
  },
  rnb: {
    name: "R&B",
    lanes: {
      kick: "9......5.4....3.",
      clap: "....8.......8...",
      snare: "....5.......5...",
      hihat: "7.5.7.5.7.5.7.5.",
    },
    hatRolls: 0.1, rollSizes: [2, 3], fill: "hats",
  },
};

const BASE_VEL: Record<number, number> = {
  [LANE.kick]: 115, [LANE.snare]: 110, [LANE.clap]: 105, [LANE.hihat]: 90,
  [LANE.openhat]: 85, [LANE.ride]: 80, [LANE.tomLow]: 100, [LANE.tomMid]: 100, [LANE.tomHigh]: 100,
};

/** Per-lane hit probabilities for one bar, with the 4/4 genre pattern mapped onto the meter. */
export function laneProbabilities(def: GenreDef, grid: Grid = meterGrid("4/4")): number[][] {
  // Which 4/4 beat carries this genre's snare/clap (2 = half-time trap feel), so it survives the mapping.
  const backbeatLanes = [def.lanes.snare ?? "", def.lanes.clap ?? ""];
  const backbeat = [1, 2, 3].find((beat) => backbeatLanes.some((p) => p[beat * 4] === "9")) ?? 1;
  return DRUM_LANES.map((lane) => {
    const pattern = def.lanes[lane.id as keyof typeof LANE] ?? "";
    const bar44 = Array.from({ length: 16 }, (_, i) => {
      const ch = pattern[i] ?? ".";
      return ch === "." ? 0 : Number(ch) / 9;
    });
    return mapFrom44(bar44, grid, backbeat);
  });
}

function velocityFor(lane: number, step: number, rng: Rng, grid: Grid): number {
  const base = BASE_VEL[lane] ?? 100;
  const w = grid.weights[step % grid.spb];
  const accent = w >= 0.75 ? 8 : w >= 0.45 ? 0 : -14;
  return clampVel(base + accent + rng.int(-6, 6));
}

const clampVel = (v: number) => Math.max(20, Math.min(127, Math.round(v)));

export function generateDrums(settings: DrumSettings, bars: number, rng: Rng, meter = "4/4"): DrumHit[] {
  const def = DRUM_GENRES[settings.genre] ?? DRUM_GENRES.trap;
  const grid = meterGrid(meter);
  const spb = grid.spb;
  const probs = laneProbabilities(def, grid);
  const boost = 0.45 + settings.complexity * 1.1; // scales the optional hits

  const sampleBar = (): DrumHit[] => {
    const hits: DrumHit[] = [];
    probs.forEach((laneProbs, lane) => {
      laneProbs.forEach((p, step) => {
        const prob = p >= 1 ? 1 : Math.min(0.95, p * boost);
        if (prob > 0 && rng.chance(prob)) {
          const hit: DrumHit = { lane, step, vel: velocityFor(lane, step, rng, grid) };
          if (lane === LANE.hihat && def.hatRolls && rng.chance(def.hatRolls * (0.4 + settings.complexity))) {
            hit.ratchet = rng.pick(def.rollSizes ?? [2]);
          }
          hits.push(hit);
        }
      });
    });
    return hits;
  };

  const barA = sampleBar();
  const out: DrumHit[] = [];
  for (let b = 0; b < bars; b++) {
    let bar = barA;
    if (b > 0 && settings.variation > 0) {
      // Re-roll only the optional (probabilistic) cells, keeping the backbone.
      const fresh = sampleBar();
      bar = [];
      for (let lane = 0; lane < DRUM_LANES.length; lane++) {
        for (let step = 0; step < spb; step++) {
          const p = probs[lane][step];
          const source = p < 1 && p > 0 && rng.chance(settings.variation * 0.6) ? fresh : barA;
          const hit = source.find((h) => h.lane === lane && h.step === step);
          if (hit) bar.push(hit);
        }
      }
    }
    for (const h of bar) out.push({ ...h, step: h.step + b * spb });
  }

  if (settings.fills && bars >= 2) applyFill(out, def.fill, bars, rng, spb);
  return dedupeHits(out);
}

/** Replace the end of the last bar with a fill. */
export function applyFill(hits: DrumHit[], kind: GenreDef["fill"], bars: number, rng: Rng, spb = 16): void {
  const end = bars * spb;
  const from = end - (rng.chance(0.5) ? 4 : 2);
  const removeLanes: number[] = kind === "hats" ? [LANE.openhat] : [LANE.hihat, LANE.openhat, LANE.ride];
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits[i].step >= from && removeLanes.includes(hits[i].lane)) hits.splice(i, 1);
  }
  for (let s = from; s < end; s++) {
    const t = (s - from) / Math.max(1, end - from - 1);
    switch (kind) {
      case "snare":
        hits.push({ lane: LANE.snare, step: s, vel: clampVel(70 + t * 50) });
        break;
      case "toms": {
        const lane = t < 0.34 ? LANE.tomHigh : t < 0.67 ? LANE.tomMid : LANE.tomLow;
        hits.push({ lane, step: s, vel: clampVel(95 + rng.int(-5, 10)) });
        break;
      }
      case "hats":
        hits.push({ lane: LANE.hihat, step: s, vel: clampVel(80 + t * 30), ratchet: s === end - 1 ? 4 : rng.pick([2, 3]) });
        break;
      case "kick":
        if (rng.chance(0.6)) hits.push({ lane: LANE.kick, step: s, vel: clampVel(90 + rng.int(0, 20)) });
        break;
    }
  }
}

export function dedupeHits(hits: DrumHit[]): DrumHit[] {
  const map = new Map<string, DrumHit>();
  for (const h of hits) map.set(`${h.lane}:${h.step}`, h);
  return [...map.values()].sort((a, b) => a.step - b.step || a.lane - b.lane);
}

export const kickSteps = (hits: DrumHit[]) =>
  [...new Set(hits.filter((h) => h.lane === LANE.kick).map((h) => h.step))].sort((a, b) => a - b);

/** Map a General MIDI drum note to our lanes (used for AI output and MIDI import). */
export function gmToLane(pitch: number): number | undefined {
  if ([35, 36].includes(pitch)) return LANE.kick;
  if ([38, 40, 37].includes(pitch)) return LANE.snare;
  if ([39].includes(pitch)) return LANE.clap;
  if ([42, 44, 22].includes(pitch)) return LANE.hihat;
  if ([46, 26].includes(pitch)) return LANE.openhat;
  if ([51, 53, 59, 49, 52, 55, 57].includes(pitch)) return LANE.ride;
  if ([41, 43, 45, 58].includes(pitch)) return LANE.tomLow;
  if ([47, 48].includes(pitch)) return LANE.tomMid;
  if ([50].includes(pitch)) return LANE.tomHigh;
  return undefined;
}
