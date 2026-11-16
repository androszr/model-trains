import { Color, DirectionalLight, HemisphereLight, type Mesh, MeshStandardMaterial, type Object3D, type Scene, Vector3 } from 'three';
import { ease } from './cameraInput';
import { PALETTE } from './palette';

/** The names `createLights` gives the sun and the sky light, so `applyDaylight` can find them. */
export const SUN_NAME = 'sun';
export const SKY_LIGHT_NAME = 'sky-light';

export type TimeOfDay = 'day' | 'dusk';

/** `blend` is how far into dusk the scene is: 0 is full day, 1 is full dusk. */
export interface DaylightState {
  target: TimeOfDay;
  blend: number;
}

/** Seconds a full fade between day and dusk takes. */
export const DUSK_SECONDS = 1.5;

/** Where the sun sits today, as a unit vector from the table's centre. */
export const DAY_SUN_DIRECTION: Vector3 = new Vector3(-0.6, 1.6, 0.9).normalize();
/** Low in the west: an elevation of about 17 degrees. */
export const DUSK_SUN_DIRECTION: Vector3 = new Vector3(-0.93, 0.29, 0.22).normalize();

const DAY_SUN_INTENSITY = 2.4;
const DUSK_SUN_INTENSITY = 1.5;
const DAY_SKY_INTENSITY = 1.2;
const DUSK_SKY_INTENSITY = 0.55;

/** How far the sun stands from the table's centre for a shadow `reach`; the same at every time of day. */
export function sunDistance(reach: number): number {
  return reach * Math.hypot(-0.6, 1.6, 0.9);
}

export function createDaylight(): DaylightState {
  return { target: 'day', blend: 0 };
}

export function toggleTimeOfDay(state: DaylightState): DaylightState {
  return { ...state, target: state.target === 'day' ? 'dusk' : 'day' };
}

/** Moves `blend` toward the target by `dt` of a fade; a long gap moves it one fade at most. */
export function stepDaylight(state: DaylightState, dt: number): DaylightState {
  if (!Number.isFinite(dt) || dt < 0) return state;
  const goal = state.target === 'dusk' ? 1 : 0;
  const step = Math.min(dt, DUSK_SECONDS) / DUSK_SECONDS;
  const blend = goal > state.blend ? Math.min(goal, state.blend + step) : Math.max(goal, state.blend - step);
  return { ...state, blend };
}

export function isSettled(state: DaylightState): boolean {
  return state.blend === (state.target === 'dusk' ? 1 : 0);
}

export interface Daylight {
  sun: { color: Color; intensity: number; direction: Vector3 };
  sky: Color;
  ground: Color;
  skyIntensity: number;
  /** 0 by day, 1 at dusk, eased. */
  glow: number;
}

/** Every light value for `blend` (0 day, 1 dusk); the day end is exactly what the scene used before dusk existed. */
export function daylightAt(blend: number): Daylight {
  const t = ease(blend);
  const mix = (from: number, to: number): number => from + (to - from) * t;
  return {
    sun: {
      color: new Color().lerpColors(new Color(PALETTE.sun), new Color(PALETTE.duskSun), t),
      intensity: mix(DAY_SUN_INTENSITY, DUSK_SUN_INTENSITY),
      direction: new Vector3().lerpVectors(DAY_SUN_DIRECTION, DUSK_SUN_DIRECTION, t).normalize(),
    },
    sky: new Color().lerpColors(new Color(PALETTE.sky), new Color(PALETTE.duskSky), t),
    ground: new Color().lerpColors(new Color(PALETTE.grass), new Color(PALETTE.duskGround), t),
    skyIntensity: mix(DAY_SKY_INTENSITY, DUSK_SKY_INTENSITY),
    glow: t,
  };
}

/** Marks a mesh to glow: its emissive intensity is `day` by day and `dusk` at dusk. */
export function markGlow(mesh: Mesh, glow: { day: number; dusk: number }): void {
  mesh.userData.glow = { day: glow.day, dusk: glow.dusk };
}

function glowOf(value: unknown): { day: number; dusk: number } | null {
  if (typeof value !== 'object' || value === null) return null;
  const { day, dusk } = value as { day?: unknown; dusk?: unknown };
  return typeof day === 'number' && typeof dusk === 'number' ? { day, dusk } : null;
}

/** Sets the sun, the sky light, the background and every marked glow part to `blend`. */
export function applyDaylight(scene: Scene, world: Object3D, blend: number): void {
  const light = daylightAt(blend);
  const sun = scene.getObjectByName(SUN_NAME);
  if (sun instanceof DirectionalLight) {
    const radius = sun.position.length();
    sun.color.copy(light.sun.color);
    sun.intensity = light.sun.intensity;
    sun.position.copy(light.sun.direction).multiplyScalar(radius);
  }
  const sky = scene.getObjectByName(SKY_LIGHT_NAME);
  if (sky instanceof HemisphereLight) {
    sky.color.copy(light.sky);
    sky.groundColor.copy(light.ground);
    sky.intensity = light.skyIntensity;
  }
  if (scene.background instanceof Color) scene.background.copy(light.sky);

  world.traverse((object) => {
    const glow = glowOf(object.userData.glow);
    if (!glow) return;
    const material = (object as Mesh).material;
    if (material instanceof MeshStandardMaterial) material.emissiveIntensity = glow.day + (glow.dusk - glow.day) * light.glow;
  });
}
