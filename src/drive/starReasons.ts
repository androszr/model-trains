/**
 * Why each star came, pure: where the engine's front came to rest, the three reasons the cheer words,
 * and the dashes that show on the track where a stop counts.
 */
import type { StopZone } from './stopZone';
import type { Direction } from './throttle';

/** This near the mark, either side, is "by the flag". */
export const BY_FLAG = 0.5;

export type StopVerdict = 'by_flag' | 'near' | 'short' | 'past';

/**
 * The nose as measured from the platform the short way round a loop of `lap` squares: a short loop shows
 * the same platform again a lap on, and the zone handed in may be that one. `lap` 0 is a line with ends.
 */
function aroundPlatform(nose: number, at: StopZone, lap: number): number {
  if (!(lap > 0) || !Number.isFinite(lap)) return nose;
  const middle = (at.start + at.to) / 2;
  const offset = nose - middle;
  // Into (-lap/2, lap/2].
  return middle + offset - lap * Math.ceil(offset / lap - 0.5);
}

/** "Past" is the way the train was going, so in reverse past and short swap. No zone in view is `near`. */
export function stopVerdict(front: number, at: StopZone | null, direction: Direction, lap = 0): StopVerdict {
  if (!at) return 'near';
  const nose = aroundPlatform(front, at, lap);
  if (Math.abs(nose - at.mark) <= BY_FLAG) return 'by_flag';
  const beyond = nose > at.to;
  if (!beyond && !(nose < at.start)) return 'near';
  return beyond === (direction === 'forward') ? 'past' : 'short';
}

export interface StarReason {
  readonly key: 'there' | 'flag' | 'quick';
  readonly got: boolean;
  readonly words: string;
}

const FLAG_WORDS: Record<StopVerdict, string> = {
  by_flag: 'By the flag',
  near: 'Not by the flag',
  short: 'Short of the platform',
  past: 'Past the platform',
};

/** Always three, in this order; as many are got as `starsFor` gives for the same ride. */
export function starReasons({ verdict, quick }: { verdict: StopVerdict; quick: boolean }): readonly [StarReason, StarReason, StarReason] {
  return [
    { key: 'there', got: true, words: 'Got there' },
    { key: 'flag', got: verdict === 'by_flag', words: FLAG_WORDS[verdict] },
    { key: 'quick', got: quick, words: quick ? 'Quick!' : 'Not quick yet' },
  ];
}

export interface StopDash {
  /** Where the front of the train would be, along the route window. */
  readonly distance: number;
  /** A stop here earns the flag star. */
  readonly gold: boolean;
}

/** Each dash stands this far inside the end of the stretch it was counted from. */
const DASH_INSET = 0.1;

/**
 * Dashes along `[from, to]`, counted back from `to` so the cap never drops the gold. `gold` is off for a
 * pickup, where no star is at stake.
 */
export function stopDashes(at: { readonly from: number; readonly to: number }, spacing = 0.4, cap = 64, gold = true): StopDash[] {
  const dashes: StopDash[] = [];
  if (!(spacing > 0)) return dashes;
  const goldFrom = at.to - 2 * BY_FLAG;
  for (let i = 0; i < cap; i += 1) {
    const distance = at.to - DASH_INSET - i * spacing;
    if (!(distance >= at.from)) break;
    dashes.push({ distance, gold: gold && distance >= goldFrom });
  }
  return dashes.reverse();
}
