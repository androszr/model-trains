/**
 * What counts as a tap: a press and release that stayed put, were quick and
 * had no second finger. Pure — no DOM type crosses in, and the pointer type
 * (mouse, touch, pen) is never read: one rule serves both shells.
 */

/** Where and when a pointer was pressed or released, in the canvas's own pixels and milliseconds. */
export interface PointerSample {
  x: number;
  y: number;
  time: number;
}

export interface TapConfig {
  /** The furthest the pointer may move between press and release, in pixels. */
  maxMovePx: number;
  /** The longest a press may last, in milliseconds. */
  maxMs: number;
}

export const TAP_MAX_MOVE_PX = 8;
export const TAP_MAX_MS = 300;
export const DEFAULT_TAP: TapConfig = { maxMovePx: TAP_MAX_MOVE_PX, maxMs: TAP_MAX_MS };

export type TapKind = 'tap' | 'drag' | 'cancelled';

/**
 * `'cancelled'` when more than one pointer was down during the press (a
 * pinch), `'tap'` when the pointer barely moved and was quick, `'drag'`
 * otherwise (a camera drag or a long press).
 */
export function classifyTap(down: PointerSample, up: PointerSample, maxPointers: number, config: TapConfig = DEFAULT_TAP): TapKind {
  if (maxPointers > 1) return 'cancelled';
  const moved = Math.hypot(up.x - down.x, up.y - down.y);
  if (moved <= config.maxMovePx && up.time - down.time <= config.maxMs) return 'tap';
  return 'drag';
}

/** The pointers currently down and the most that were down together during this press. */
export interface PointerCount {
  active: number;
  peak: number;
}

export const NO_POINTERS: PointerCount = { active: 0, peak: 0 };

/** A pointer went down: one more active, and the peak is kept for the whole press. */
export function pointerDown(count: PointerCount): PointerCount {
  const active = count.active + 1;
  return { active, peak: Math.max(count.peak, active) };
}

/** A pointer went up or was cancelled; the peak resets once none are down. */
export function pointerUp(count: PointerCount): PointerCount {
  const active = Math.max(0, count.active - 1);
  return { active, peak: active === 0 ? 0 : count.peak };
}
