export interface Viewport {
  width: number;
  height: number;
  aspect: number;
  pixelRatio: number;
}

/**
 * The drawing size for a window: width and height floored at 1 pixel, so the
 * aspect is always finite, and the pixel ratio clamped to [1, 2] so a dense
 * phone screen does not render four times the pixels it needs.
 */
export function computeViewport(width: number, height: number, devicePixelRatio: number): Viewport {
  const w = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1;
  const h = Number.isFinite(height) ? Math.max(1, Math.floor(height)) : 1;
  const ratio = Number.isFinite(devicePixelRatio) ? Math.min(2, Math.max(1, devicePixelRatio)) : 1;
  return { width: w, height: h, aspect: w / h, pixelRatio: ratio };
}

/**
 * How far a camera with vertical field of view `fovDegrees` must stand from
 * the centre of a board `width` × `depth` for the whole board to fit at
 * `aspect` — a portrait screen has the narrower horizontal view, so it needs
 * the camera further away.
 */
export function fitDistance(width: number, depth: number, fovDegrees: number, aspect: number): number {
  const radius = Math.hypot(width, depth) / 2;
  const vertical = (fovDegrees * Math.PI) / 180;
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * Math.max(aspect, 1e-3));
  return radius / Math.sin(Math.min(vertical, horizontal) / 2);
}

/**
 * How far the orbit target may be panned from the board's centre: the radius
 * of the largest circle that fits inside the board, so the point the camera
 * circles — the centre of the screen — always lies over the table and the
 * board can never be panned out of view, however close the camera is.
 */
export function panLimit(width: number, depth: number): number {
  return Math.max(0, Math.min(width, depth) / 2);
}

/**
 * The far clip distance for a camera that may stand up to `maxDistance` from
 * its orbit target, where that target can itself be panned (by `panLimit`)
 * anywhere inside a board of bounding radius `boardRadius`: far enough that
 * no part of the board is cut off at the furthest zoom-out.
 */
export function farPlane(maxDistance: number, boardRadius: number): number {
  return maxDistance + 2 * boardRadius;
}

/**
 * The near clip distance for a camera that never comes closer than
 * `minDistance` to its orbit target. A fixed tiny near plane wastes the depth
 * buffer: at full zoom-out on a big board the depth step (≈ z² / (near · 2²⁴))
 * grows past the few-millimetre gaps between grass, slab and ballast and they
 * flicker. An eighth of the closest zoom keeps the step under a hundredth of a
 * cell for the 24 × 14 board while staying short of the table at the lowest
 * camera angle; it never drops below 0.05.
 */
export function nearPlane(minDistance: number): number {
  return Math.max(0.05, minDistance / 8);
}
