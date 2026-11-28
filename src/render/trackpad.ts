/**
 * The touchpad, alongside the camera keys: a two-finger scroll slides the
 * table, Shift or Option with a two-finger scroll turns it, and a pinch zooms
 * (Chrome and Firefox send a pinch as a wheel with Control held, which the
 * orbit controls already zoom toward the pointer; Safari sends its own
 * gesture events, which also carry a two-finger twist that turns the table).
 * A mouse wheel still zooms. Pure — no `three`, no DOM — so Node tests cover
 * it; `app.ts` feeds the result through the same step the camera keys use.
 */
import type { CameraKeyStep } from './cameraKeys';

/** The parts of a `WheelEvent` read here; `wheelDeltaY` is non-standard but present in every desktop engine. */
export interface WheelLike {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  wheelDeltaY?: number;
}

export type WheelSource = 'mouse' | 'touchpad' | 'pinch';

/** A pause longer than this between wheel events starts a new scroll, which is classified afresh. */
export const WHEEL_STREAM_GAP_MS = 250;

/** What the last wheel event was taken for, and when it came. */
export interface WheelMemory {
  source: WheelSource | null;
  at: number;
}

export function createWheelMemory(): WheelMemory {
  return { source: null, at: Number.NEGATIVE_INFINITY };
}

/**
 * Mouse wheel, touchpad scroll or pinch. A pinch is a wheel with Control
 * held (the browser's own pinch; a Control key really held down is the
 * caller's to tell apart). A line- or page-mode delta is a mouse, and so is a
 * purely vertical event whose `wheelDeltaY` is a whole number of ±120
 * notches, checked before anything else because at a page zoom other than
 * 100% a notch's `deltaY` comes out fractional (90.909…). A touchpad shows
 * itself by a sideways component, by fractional pixel deltas, or by
 * `wheelDeltaY` being exactly −3 × `deltaY`. Once a scroll is taken for a
 * touchpad it stays one until a pause, so its gentle vertical middle and its
 * momentum tail never flip to zooming.
 */
export function classifyWheel(event: WheelLike, memory: WheelMemory, now: number): WheelSource {
  if (event.ctrlKey) return 'pinch';
  if (event.deltaMode !== 0) return 'mouse';
  const continuing = now - memory.at <= WHEEL_STREAM_GAP_MS;
  if (continuing && memory.source === 'touchpad') return 'touchpad';
  if (event.deltaX !== 0) return 'touchpad';
  const notches = event.wheelDeltaY ?? 0;
  if (notches !== 0 && notches % 120 === 0 && event.wheelDeltaY !== -3 * event.deltaY) return 'mouse';
  if (!Number.isInteger(event.deltaY)) return 'touchpad';
  if (event.wheelDeltaY !== undefined && event.wheelDeltaY !== 0 && event.wheelDeltaY === -3 * event.deltaY) return 'touchpad';
  return 'mouse';
}

/** Records the event's source and time; returns a new memory. */
export function rememberWheel(source: WheelSource, now: number): WheelMemory {
  return { source, at: now };
}

/** A step that moves nothing: zoom factor 1, no turn, no slide. */
export function emptyStep(): CameraKeyStep {
  return { zoom: 1, turn: 0, forward: 0, right: 0 };
}

export function isEmptyStep(step: CameraKeyStep): boolean {
  return step.zoom === 1 && step.turn === 0 && step.forward === 0 && step.right === 0;
}

/** Adds `b` onto `a`: slides and turns add, zoom factors multiply. Returns a new step. */
export function addSteps(a: CameraKeyStep, b: CameraKeyStep): CameraKeyStep {
  return { zoom: a.zoom * b.zoom, turn: a.turn + b.turn, forward: a.forward + b.forward, right: a.right + b.right };
}

/**
 * Half a turn for a scroll the height of the view, the same feel as the
 * orbit controls' right-drag.
 */
export const TURN_PER_VIEW_HEIGHT = Math.PI;

/**
 * A touchpad scroll as a camera step. The table moves with the fingers, as
 * it does under a drag: with natural scrolling a scroll down the page
 * (`deltaY` > 0) brings the near edge of the table toward you, which is the
 * view moving back, and a scroll right slides the view right. A slide is a
 * fraction of the camera's distance (as the key slide is): the pixels over
 * the height the view spans at that distance, `2·tan(fov/2)` of it, so the
 * table under the fingers keeps up at any zoom. With Shift or Option held
 * the larger of the two deltas turns the table instead (Shift turns a
 * vertical scroll into a sideways one in some browsers, so either axis
 * counts).
 */
export function touchpadStep(event: WheelLike, viewHeightPx: number, fovDegrees: number): CameraKeyStep {
  const height = Math.max(1, viewHeightPx);
  const dx = event.deltaX;
  const dy = event.deltaY;
  if (event.shiftKey || event.altKey) {
    const amount = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    return { ...emptyStep(), turn: (amount / height) * TURN_PER_VIEW_HEIGHT };
  }
  const span = 2 * Math.tan(((fovDegrees * Math.PI) / 180) / 2);
  return { ...emptyStep(), forward: (-dy / height) * span, right: (dx / height) * span };
}

