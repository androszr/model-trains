/**
 * Wheel beats: one every quarter-turn of a wheel, the engine's chuff. Pure;
 * no rendering types. The smoke and (later) the sounds both count their beats
 * here so they stay in step.
 */
import { TAU } from './wheels';

/** Beats per full turn of the wheels. */
export const BEATS_PER_TURN = 4;
/** The most beats one frame reports, so a returning tab gets a burst, not a cloud. */
export const MAX_BEATS_PER_FRAME = 4;

const QUARTER = TAU / BEATS_PER_TURN;
/** Just under 1, so a beat on the very end of a frame still falls inside `[0, 1)`. */
const BELOW_ONE = 1 - 1e-9;

/**
 * How many beat marks (multiples of a quarter-turn) the wheel passed going
 * from `angle` (in `[0, TAU)`, before any wrap) by `turned` radians (signed).
 * Clamped to `[0, MAX_BEATS_PER_FRAME]`; 0 for a non-finite input.
 */
export function beatsCrossed(angle: number, turned: number): number {
  if (!Number.isFinite(angle) || !Number.isFinite(turned)) return 0;
  const from = Math.floor(angle / QUARTER);
  const to = Math.floor((angle + turned) / QUARTER);
  const crossed = turned >= 0 ? to - from : from - to;
  return Math.min(MAX_BEATS_PER_FRAME, Math.max(0, crossed));
}

/**
 * For each counted beat, the fraction of the frame (`0 <= f < 1`, ascending)
 * at which it fell, so a slow frame can spread its beats out. One entry per
 * `beatsCrossed`; the earliest beats are kept when the cap bites.
 */
export function beatFractions(angle: number, turned: number): number[] {
  const count = beatsCrossed(angle, turned);
  const fractions: number[] = [];
  if (count === 0) return fractions;
  const from = Math.floor(angle / QUARTER);
  for (let i = 0; i < count; i += 1) {
    // Forward: marks from+1, from+2, …; backward: marks from, from−1, ….
    const mark = turned > 0 ? from + 1 + i : from - i;
    const f = (mark * QUARTER - angle) / turned;
    fractions.push(Math.min(BELOW_ONE, Math.max(0, f)));
  }
  return fractions;
}
