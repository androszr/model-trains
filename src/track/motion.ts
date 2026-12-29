/**
 * How far the locomotive has travelled, from elapsed time and a signed
 * speed (the throttle's, in `src/app.ts`). Pure; the caller turns frame
 * timestamps into seconds once.
 */

/** Board units (cells) per second; a reference speed for the tests (the game's speed comes from the throttle). */
export const LOCOMOTIVE_SPEED = 1.5;

/**
 * The longest single step counted, in seconds. A tab brought back after being
 * hidden hands over one huge gap; capping it makes the train resume from where
 * it was instead of teleporting round the loop. A quarter of a second keeps
 * full speed down to four frames a second, so a slow phone is not a slow train.
 */
export const MAX_STEP_SECONDS = 0.25;

/**
 * `distance + speed · elapsed`, wrapped into `[0, loopLength)`. An elapsed
 * time that is not finite or not positive adds nothing; one above
 * `MAX_STEP_SECONDS` is capped to it. A loop of no length returns 0.
 */
export function advanceDistance(distance: number, speed: number, elapsedSeconds: number, loopLength: number): number {
  if (!(loopLength > 0) || !Number.isFinite(loopLength)) return 0;
  const elapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? Math.min(elapsedSeconds, MAX_STEP_SECONDS) : 0;
  const start = Number.isFinite(distance) ? distance : 0;
  const step = Number.isFinite(speed) ? speed * elapsed : 0;
  const wrapped = (((start + step) % loopLength) + loopLength) % loopLength;
  // Floating point can land exactly on loopLength for a tiny negative input.
  return wrapped >= loopLength ? 0 : wrapped;
}

/**
 * The shortest signed distance from `previous` to `current` on a loop of
 * `loopLength`, in `(−loopLength/2, loopLength/2]`. The wrapped `distance`
 * from `advanceDistance` moves at most the throttle's top speed ×
 * `MAX_STEP_SECONDS` per frame, far less than half a lap, so the shortest way round is the way
 * it went. A loop of no length or a non-finite distance gives 0.
 */
export function signedStep(previous: number, current: number, loopLength: number): number {
  if (!(loopLength > 0) || !Number.isFinite(loopLength)) return 0;
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return 0;
  let d = current - previous;
  d = ((d % loopLength) + loopLength) % loopLength;
  if (d > loopLength / 2) d -= loopLength;
  return d;
}

/**
 * `distance + speed · elapsed` along a route that does not wrap: the same
 * capped step as `advanceDistance` without the lap. A non-finite elapsed time,
 * speed or distance adds nothing.
 */
export function advanceAlong(distance: number, speed: number, elapsedSeconds: number): number {
  const elapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? Math.min(elapsedSeconds, MAX_STEP_SECONDS) : 0;
  const start = Number.isFinite(distance) ? distance : 0;
  return start + (Number.isFinite(speed) ? speed * elapsed : 0);
}

/**
 * The fastest the train may go with `room` cells left before a buffer stop and
 * `braking` cells/s² to stop with: `√(2 · braking · room)`, further capped so
 * one frame (`elapsedSeconds`, capped at `MAX_STEP_SECONDS` as `advanceAlong`
 * caps it) never carries it past the room, which lands the last frame exactly
 * on the stand-off. `Infinity` when there is no buffer stop in view (room
 * `Infinity` or NaN); 0 when the room is used up.
 */
export function approachLimit(room: number, braking: number, elapsedSeconds: number): number {
  if (room === Infinity || Number.isNaN(room)) return Infinity;
  if (room <= 1e-9) return 0;
  const brake = Math.sqrt(2 * Math.max(braking, 0) * room);
  const e = Number.isFinite(elapsedSeconds) ? Math.min(elapsedSeconds, MAX_STEP_SECONDS) : 0;
  return e > 0 ? Math.min(brake, room / e) : brake;
}
