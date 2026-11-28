/**
 * The camera's keys: which key moves the view, and the maths a held key
 * applies each frame. Pure — no `three` — so Node tests cover it. The filter
 * rules are the throttle's own (`KeyLike`, `isTypingTarget`), so the two key
 * maps cannot drift; the key sets are disjoint, which a test proves.
 */
import { isTypingTarget, type KeyLike } from '../drive/keys';
import { MAX_STEP_SECONDS } from '../track/motion';
import type { Offset } from './cameraInput';

export type CameraKeyAction =
  | 'zoom-in'
  | 'zoom-out'
  | 'turn-left'
  | 'turn-right'
  | 'pan-forward'
  | 'pan-back'
  | 'pan-left'
  | 'pan-right'
  | 'reset'
  | 'look-desk';

/** Distance factor per second held: 2 halves (or doubles) the distance each second. */
export const KEY_ZOOM_PER_SECOND = 2;
/** A quarter turn per second. */
export const KEY_TURN_PER_SECOND = Math.PI / 2;
/** Fraction of the current distance slid per second, so it feels like a drag at any zoom. */
export const KEY_PAN_PER_SECOND = 0.75;

/** The raw map, with no filters — used on key release too. */
export function cameraKeyOf(event: KeyLike): CameraKeyAction | null {
  if (event.code === 'NumpadAdd') return 'zoom-in';
  if (event.code === 'NumpadSubtract') return 'zoom-out';
  if (event.code === 'Numpad0') return 'reset';
  if (event.code === 'Numpad9') return 'look-desk';
  switch (event.key) {
    case '+':
    case '=':
      return 'zoom-in';
    case '-':
    case '_':
      return 'zoom-out';
    case 'q':
    case 'Q':
      return 'turn-left';
    case 'e':
    case 'E':
      return 'turn-right';
    case 'i':
    case 'I':
      return 'pan-forward';
    case 'k':
    case 'K':
      return 'pan-back';
    case 'j':
    case 'J':
      return 'pan-left';
    case 'l':
    case 'L':
      return 'pan-right';
    case '0':
      return 'reset';
    case '9':
      return 'look-desk';
  }
  return null;
}

/**
 * A key press that means a camera move: `null` for a held-down repeat, for
 * any Alt, Control or Command combination (the browser's own zoom and reload
 * keep working) and for keys typed into a field.
 */
export function cameraActionForKey(event: KeyLike): CameraKeyAction | null {
  if (event.repeat) return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (isTypingTarget(event.target)) return null;
  return cameraKeyOf(event);
}

/** The actions held, plus which physical key (`event.code`) pressed each, so a release matches the key and not the character it typed. */
export interface HeldCameraKeys extends Set<CameraKeyAction> {
  readonly codes: Map<string, CameraKeyAction>;
}

export function createHeldCameraKeys(): HeldCameraKeys {
  return Object.assign(new Set<CameraKeyAction>(), { codes: new Map<string, CameraKeyAction>() });
}
export function pressCameraKey(held: HeldCameraKeys, action: CameraKeyAction, code?: string): void {
  held.add(action);
  if (code) held.codes.set(code, action);
}
export function releaseCameraKey(held: HeldCameraKeys, action: CameraKeyAction): void {
  held.delete(action);
  for (const [code, a] of [...held.codes]) if (a === action) held.codes.delete(code);
}
/**
 * Release on keyup: whatever the physical key (`code`) pressed, even when the
 * character differs (Shift+0 types `=` on a German layout); a key never seen
 * go down falls back to the character map. Another key still holding the same
 * action (`+` and `=`) keeps it held.
 */
export function releaseCameraKeyForEvent(held: HeldCameraKeys, event: KeyLike): void {
  const recorded = event.code ? held.codes.get(event.code) : undefined;
  if (recorded) {
    held.codes.delete(event.code);
    if (![...held.codes.values()].includes(recorded)) held.delete(recorded);
    return;
  }
  const action = cameraKeyOf(event);
  if (action) releaseCameraKey(held, action);
}
export function releaseAllCameraKeys(held: HeldCameraKeys): void {
  held.clear();
  held.codes.clear();
}
/**
 * On macOS a letter's keyup is not delivered while Command is held, so
 * Command going down or up (or any press made with it) drops every held key.
 */
