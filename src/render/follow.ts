/**
 * Follow-the-train maths and its key. Pure and renderer-free: the caller
 * writes the results into the orbit controls. Imports the typing-target guard
 * from `src/drive/keys.ts` (the one render -> drive import; it is pure too).
 */
import { isTypingTarget, type KeyLike } from '../drive/keys';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Time constant of the join, in seconds: the gap is under 1% after about half a second. */
export const FOLLOW_SETTLE_SECONDS = 0.1;
/** Squared distance below which the target counts as not having moved. */
export const FOLLOW_PAN_EPSILON = 1e-6;
/** Beyond this share of the gap closed, the target lands exactly on the engine. */
const SNAP_SHARE = 0.997;

/** Moves `target` toward `engine` by an exponential catch-up over `dt` seconds. */
export function followTarget(target: Point3, engine: Point3, dt: number): Point3 {
  const k = 1 - Math.exp(-Math.max(0, dt) / FOLLOW_SETTLE_SECONDS);
  if (k > SNAP_SHARE) return { x: engine.x, y: engine.y, z: engine.z };
  return {
    x: target.x + (engine.x - target.x) * k,
    y: target.y + (engine.y - target.y) * k,
    z: target.z + (engine.z - target.z) * k,
  };
}

/**
 * One followed frame: the target first moves with the engine's own motion since
 * last frame (so a steadily moving engine is never trailed), then the gap left
 * from joining decays exponentially. `prevEngine` is where the engine was last frame.
 */
export function rideTarget(target: Point3, prevEngine: Point3, engine: Point3, dt: number): Point3 {
  return followTarget(
    { x: target.x + (engine.x - prevEngine.x), y: target.y + (engine.y - prevEngine.y), z: target.z + (engine.z - prevEngine.z) },
    engine,
    dt,
  );
}

/**
 * The target-radius limit after following lets go. It never drops below the
 * board's own `limit`, and never below how far out the target now is (so the
 * controls cannot clamp it inward in one jump); each frame it shrinks to the
 * target's distance, which settles on `limit` once the target is inside.
 */
export function releaseRadius(current: number, limit: number, targetDistance: number): number {
  return Math.max(limit, Math.min(current, targetDistance));
}

/**
 * `target` held inside the board's rectangle, centred on the origin. After
 * following lets go, the controls' radius limit can briefly be wider than the
 * board's short side (see `releaseRadius`); without this, a pan sliding the
 * target round that wider circle would carry the centre of the screen off the
 * table. A no-op while the radius limit is the plain pan limit, whose circle
 * lies inside the board.
 */
export function clampToBoard(target: Point3, halfWidth: number, halfDepth: number): Point3 {
  return {
    x: Math.min(halfWidth, Math.max(-halfWidth, target.x)),
    y: target.y,
    z: Math.min(halfDepth, Math.max(-halfDepth, target.z)),
  };
}

/** Moves the camera by the delta the target moved, keeping the orbit offset. */
export function carryCamera(camera: Point3, before: Point3, after: Point3): Point3 {
  return { x: camera.x + (after.x - before.x), y: camera.y + (after.y - before.y), z: camera.z + (after.z - before.z) };
}

/**
 * True when the target moved under us. With zoom-to-cursor off and panning on
 * the table plane, the controls move the target only for a pan.
 */
export function targetMoved(before: Point3, after: Point3): boolean {
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  const dz = after.z - before.z;
  return dx * dx + dy * dy + dz * dz > FOLLOW_PAN_EPSILON;
}

/**
 * True when following should let go this frame: the person started a drag,
 * pinch or wheel since following began, and the target moved under us. A pan
 * let go just before following began still decays inside the controls and
 * nudges the target; that drift is absorbed by `rideTarget`, not read as a
 * take-over.
 */
export function followReleased(gestureSinceFollow: boolean, before: Point3, after: Point3): boolean {
  return gestureSinceFollow && targetMoved(before, after);
}

/**
 * What the follow logic knows about the person's drags, pinches and wheels:
 * whether one is under way right now, and whether one counts as begun since
 * following started. A drag still held when following starts counts (the
 * person is panning); the damped tail of one already let go does not.
 */
export interface GestureState {
  readonly active: boolean;
  readonly sinceFollow: boolean;
}

export const NO_GESTURE: GestureState = { active: false, sinceFollow: false };

/** A drag, pinch or wheel began. */
export function gestureStarted(): GestureState {
  return { active: true, sinceFollow: true };
}

/** The drag, pinch or wheel ended; its damped tail may still move the target. */
export function gestureEnded(state: GestureState): GestureState {
  return { active: false, sinceFollow: state.sinceFollow };
}

/** Following just started: only a gesture still held counts as begun since. */
export function followStarted(state: GestureState): GestureState {
  return { active: state.active, sinceFollow: state.active };
}

/** The engine's world-space point: it is a direct child of the shifted world group. */
export function engineWorldPoint(enginePosition: Point3, worldPosition: Point3): Point3 {
  return { x: enginePosition.x + worldPosition.x, y: enginePosition.y + worldPosition.y, z: enginePosition.z + worldPosition.z };
}

/** True for a lone F press: not held down, no Alt/Control/Command, not typed into a field. */
export function followKeyPressed(event: KeyLike): boolean {
  if (event.key !== 'f' && event.key !== 'F') return false;
  if (event.repeat) return false;
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  return !isTypingTarget(event.target);
}
