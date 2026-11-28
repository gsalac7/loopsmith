export interface VelocityItem { step: number; vel: number }

/** Highest velocity per start step (so chords show one bar). */
export function velocityItems<T extends { vel: number }>(list: T[], stepOf: (x: T) => number): VelocityItem[] {
  const m = new Map<number, number>();
  for (const x of list) m.set(stepOf(x), Math.max(m.get(stepOf(x)) ?? 0, x.vel));
  return [...m.entries()].map(([step, vel]) => ({ step, vel }));
}
