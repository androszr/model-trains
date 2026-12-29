// Plane-mirror maths for the window's reflections (plan `plans/2026-12-04-reflect-lamps-in-window-at-night.md`).
// Pure, no `three`: where a lamp's mirror image shows on a pane, how big, and how strongly by time of day.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** A plane `x = glass.x`, bounded by the opening. */
export interface Glass {
  x: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface Spot {
  y: number;
  z: number;
  /** Perspective ratio: a halo of radius `r` at the image draws as `r * scale` on the glass. */
  scale: number;
}

/** One lamp to mirror: where it is in world space, its halo radius and its palette colour. */
export interface Reflector {
  position: Vec3;
  radius: number;
  color: number;
}

/** World radius of the glow halo at the lamp's image, before `scale`. */
export const HALO_RADIUS = { station: 0.8, engine: 1.4 } as const;

/** How strong the spots are at dusk, against 1 at night. */
export const REFLECTION_DUSK = 0.25;

export function mirrorAcross(point: Vec3, planeX: number): Vec3 {
  return { x: 2 * planeX - point.x, y: point.y, z: point.z };
}

/** Where the camera sees the lamp's mirror image on the glass, or null when it is not on the glass. */
export function reflectionSpot(camera: Vec3, lamp: Vec3, glass: Glass): Spot | null {
  const all = [camera.x, camera.y, camera.z, lamp.x, lamp.y, lamp.z, glass.x, glass.minY, glass.maxY, glass.minZ, glass.maxZ];
  if (!all.every(Number.isFinite)) return null;
  if (!(camera.x < glass.x) || !(lamp.x < glass.x)) return null;
  const image = mirrorAcross(lamp, glass.x);
  const t = (glass.x - camera.x) / (image.x - camera.x);
  const y = camera.y + t * (image.y - camera.y);
  const z = camera.z + t * (image.z - camera.z);
  if (y < glass.minY || y > glass.maxY || z < glass.minZ || z > glass.maxZ) return null;
  return { y, z, scale: t };
}

/** 0 by day, faint at dusk, 1 at night, from the day-to-night blend (0 day, 1 dusk, 2 night). */
export function reflectionStrength(position: number): number {
  if (!Number.isFinite(position)) return 0;
  const p = Math.min(2, Math.max(0, position));
  return p <= 1 ? REFLECTION_DUSK * p : REFLECTION_DUSK + (1 - REFLECTION_DUSK) * (p - 1);
}