/** Where a Safari pinch or twist last was; `scale` and `rotation` (degrees) are cumulative from the gesture's start. */
export interface GestureMemory {
  scale: number;
  rotation: number;
}

export function startGesture(): GestureMemory {
  return { scale: 1, rotation: 0 };
}

/**
 * A Safari gesture update as a camera step: fingers spreading (scale rising)
 * bring the camera nearer, and a clockwise twist (rotation rising) turns the
 * table clockwise under the fingers. Returns the step and the new memory; a
 * non-positive or missing scale is ignored rather than dividing by it.
 */
export function gestureStep(memory: GestureMemory, scale: number, rotation: number): { step: CameraKeyStep; memory: GestureMemory } {
  const validScale = Number.isFinite(scale) && scale > 0;
  const validRotation = Number.isFinite(rotation);
  const zoom = validScale && memory.scale > 0 ? scale / memory.scale : 1;
  const turn = validRotation ? ((rotation - memory.rotation) * Math.PI) / 180 : 0;
  return {
    step: { ...emptyStep(), zoom, turn },
    memory: { scale: validScale ? scale : memory.scale, rotation: validRotation ? rotation : memory.rotation },
  };
}

/** A finger on a touch screen, in CSS pixels from the canvas's top-left. */
export interface Finger {
  x: number;
  y: number;
}

/**
 * Two fingers on a touch screen as a camera step, the way a phone's map
 * works: spreading them zooms in (the ratio of their spacing), twisting them
 * turns the table with them (clockwise on screen is a positive turn, as the
 * keys' and Safari's), and moving their midpoint slides the table under them
 * (as a touchpad scroll does, at the same scale). `before` and `after` are
 * the same two fingers one move apart. Fingers on the same spot give a zoom
 * of 1 and no turn rather than dividing by zero.
 */
export function twoFingerStep(
  before: readonly [Finger, Finger],
  after: readonly [Finger, Finger],
  viewHeightPx: number,
  fovDegrees: number,
): CameraKeyStep {
  const [a0, b0] = before;
  const [a1, b1] = after;
  const spread0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const spread1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const zoom = spread0 > 0 && spread1 > 0 ? spread1 / spread0 : 1;
  let turn = 0;
  if (spread0 > 0 && spread1 > 0) {
    turn = Math.atan2(b1.y - a1.y, b1.x - a1.x) - Math.atan2(b0.y - a0.y, b0.x - a0.x);
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
  }
  const height = Math.max(1, viewHeightPx);
  const span = 2 * Math.tan(((fovDegrees * Math.PI) / 180) / 2);
  const moveX = (a1.x + b1.x - a0.x - b0.x) / 2;
  const moveY = (a1.y + b1.y - a0.y - b0.y) / 2;
  // Dragging the table: fingers moving up the screen push the view back, moving right pulls it left.
  return { zoom, turn, forward: (moveY / height) * span, right: (-moveX / height) * span };
}

/** How far (CSS pixels) two fingers' midpoint travels before a slide lets go of Follow train; a pinch or twist always wobbles it a little. */
export const FOLLOW_RELEASE_PX = 24;

/** The most one pinch event may zoom by, either way, so a stray huge delta cannot jump the view. */
export const MAX_PINCH_FACTOR = 2;

/**
 * A browser pinch sent as a Control-wheel (Chrome, Edge, Firefox) as a camera
 * step that zooms by the fingers' own ratio, as Safari's gesture does.
 * Chromium sends `deltaY = −100 · ln(scale)` for each pinch update, so
 * `exp(−deltaY / 100)` gives the scale back; line- and page-mode deltas are
 * scaled to pixels first (16 and 100 per unit, as the orbit controls do).
 */
export function pinchStep(event: Pick<WheelLike, 'deltaY' | 'deltaMode'>): CameraKeyStep {
  const perUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
  const raw = Math.exp((-event.deltaY * perUnit) / 100);
  const zoom = Number.isFinite(raw) ? Math.min(MAX_PINCH_FACTOR, Math.max(1 / MAX_PINCH_FACTOR, raw)) : 1;
  return { ...emptyStep(), zoom };
}

/** The point halfway between two fingers. */
export function midpoint(fingers: readonly [Finger, Finger]): Finger {
  return { x: (fingers[0].x + fingers[1].x) / 2, y: (fingers[0].y + fingers[1].y) / 2 };
}

/**
 * Whether two fingers have slid far enough from where they started to mean a
 * slide: the midpoint's straight-line distance from its start, not the path
 * it wobbled along (a pinch moves one finger per event, so the midpoint
 * jitters back and forth without going anywhere).
 */
export function slidPastRelease(start: Finger, now: Finger): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= FOLLOW_RELEASE_PX;
}