export function releasesAllHeldKeys(event: { key: string; metaKey: boolean }, phase: 'keydown' | 'keyup'): boolean {
  return event.key === 'Meta' || (phase === 'keydown' && event.metaKey);
}
export function anyCameraKeyHeld(held: ReadonlySet<CameraKeyAction>): boolean {
  return held.size > 0;
}

export interface CameraKeyStep {
  zoom: number;
  turn: number;
  forward: number;
  right: number;
}

/** What the held keys do over `dt` seconds; opposing keys cancel. */
export function cameraKeyStep(held: ReadonlySet<CameraKeyAction>, dt: number): CameraKeyStep {
  const t = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
  const has = (a: CameraKeyAction): number => (held.has(a) ? 1 : 0);
  return {
    zoom: KEY_ZOOM_PER_SECOND ** (t * (has('zoom-in') - has('zoom-out'))),
    turn: KEY_TURN_PER_SECOND * t * (has('turn-left') - has('turn-right')),
    forward: KEY_PAN_PER_SECOND * t * (has('pan-forward') - has('pan-back')),
    right: KEY_PAN_PER_SECOND * t * (has('pan-right') - has('pan-left')),
  };
}

/** Rotate the camera's offset about +y; its length and height are kept. */
export function turnOffset(offset: Offset, radians: number): Offset {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return { x: offset.x * c + offset.z * s, y: offset.y, z: -offset.x * s + offset.z * c };
}

/** `factor` above 1 moves the camera nearer to the target; clamped to the limits. */
export function zoomOffset(offset: Offset, factor: number, minDistance: number, maxDistance: number): Offset {
  const length = Math.hypot(offset.x, offset.y, offset.z);
  if (length === 0) return { ...offset };
  const wanted = Math.min(Math.max(length / factor, minDistance), maxDistance);
  const k = wanted / length;
  return { x: offset.x * k, y: offset.y * k, z: offset.z * k };
}

/**
 * Table-plane slide: forward is the look direction projected onto the table,
 * right its clockwise perpendicular. `forward` and `right` are fractions of
 * `distance`. Straight above there is no look direction on the table, so the
 * slide is zero rather than a division by zero.
 */
export function panDelta(offset: Offset, forward: number, right: number, distance: number): { x: number; z: number } {
  const length = Math.hypot(offset.x, offset.z);
  if (length === 0) return { x: 0, z: 0 };
  const fx = -offset.x / length;
  const fz = -offset.z / length;
  return {
    x: (fx * forward + -fz * right) * distance,
    z: (fz * forward + fx * right) * distance,
  };
}

/** Pull a target outside the circle (about the origin) back onto it. */
export function clampTarget(target: { x: number; z: number }, limit: number): { x: number; z: number } {
  const length = Math.hypot(target.x, target.z);
  if (length <= limit || length === 0) return { x: target.x, z: target.z };
  const k = limit / length;
  return { x: target.x * k, z: target.z * k };
}

export interface CameraKeyLimits {
  minDistance: number;
  maxDistance: number;
  targetRadius: number;
}

/** Pan, then turn, then zoom. Returns new objects; inputs are never mutated. */
export function applyCameraKeyStep(
  step: CameraKeyStep,
  target: { x: number; z: number },
  offset: Offset,
  limits: CameraKeyLimits,
): { target: { x: number; z: number }; offset: Offset } {
  const delta = panDelta(offset, step.forward, step.right, Math.hypot(offset.x, offset.y, offset.z));
  const nextTarget = clampTarget({ x: target.x + delta.x, z: target.z + delta.z }, limits.targetRadius);
  const turned = turnOffset(offset, step.turn);
  return { target: nextTarget, offset: zoomOffset(turned, step.zoom, limits.minDistance, limits.maxDistance) };
}
