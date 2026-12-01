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
 * How far the orbit target may be panned from the board's centre: half the
 * board's diagonal, the circle through its corners, so a close-up view can
 * reach every edge and corner of the table. The circle alone would let the
 * target off the board's long sides; `clampToBoard` / `clampViewTarget`
 * hold it to the board's rectangle every frame, so the centre of the screen
 * still always lies over the table. A board with no width or depth gives 0.
 */
export function panLimit(width: number, depth: number): number {
  if (!(width > 0) || !(depth > 0)) return 0;
  return Math.hypot(width, depth) / 2;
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

/** The flattest the camera may lie: just under a quarter turn from straight down, never under the table. */
export const MAX_POLAR_ANGLE = Math.PI / 2 - 0.08;

/**
 * The largest polar angle (measured from straight down onto the table) a
 * camera `distance` from its target may take while staying at least
 * `clearance` above the table. Its height is `distance · cos(polar)`, so
 * holding `polar ≤ acos(clearance / distance)` keeps it at or above
 * `clearance`; far out that is looser than `MAX_POLAR_ANGLE`, which then
 * applies unchanged. With no clearance it is always `MAX_POLAR_ANGLE`.
 */
export function polarLimit(distance: number, clearance: number): number {
  if (clearance <= 0) return MAX_POLAR_ANGLE;
  return Math.min(MAX_POLAR_ANGLE, Math.acos(Math.min(1, clearance / Math.max(distance, 1e-9))));
}

/**
 * How far from the camera the near clip rectangle reaches at its corners,
 * for a vertical field of view `fovDegrees` at `aspect`:
 * `near · √(1 + tan²(v/2) + tan²(h/2))`, with `tan(h/2) = tan(v/2) · aspect`.
 */
export function nearPlaneReach(near: number, fovDegrees: number, aspect: number): number {
  const t = Math.tan((fovDegrees * Math.PI) / 360);
  return near * Math.sqrt(1 + t * t + (t * aspect) ** 2);
}

export interface CloseLimits {
  /** The closest the camera may come to its target. */
  minDistance: number;
  /** The camera's near clip distance. */
  near: number;
  /** The lowest the camera may go: 0 without a hill. */
  clearance: number;
}

/**
 * How far the near clip rectangle's corners may reach from the camera while
 * a hill is on the table. The camera's floor is the hill's clearance plus
 * this, so it fixes how flat the closest view may lie: about 24° above the
 * table at the 24 × 14 board's closest zoom (a little more on a very narrow
 * screen, where depth precision at full zoom-out holds the near plane out).
 */
export const NEAR_REACH_BUDGET = 0.25;

/** The coarsest depth step allowed at full zoom-out: under the thinnest layer gap on the table (0.01). */
const MAX_DEPTH_STEP = 0.009;

/**
 * The closest the camera may come to the board's centre of view, before any
 * hill raises it: a quarter of the board's bounding radius, at least 0.6 —
 * but never further than `MAX_CLOSEST_ZOOM`, so a bigger board does not take
 * away how close one can get to a train. The one thing that may push it past
 * that cap is depth precision: the near clip is an eighth of this, and at
 * `maxDistance` the depth step (≈ z² / (near · 2²⁴)) must stay under
 * `MAX_DEPTH_STEP`, which only binds on a big board on a narrow screen.
 */
export function closestZoom(boardRadius: number, maxDistance = 0): number {
  const byBoard = Math.max(0.6, Math.min(boardRadius * 0.25, MAX_CLOSEST_ZOOM));
  return Math.max(byBoard, (8 * maxDistance ** 2) / (MAX_DEPTH_STEP * 2 ** 24));
}

/**
 * The cap on `closestZoom`: what the original 24 × 14 board gave, so its
 * views are unchanged and a grown board zooms in just as close.
 */
export const MAX_CLOSEST_ZOOM = (Math.hypot(24, 14) / 2) * 0.25;

/**
 * The closest zoom, the near clip and the camera's height floor together.
 * `hillClearance` is the height the camera itself must stay above (the hill's
 * peak plus a margin, 0 for none). The near clip rectangle reaches
 * `nearPlaneReach` from the camera, so with a hill the near plane is pulled in
 * until that reach is at most `NEAR_REACH_BUDGET` — but never under 0.05,
 * never further out than `nearPlane` would put it, and never so far in that
 * the depth step at `maxDistance` (≈ z² / (near · 2²⁴)) passes
 * `MAX_DEPTH_STEP`, which only binds on a very narrow screen. The floor is the
 * clearance plus the reach that results, so no corner of the near clip can
 * dip into the mound; `minDistance` is at least the floor, so `polarLimit`
 * can always hold it. Without a hill this is exactly `baseMinDistance` and
 * `nearPlane` of it.
 */
export function closeLimits(
  baseMinDistance: number,
  hillClearance: number,
  fovDegrees: number,
  aspect: number,
  maxDistance = 0,
): CloseLimits {
  const near = nearPlane(baseMinDistance);
  if (hillClearance <= 0) return { minDistance: baseMinDistance, near, clearance: 0 };
  const k = nearPlaneReach(1, fovDegrees, aspect);
  const depthNear = maxDistance ** 2 / (MAX_DEPTH_STEP * 2 ** 24);
  const pulledIn = Math.min(near, Math.max(0.05, NEAR_REACH_BUDGET / k, depthNear));
  const clearance = hillClearance + pulledIn * k;
  return { minDistance: Math.max(baseMinDistance, clearance), near: pulledIn, clearance };
}

/**
 * The camera's offset from its target (y up), lifted when it lies below
 * `polarLimit` for its own length: same length, same compass direction, polar
 * angle brought back to the limit. The orbit controls' `update()` clamps the polar
 * angle before it applies the frame's zoom, so a fast zoom-in can end a frame
 * under the limit; this is the correction applied after it. Returns the
 * offset unchanged when it is already high enough.
 */
export function liftOffset(offset: { x: number; y: number; z: number }, clearance: number): { x: number; y: number; z: number } {
  const distance = Math.hypot(offset.x, offset.y, offset.z);
  if (clearance <= 0 || distance === 0) return { ...offset };
  const limit = polarLimit(distance, clearance);
  const polar = Math.acos(Math.max(-1, Math.min(1, offset.y / distance)));
  const across = Math.hypot(offset.x, offset.z);
  if (polar <= limit || across === 0) return { ...offset };
  const scale = (distance * Math.sin(limit)) / across;
  return { x: offset.x * scale, y: distance * Math.cos(limit), z: offset.z * scale };
}

/** The view as plain numbers: the orbit target and the camera's offset from it. Declared here, not imported, so render never reaches into `src/drive/`. */
export type Pose = { target: { x: number; y: number; z: number }; offset: { x: number; y: number; z: number } };

/**
 * A remembered view pulled back inside today's limits: the target on the table
 * plane and no further from the origin than `panLimit`, the offset's length
 * within `[minDistance, maxDistance]`, and the camera lifted over the hill as
 * `liftOffset` does. Pure; assumes a non-zero offset.
 */
export function clampCameraPose(
  pose: Pose,
  limits: { panLimit: number; minDistance: number; maxDistance: number; clearance: number },
): Pose {
  const across = Math.hypot(pose.target.x, pose.target.z);
  const pull = across > limits.panLimit ? limits.panLimit / across : 1;
  const target = { x: pose.target.x * pull, y: 0, z: pose.target.z * pull };
  const length = Math.hypot(pose.offset.x, pose.offset.y, pose.offset.z);
  const wanted = Math.min(limits.maxDistance, Math.max(limits.minDistance, length));
  const scale = length > 0 ? wanted / length : 1;
  const sized = { x: pose.offset.x * scale, y: pose.offset.y * scale, z: pose.offset.z * scale };
  return { target, offset: liftOffset(sized, limits.clearance) };
}

/**
 * A pointer position in client pixels as normalised device coordinates over
 * the canvas's `rect`: `x` runs −1 (left) to 1 (right), `y` runs −1 (bottom)
 * to 1 (top). A rect with no size gives the centre.
 */
export function pointerToNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  if (!(rect.width > 0) || !(rect.height > 0)) return { x: 0, y: 0 };
  return { x: ((clientX - rect.left) / rect.width) * 2 - 1, y: -(((clientY - rect.top) / rect.height) * 2 - 1) };
}
