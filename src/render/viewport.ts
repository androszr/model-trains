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
