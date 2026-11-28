import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { ease } from './cameraInput';

// The engine's two glow parts (plan `plans/2026-11-21-cab-glow-and-firebox-flicker.md`).
// The cab panes are marked with `markGlow` and follow the dusk fade like the
// station windows; the firebox is not marked, because it changes every frame:
// `flickerFirebox` writes it from the same steady level times a flicker.

/** The cab panes are `cab-pane-right` (z > 0) and `cab-pane-left` (z < 0). */
export const CAB_PANE_NAME_PREFIX = 'cab-pane-';
export const FIREBOX_NAME = 'firebox';

/** Emissive intensity of the cab panes, by day and at dusk (`markGlow`'s shape). */
export const CAB_GLOW = { day: 0.15, dusk: 1.0 } as const;
/** Steady emissive intensity of the firebox, by day and at dusk, before the flicker. */
export const FIREBOX_GLOW = { day: 0.25, dusk: 1.6 } as const;

/** The flicker never drops below this share of the steady level, so the fire never goes out. */
export const FLICKER_MIN = 0.6;
/** The flicker's ceiling: the steady level itself. */
export const FLICKER_MAX = 1;

const TAU = 2 * Math.PI;

/**
 * The firebox's flicker at `seconds` since the page started: a fixed blend of
 * three incommensurate waves, in `[FLICKER_MIN, FLICKER_MAX]`. Pure — the same
 * moment always gives the same number; a non-finite time reads as steady.
 */
export function fireboxFlicker(seconds: number): number {
  if (!Number.isFinite(seconds)) return FLICKER_MAX;
  const mixed = (Math.sin(TAU * 1.7 * seconds) + Math.sin(TAU * 2.9 * seconds + 1) + Math.sin(TAU * 4.3 * seconds + 2)) / 3;
  const level = FLICKER_MIN + (FLICKER_MAX - FLICKER_MIN) * (0.5 + 0.5 * mixed);
  return Math.min(FLICKER_MAX, Math.max(FLICKER_MIN, level));
}

/**
 * The firebox's steady level at dusk amount `blend` (0 day, 1 dusk): the same
 * `day + (dusk − day) · glow` that `applyDaylight` writes for a mesh marked with
 * `FIREBOX_GLOW` — a test pins the two together.
 */
export function fireboxLevel(blend: number): number {
  return FIREBOX_GLOW.day + (FIREBOX_GLOW.dusk - FIREBOX_GLOW.day) * ease(blend);
}

/** Sets the engine's firebox to its steady level times the flicker; an engine without one is left alone. */
export function flickerFirebox(locomotive: Object3D, seconds: number, blend: number): void {
  const firebox = locomotive.getObjectByName(FIREBOX_NAME);
  if (!(firebox instanceof Mesh)) return;
  const material: unknown = firebox.material;
  if (material instanceof MeshStandardMaterial) material.emissiveIntensity = fireboxLevel(blend) * fireboxFlicker(seconds);
}
