/**
 * How the person moves the view: which gesture does what, and the way back
 * to the starting view. Map-style, like a tabletop: drag the table to slide
 * it, turn it with the other button (or Shift / Ctrl / Command and drag, for
 * a trackpad with no right button), and zoom toward whatever is under the
 * pointer. On a touch screen one finger slides the table; two fingers pinch
 * to zoom, twist to turn and slide it, as on a phone (handled in `app.ts`,
 * so the orbit controls leave two fingers alone).
 */
import { MOUSE, TOUCH } from 'three';

export interface Offset {
  x: number;
  y: number;
  z: number;
}

/** The subset of the orbit controls this module sets. */
export interface CameraInputTarget {
  mouseButtons: { LEFT?: MOUSE | null; MIDDLE?: MOUSE | null; RIGHT?: MOUSE | null };
  touches: { ONE?: TOUCH | null; TWO?: TOUCH | null };
  zoomToCursor: boolean;
  enableDamping: boolean;
  dampingFactor: number;
  screenSpacePanning: boolean;
}

/**
 * How quickly a drag comes to rest once let go: three's default (0.05) keeps
 * the table drifting for over a second, which reads as the view not doing
 * what it was told. This settles it in about a quarter of a second.
 */
export const DAMPING_FACTOR = 0.15;

/** How long the glide back to the starting view lasts, in seconds. */
export const RESET_SECONDS = 0.6;

/** The camera's starting elevation above the table, looking from the south. */
export const START_ELEVATION = (50 * Math.PI) / 180;

/**
 * Applies the gesture map. Left-drag pans (the controls turn it into a
 * rotate while Shift, Ctrl or Command is held), right-drag rotates, the
 * middle button and the wheel zoom; one finger pans, and two fingers are
 * left to the app. Pans stay on the table plane, and zooming follows the pointer.
 */
export function applyCameraInput(controls: CameraInputTarget): void {
  controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
  // Two fingers are the app's own (`twoFingerStep` in `trackpad.ts`): pinch, twist and slide, as on a phone.
  controls.touches = { ONE: TOUCH.PAN, TWO: null };
  controls.zoomToCursor = true;
  controls.enableDamping = true;
  controls.dampingFactor = DAMPING_FACTOR;
  controls.screenSpacePanning = false;
}

/** The starting camera offset from the board's centre: from the south and above, `fit` away. */
export function startOffset(fit: number): Offset {
  return { x: 0, y: Math.sin(START_ELEVATION) * fit, z: Math.cos(START_ELEVATION) * fit };
}

/** Smoothstep on [0, 1]: eases in and out, clamped outside it. */
export function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * The camera offset `t` of the way (0…1, eased by the caller) from `from` to
 * `to`, blended by distance, height angle and compass direction rather than
 * straight across: a straight line between two views on opposite sides of
 * the table would pass through the target and dip towards the table, while
 * this keeps the camera on its sphere and turns the short way round.
 */
export function blendOffset(from: Offset, to: Offset, t: number): Offset {
  const r0 = Math.hypot(from.x, from.y, from.z);
  const r1 = Math.hypot(to.x, to.y, to.z);
  if (r0 === 0 || r1 === 0) {
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t };
  }
  const polar0 = Math.acos(Math.max(-1, Math.min(1, from.y / r0)));
  const polar1 = Math.acos(Math.max(-1, Math.min(1, to.y / r1)));
  const az0 = Math.atan2(from.x, from.z);
  const az1 = Math.atan2(to.x, to.z);
  let turn = az1 - az0;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  const r = r0 + (r1 - r0) * t;
  const polar = polar0 + (polar1 - polar0) * t;
  const az = az0 + turn * t;
  return { x: r * Math.sin(polar) * Math.sin(az), y: r * Math.cos(polar), z: r * Math.sin(polar) * Math.cos(az) };
}
