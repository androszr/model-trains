/**
 * The three looks, called rungs, and the two rules that step down on a slow computer. Pure: no `three`, no page.
 * `full` draws everything, `laptop` the same with a coarser shadow, `plain` is the flat look.
 */
export type Rung = 'full' | 'laptop' | 'plain';

export const RUNGS: readonly Rung[] = ['full', 'laptop', 'plain'];

/** What a player gets with no `?look=` in the address: `auto`, the real look from `full`, stepping down if it is slow. */
export const DEFAULT_LOOK: 'plain' | 'auto' = 'auto';

export interface LookChoice {
  rung: Rung;
  /** A pinned rung never steps down. */
  pinned: boolean;
}

// The lowest rung the game has had to go down to. The game is started again for Drive, a new railway or a bigger
// table, and a computer that was too slow still is. Kept while the page is open, never stored.
let lowest: Rung = 'full';

export function rememberRung(rung: Rung): void {
  if (RUNGS.indexOf(rung) > RUNGS.indexOf(lowest)) lowest = rung;
}

/** `choice`, started no higher than the game has already stepped down to; a pinned rung is as asked. */
export function resumeRung(choice: LookChoice): LookChoice {
  return choice.pinned || RUNGS.indexOf(lowest) <= RUNGS.indexOf(choice.rung) ? choice : { rung: lowest, pinned: false };
}

/**
 * The rung the address asks for. `?look=full|laptop|plain` pins one and `?look=auto` starts at `full`. With none, or
 * a word it does not know, `fallback` decides: `auto`, the usual one, starts at `full` and may step down, except in a
 * `play` build (its clock stands still, so it can watch no frames), where it is pinned to `full`; `plain` pins the
 * flat look.
 */
export function rungFromAddress(search: string, mode: string, fallback: 'plain' | 'auto' = DEFAULT_LOOK): LookChoice {
  const asked = new URLSearchParams(search).get('look');
  if (asked === 'full' || asked === 'laptop' || asked === 'plain') return { rung: asked, pinned: true };
  if (asked !== 'auto' && fallback === 'plain') return { rung: 'plain', pinned: true };
  return { rung: 'full', pinned: asked !== 'auto' && mode === 'play' };
}

/** One frame longer than this is a pause (a reload, a hidden tab, a stall), not a slow picture. */
export const PAUSE_SECONDS = 0.5;
/** This many such frames in a row, with the page seen, are no pause: the computer is that slow. */
export const LONG_IN_A_ROW = 3;
/** The frames are counted in stretches of this length, so one slow picture says nothing. */
export const WINDOW_SECONDS = 0.5;
export const SLOW_PICTURES = 40;
export const SLOW_SECONDS = 5;
export const VERY_SLOW_PICTURES = 25;
export const VERY_SLOW_SECONDS = 2;
/**
 * A browser that saves its battery holds itself under `SLOW_PICTURES` however little there is to draw. Before the
 * slow rule steps down, this many frames are asked for with nothing drawn: when the middle of the last
 * `PROBE_READ` still takes over `HELD_SECONDS`, the browser holds the pace and drawing is not to blame.
 */
export const PROBE_FRAMES = 6;
export const PROBE_READ = 4;
export const HELD_SECONDS = 0.025;
/** A held pace is asked about again only once the pictures have fallen under this share of it. */
export const HELD_SHARE = 0.9;

export interface FrameWatch {
  rung: Rung;
  /** The stretch being counted. */
  time: number;
  frames: number;
  /** How long, without a break, the game has been under `SLOW_PICTURES` and under `VERY_SLOW_PICTURES`. */
  slow: number;
  verySlow: number;
  /** The frames over `PAUSE_SECONDS` in a row, and the time of all but the first of them. */
  long: number;
  longTime: number;
  /** While frames are asked for with nothing drawn: their times so far and the pace that made us ask; else `null`. */
  probe: { pace: number; times: number[] } | null;
  /** The pace, in pictures a second, the browser was found to hold by itself; 0 for none. */
  held: number;
}

export function createFrameWatch(rung: Rung): FrameWatch {
  return { rung, time: 0, frames: 0, slow: 0, verySlow: 0, long: 0, longTime: 0, probe: null, held: 0 };
}

/** The next rung down; `plain` is the last. */
export function rungBelow(rung: Rung): Rung {
  return rung === 'full' ? 'laptop' : 'plain';
}

/**
 * Counts one frame of `dt` seconds. Under 40 pictures a second for 5 seconds, or under 25 for 2, is one rung down,
 * never up. A hidden tab counts for nothing, and so does a single gap over half a second. Three or more such gaps in
 * a row are very slow pictures: once those after the first add up to 2 seconds, one rung down. Before the 40-a-second
 * rule steps down it asks: `probe` set means draw nothing this frame (`PROBE_FRAMES` of them). A browser that is
 * still as slow holds the pace itself and keeps its rung.
 */
export function watchFrames(state: FrameWatch, dt: number, visible: boolean): FrameWatch {
  if (state.rung === 'plain') return state;
  if (!visible || !Number.isFinite(dt) || dt <= 0) return { ...state, time: 0, frames: 0, long: 0, longTime: 0, probe: null };
  if (dt <= PAUSE_SECONDS && state.probe) return askOn(state, state.probe, dt);
  if (dt > PAUSE_SECONDS) {
    // The first is left out, and the stretch being counted is kept: frames either side of the limit still add up.
    if (state.long === 0) return { ...state, long: 1, probe: null };
    const long = state.long + 1;
    const longTime = state.longTime + dt;
    if (long >= LONG_IN_A_ROW && longTime >= VERY_SLOW_SECONDS) return createFrameWatch(rungBelow(state.rung));
    return { ...state, time: 0, frames: 0, long, longTime, probe: null };
  }
  const time = state.time + dt;
  const frames = state.frames + 1;
  if (time < WINDOW_SECONDS) return { ...state, time, frames, long: 0, longTime: 0 };
  const perSecond = frames / time;
  const heldPace = state.held > 0 && perSecond >= HELD_SHARE * state.held;
  const slow = perSecond < SLOW_PICTURES && !heldPace ? state.slow + time : 0;
  const verySlow = perSecond < VERY_SLOW_PICTURES ? state.verySlow + time : 0;
  if (verySlow >= VERY_SLOW_SECONDS) return createFrameWatch(rungBelow(state.rung));
  const next: FrameWatch = { ...state, time: 0, frames: 0, slow, verySlow, long: 0, longTime: 0 };
  return slow >= SLOW_SECONDS ? { ...next, slow: 0, verySlow: 0, probe: { pace: perSecond, times: [] } } : next;
}

/** One more frame with nothing drawn; on the last, the rung is kept or left. */
function askOn(state: FrameWatch, probe: NonNullable<FrameWatch['probe']>, dt: number): FrameWatch {
  const times = [...probe.times, dt];
  if (times.length < PROBE_FRAMES) return { ...state, long: 0, longTime: 0, probe: { pace: probe.pace, times } };
  const read = times.slice(-PROBE_READ).sort((a, b) => a - b);
  const middle = ((read[PROBE_READ / 2 - 1] ?? 0) + (read[PROBE_READ / 2] ?? 0)) / 2;
  if (middle <= HELD_SECONDS) return createFrameWatch(rungBelow(state.rung));
  return { ...createFrameWatch(state.rung), held: probe.pace };
}
