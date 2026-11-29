/**
 * Where the engine's sounds sit between the speakers and how loud they are,
 * from the engine's position in the camera's own space. Plain arithmetic: the
 * drawing code says where the engine is relative to the camera, this turns
 * that into a stereo pan and a gain. Imports nothing from three or the renderer.
 */

/** Gain once the camera is as far away as it may go; the floor that keeps the train audible. */
export const DISTANCE_FLOOR = 0.25;
/** Multiplier once the engine is fully off the screen. */
export const OFFSCREEN_GAIN = 0.6;
/** How far past the screen edge, in screen half-widths, the off-screen drop finishes blending in. */
export const OFFSCREEN_FADE = 0.5;
/** Time constant of the glide the audio graph applies to pan and gain. */
export const SPATIAL_GLIDE_SECONDS = 0.05;

export interface SoundPlacementInput {
  /** The engine in camera space, board units; the camera looks down -z. */
  x: number;
  y: number;
  z: number;
  tanHalfFov: number;
  aspect: number;
  /** The camera's closest and farthest allowed distance. */
  closest: number;
  farthest: number;
}

export interface SoundPlacement {
  /** -1 fully left, 1 fully right. */
  pan: number;
  gain: number;
}

const NEUTRAL: SoundPlacement = { pan: 0, gain: 1 };

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function smoothstep(a: number, b: number, value: number): number {
  const t = clamp((value - a) / Math.max(b - a, 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Screen position in half-screens from the centre. The depth is |z|, so an
 * engine behind the camera keeps its true side instead of mirroring.
 */
export function screenPosition(input: SoundPlacementInput): { sx: number; sy: number; behind: boolean } {
  const depth = Math.max(Math.abs(input.z), 1e-6);
  return {
    sx: input.x / (depth * input.tanHalfFov * input.aspect),
    sy: input.y / (depth * input.tanHalfFov),
    behind: input.z > 0,
  };
}

/** 1 at the closest zoom, DISTANCE_FLOOR at the farthest, strictly decreasing between. */
export function distanceGain(distance: number, closest: number, farthest: number): number {
  const d = clamp((distance - closest) / Math.max(farthest - closest, 1e-9), 0, 1);
  return 1 / (1 + (1 / DISTANCE_FLOOR - 1) * d);
}

/** 1 on screen, falling gradually to OFFSCREEN_GAIN past the edge (and behind the camera). */
export function offscreenFactor(sx: number, sy: number, behind: boolean): number {
  const edge = behind ? 1 : smoothstep(1, 1 + OFFSCREEN_FADE, Math.max(Math.abs(sx), Math.abs(sy)));
  return 1 - (1 - OFFSCREEN_GAIN) * edge;
}

export function soundPlacement(input: SoundPlacementInput): SoundPlacement {
  const values = [input.x, input.y, input.z, input.tanHalfFov, input.aspect, input.closest, input.farthest];
  if (!values.every(Number.isFinite) || input.farthest <= input.closest) return { ...NEUTRAL };
  if (input.tanHalfFov <= 0 || input.aspect <= 0) return { ...NEUTRAL };
  const { sx, sy, behind } = screenPosition(input);
  const distance = Math.hypot(input.x, input.y, input.z);
  return {
    pan: clamp(sx, -1, 1),
    gain: distanceGain(distance, input.closest, input.farthest) * offscreenFactor(sx, sy, behind),
  };
}
