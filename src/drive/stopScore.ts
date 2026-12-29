/**
 * The stop judge: when the train comes to rest alongside a platform, how well
 * did it stop? Pure — no DOM, no renderer; `src/render/` is never imported, so
 * the engine's length arrives as a parameter.
 *
 * The mark is where the front of the train should be: half a square before the
 * platform's far end in the direction of travel, so a three-wagon train sits
 * wholly on the platform. A stop counts when the front lies from the
 * platform's near end to one square past its far end.
 *
 * Worked numbers (platform 10 to 18, travelling forward): the mark is 17.5.
 * A front at 17.2 is 0.3 short — "Good stop — 0.3 short of the mark", 70
 * points. A front at 17.5 is perfect, 100 points. A front at 19.6 is more
 * than a square past the end and is not scored.
 */
import { signedStep } from '../track/motion';
import type { Direction } from './throttle';

/** How far before the platform's far end the mark sits, in squares. */
export const STOP_MARK_INSET = 0.5;
/** How far past the platform's far end a stop still counts, in squares. */
export const OVERRUN_ALLOWANCE = 1;

export type StopGrade = 'perfect' | 'great' | 'good' | 'rough' | 'missed';

export interface PlatformSpan {
  readonly start: number;
  readonly end: number;
  readonly length: number;
}

export interface StopResult {
  /** Signed distance from the mark in the direction of travel: negative short, positive past. */
  readonly offset: number;
  readonly grade: StopGrade;
  readonly points: number;
}

/** True on the frame the train halts: moving last frame, exactly still now. */
export function cameToRest(previousSpeed: number, speed: number): boolean {
  if (!Number.isFinite(previousSpeed) || !Number.isFinite(speed)) return false;
  return previousSpeed !== 0 && speed === 0;
}

/** True when the halt is the player's own, to be scored: the train was not driving itself. */
export function playerCameToRest(previousSpeed: number, speed: number, selfDriving: boolean): boolean {
  return !selfDriving && cameToRest(previousSpeed, speed);
}

/**
 * Where the front of the train is: the nose going forward, the last wagon's
 * rear going backward (stretched couplings included). Not wrapped.
 */
export function leadingEdge(
  distance: number,
  direction: Direction,
  locoLength: number,
  wagonCount: number,
  wagonLength: number,
  couplingGap: number,
  extraGaps: readonly number[] = [],
): number {
  if (direction === 'forward') return distance + locoLength / 2;
  let rear = distance - locoLength / 2;
  for (let k = 0; k < wagonCount; k += 1) rear -= couplingGap + (extraGaps[k] ?? 0) + wagonLength;
  return rear;
}

/** The distance the front of the train should stop on. */
export function stopMark(span: PlatformSpan, direction: Direction): number {
  return direction === 'forward' ? span.end - STOP_MARK_INSET : span.start + STOP_MARK_INSET;
}

export function gradeFor(offset: number): StopGrade {
  const off = Math.abs(offset);
  if (off <= 0.1 + 1e-9) return 'perfect';
  if (off <= 0.3 + 1e-9) return 'great';
  if (off <= 0.6 + 1e-9) return 'good';
  if (off <= 1 + 1e-9) return 'rough';
  return 'missed';
}

export function pointsFor(offset: number): number {
  return Math.max(0, 100 - Math.round(Math.abs(offset) * 100));
}

/**
 * Judge a stop. `null` when the front is not alongside (or just past) any
 * platform, or the loop has no usable length (the default, `Infinity`, is no wrap: all on one line). The nearest mark wins.
 */
export function scoreStop(
  leading: number,
  direction: Direction,
  spans: readonly PlatformSpan[],
  loopLength: number = Number.POSITIVE_INFINITY,
): StopResult | null {
  if (!(loopLength > 0) || !Number.isFinite(leading)) return null;
  const sign = direction === 'forward' ? 1 : -1;
  let best: number | null = null;
  for (const span of spans) {
    const mark = stopMark(span, direction);
    const off = sign * (loopLength === Number.POSITIVE_INFINITY ? leading - mark : signedStep(mark, leading, loopLength));
    if (off < -(span.length - STOP_MARK_INSET) - 1e-9 || off > STOP_MARK_INSET + OVERRUN_ALLOWANCE + 1e-9) continue;
    if (best === null || Math.abs(off) < Math.abs(best)) best = off;
  }
  if (best === null) return null;
  return { offset: best, grade: gradeFor(best), points: pointsFor(best) };
}

const GRADE_WORD: Record<StopGrade, string> = {
  perfect: 'Perfect',
  great: 'Great',
  good: 'Good',
  rough: 'Rough',
  missed: 'Missed',
};

/** The sentence shown under the speed readout. */
export function describeStop(result: StopResult, best: number): string {
  const off = Math.abs(result.offset);
  const how = off < 0.05 ? 'on the mark' : `${off.toFixed(1)} ${result.offset < 0 ? 'short of' : 'past'} the mark`;
  return `${GRADE_WORD[result.grade]} stop — ${how} · ${result.points} points · best ${best}`;
}
