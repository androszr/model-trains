/**
 * The cheer after a delivery, pure: a short timeline of one-shot events stepped on the frame time, the
 * line it shows, and what it points at next. Every event happens once, in order, however long a frame is.
 */
import type { StopVerdict } from './starReasons';
import type { Stars } from './stars';

export type CheerEvent =
  | { readonly type: 'chime' | 'hop' | 'toot' | 'house' | 'next' }
  | { readonly type: 'star'; readonly star: Stars };

const TIMELINE: readonly (CheerEvent & { readonly at: number })[] = [
  { at: 0, type: 'chime' },
  { at: 0, type: 'hop' },
  { at: 0.2, type: 'star', star: 1 },
  { at: 0.4, type: 'toot' },
  { at: 0.45, type: 'star', star: 2 },
  { at: 0.7, type: 'star', star: 3 },
  { at: 1.2, type: 'house' },
  { at: 2, type: 'next' },
];

export interface CheerState {
  readonly stars: Stars;
  readonly elapsed: number;
  /** How far down the timeline it is. */
  readonly fired: number;
}

export function createCheer(stars: Stars): CheerState {
  return { stars, elapsed: 0, fired: 0 };
}

export function stepCheer(state: CheerState, dt: number): { state: CheerState; events: CheerEvent[] } {
  const elapsed = state.elapsed + (Number.isFinite(dt) && dt > 0 ? dt : 0);
  let fired = state.fired;
  const events: CheerEvent[] = [];
  for (let next = TIMELINE[fired]; next && next.at <= elapsed; next = TIMELINE[fired]) {
    fired += 1;
    // Only the stars earned appear.
    if (next.type === 'star' && next.star > state.stars) continue;
    events.push(next.type === 'star' ? { type: 'star', star: next.star } : { type: next.type });
  }
  return { state: { ...state, elapsed, fired }, events };
}

/** How long since the house popped up; negative before it does. */
export function sinceHouse(state: CheerState): number {
  return state.elapsed - (TIMELINE.find((e) => e.type === 'house')?.at ?? 0);
}

export function cheerPhase(state: CheerState): 'hop' | 'house' {
  return sinceHouse(state) < 0 ? 'hop' : 'house';
}

/** The headline on the card. */
export const CHEER_TITLE = 'Delivered!';

/** A stop past or short of the platform still delivers, and the line a reader hears says which. */
export function cheerLine(stars: Stars, verdict: StopVerdict): string {
  const count = stars === 1 ? '1 star' : `${stars} stars`;
  if (verdict === 'past') return `Delivered, past the platform! ${count}.`;
  if (verdict === 'short') return `Delivered, short of the platform. ${count}.`;
  return verdict === 'by_flag' ? `Delivered! Right by the flag! ${count}!` : `Delivered! ${count}!`;
}

/**
 * The one sentence under the stars: what comes next, or the town's news when this delivery brought
 * something `special` (the windmill, the Big Town) or there is nothing to name.
 */
export function cheerSentence(news: string | null, next: string | null, special: boolean): string | null {
  return special ? (news ?? next) : (next ?? news);
}

export interface NextThing {
  readonly line: string;
  /** The button to light: build a railway of one's own, or set off on the next wish. */
  readonly action: 'build' | 'go';
}

/** Where the cheer ends: after the first ride on building one's own, afterwards on the next wish. */
export function nextNearThing({ firstRide, wishLine }: { firstRide: boolean; wishLine: string }): NextThing {
  return firstRide ? { line: 'Now build your own!', action: 'build' } : { line: wishLine, action: 'go' };
}
