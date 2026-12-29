/**
 * The wagons rolling up to the engine after the train has changed what it pulls, pure: the extra gap
 * behind the engine over time. For drawing only; no stop, station or wish rule reads it.
 */
export const COUPLE_SECONDS = 0.8;
export const COUPLE_GAP = 1;

/** Squares of extra gap: from `min(1, roomBehind)` easing to exactly 0 at `COUPLE_SECONDS`, never rising. */
export function coupleGap(elapsedSeconds: number, roomBehind: number): number {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  if (elapsed >= COUPLE_SECONDS) return 0;
  const room = Number.isNaN(roomBehind) ? 0 : Math.max(0, roomBehind);
  const left = 1 - elapsed / COUPLE_SECONDS;
  return Math.min(COUPLE_GAP, room) * left * (2 - left);
}
