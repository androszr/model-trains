import { Color, DirectionalLight, HemisphereLight, type Mesh, MeshStandardMaterial, type Object3D, PointLight, type Scene, SpotLight, Vector3 } from 'three';
import { ease } from './cameraInput';
import { shadeRoom } from './look/exactColour';
import { PALETTE } from './palette';

/** The names `createLights` gives the sun and the sky light, so `applyDaylight` can find them. */
export const SUN_NAME = 'sun';
export const SKY_LIGHT_NAME = 'sky-light';

export type TimeOfDay = 'day' | 'dusk' | 'night';

/** The settings in blend order: `blend` 0 is day, 1 is dusk, 2 is night. */
export const TIME_OF_DAY_ORDER = ['day', 'dusk', 'night'] as const;

/** What the time-of-day button says for each setting. */
export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = { day: 'Day', dusk: 'Dusk', night: 'Night' };

/**
 * `blend` is where in the day the scene is, from 0 (day) through 1 (dusk) to
 * 2 (night). While `running`, the day moves by itself in `direction`; otherwise
 * `blend` fades toward `target`. In memory only: nothing here is saved.
 */
export interface DaylightState {
  target: TimeOfDay;
  blend: number;
  running: boolean;
  direction: 1 | -1;
}

/** Seconds a fade between two neighbouring settings takes. */
export const DUSK_SECONDS = 1.5;
/** Seconds the running day takes for a whole loop: day, dusk, night, dusk, day. */
export const CYCLE_SECONDS = 240;

const LAST = TIME_OF_DAY_ORDER.length - 1;

/** Where the sun sits by day, as a unit vector from the table's centre. */
export const DAY_SUN_DIRECTION: Vector3 = new Vector3(-0.6, 1.6, 0.9).normalize();
/** Low in the west: an elevation of about 17 degrees. */
export const DUSK_SUN_DIRECTION: Vector3 = new Vector3(-0.93, 0.29, 0.22).normalize();
/** The moon: high in the east, an elevation of about 50 degrees, so night shadows fall short and the other way. */
export const NIGHT_SUN_DIRECTION: Vector3 = new Vector3(0.55, 0.77, -0.32).normalize();

const DAY_SUN_INTENSITY = 2.4;
const DUSK_SUN_INTENSITY = 1.5;
const NIGHT_SUN_INTENSITY = 0.5;
const DAY_SKY_INTENSITY = 1.2;
const DUSK_SKY_INTENSITY = 0.55;
const NIGHT_SKY_INTENSITY = 0.25;

/** How far the sun stands from the table's centre for a shadow `reach`; the same at every time of day. */
export function sunDistance(reach: number): number {
  return reach * Math.hypot(-0.6, 1.6, 0.9);
}

export function timeOfDayPosition(t: TimeOfDay): number {
  return TIME_OF_DAY_ORDER.indexOf(t);
}

/** The setting nearest a blend position; halfway rounds toward day. */
export function nearestTimeOfDay(position: number): TimeOfDay {
  const p = Number.isFinite(position) ? Math.min(LAST, Math.max(0, position)) : 0;
  return TIME_OF_DAY_ORDER[Math.ceil(p - 0.5)] ?? 'day';
}

/** The setting after `t` on the button: day, dusk, night, then day again. */
export function nextTimeOfDay(t: TimeOfDay): TimeOfDay {
  return TIME_OF_DAY_ORDER[(timeOfDayPosition(t) + 1) % TIME_OF_DAY_ORDER.length] ?? 'day';
}

export function createDaylight(): DaylightState {
  return { target: 'day', blend: 0, running: false, direction: 1 };
}

/** The time-of-day button: stops any run and aims one setting past the one shown. */
export function cycleTimeOfDay(state: DaylightState): DaylightState {
  return { ...state, running: false, target: nextTimeOfDay(shownTimeOfDay(state)) };
}

/** The one day button: night goes to day, anything else to night; a running day stops. */
export function toggleDayNight(state: DaylightState): DaylightState {
  return { ...state, running: false, target: shownTimeOfDay(state) === 'night' ? 'day' : 'night' };
}

/** Run the day from where the light is now; from night it heads back toward dawn. */
export function startCycle(state: DaylightState): DaylightState {
  return { ...state, running: true, direction: state.blend >= LAST ? -1 : 1 };
}

/** Stop the run; the light settles to the nearest setting so the button stays truthful. */
export function stopCycle(state: DaylightState): DaylightState {
  return { ...state, running: false, target: nearestTimeOfDay(state.blend) };
}

/** The setting the button names: the nearest one while running, else the one chosen. */
export function shownTimeOfDay(state: DaylightState): TimeOfDay {
  return state.running ? nearestTimeOfDay(state.blend) : state.target;
}

/**
 * Moves the day on by `dt`. A long gap (a hidden tab) moves it by at most
 * `DUSK_SECONDS` of time, so the light carries on rather than jumping.
 */
export function stepDaylight(state: DaylightState, dt: number): DaylightState {
  if (!Number.isFinite(dt) || dt < 0) return state;
  const step = Math.min(dt, DUSK_SECONDS);
  if (state.running) {
    let blend = state.blend + (state.direction * step * 4) / CYCLE_SECONDS;
    let direction = state.direction;
    if (blend > LAST) {
      blend = 2 * LAST - blend;
      direction = -1;
    } else if (blend < 0) {
      blend = -blend;
      direction = 1;
    }
    return { ...state, blend, direction };
  }
  const goal = timeOfDayPosition(state.target);
  const move = step / DUSK_SECONDS;
  const blend = goal > state.blend ? Math.min(goal, state.blend + move) : Math.max(goal, state.blend - move);
  return { ...state, blend };
}

/** The two bits of a button `paintDaylightButtons` writes; a real `HTMLElement` is one. */
export interface ButtonLike {
  textContent: string | null;
  setAttribute(name: string, value: string): void;
  /** A real element has it; with a `.label` child the word goes there so an icon beside it survives. */
  querySelector?(selector: string): { textContent: string | null } | null;
}

/**
 * Writes the state onto the two buttons: the time-of-day button names the
 * setting shown (text and `aria-label`), Run the day reports `aria-pressed`.
 * Returns the setting it painted, so a caller repaints only when it changes.
 */
export function paintDaylightButtons(state: DaylightState, timeOfDay?: ButtonLike | null, runDay?: ButtonLike | null): TimeOfDay {
  const shown = shownTimeOfDay(state);
  const label = TIME_OF_DAY_LABEL[shown];
  if (timeOfDay) {
    (timeOfDay.querySelector?.('.label') ?? timeOfDay).textContent = label;
    timeOfDay.setAttribute('aria-label', `Time of day: ${label}`);
    timeOfDay.setAttribute('data-time-of-day', shown);
  }
  runDay?.setAttribute('aria-pressed', String(state.running));
  return shown;
}

export function isSettled(state: DaylightState): boolean {
  return !state.running && state.blend === timeOfDayPosition(state.target);
}

export interface Daylight {
  sun: { color: Color; intensity: number; direction: Vector3 };
  sky: Color;
  ground: Color;
  skyIntensity: number;
  /** How strongly the room light (the real look's) shows; 0 in `plain`, which has none. */
  environment: number;
  /** The real look's exposure; 1 in `plain`. */
  exposure: number;
  /** How lit a lamp marked `{ day: 0, dusk: 1 }` is: 0 by day, 1 at dusk and all night. */
  glow: number;
  /** Which pair of settings the position is between: 0 is day to dusk, 1 is dusk to night. */
  segment: 0 | 1;
  /** How far along that pair, eased: 0 at the earlier setting, 1 at the later. */
  t: number;
}

interface Keyframe {
  sun: number;
  sunIntensity: number;
  direction: Vector3;
  sky: number;
  ground: number;
  skyIntensity: number;
  environment: number;
  exposure: number;
}

/** Which lights: today's (`plain`) or the real look's, with a room light, a warmer sun and less sky light. */
export type LightLook = 'plain' | 'real';

const KEYFRAMES: readonly Keyframe[] = [
  { sun: PALETTE.sun, sunIntensity: DAY_SUN_INTENSITY, direction: DAY_SUN_DIRECTION, sky: PALETTE.sky, ground: PALETTE.grass, skyIntensity: DAY_SKY_INTENSITY, environment: 0, exposure: 1 },
  { sun: PALETTE.duskSun, sunIntensity: DUSK_SUN_INTENSITY, direction: DUSK_SUN_DIRECTION, sky: PALETTE.duskSky, ground: PALETTE.duskGround, skyIntensity: DUSK_SKY_INTENSITY, environment: 0, exposure: 1 },
  { sun: PALETTE.nightSun, sunIntensity: NIGHT_SUN_INTENSITY, direction: NIGHT_SUN_DIRECTION, sky: PALETTE.nightSky, ground: PALETTE.nightGround, skyIntensity: NIGHT_SKY_INTENSITY, environment: 0, exposure: 1 },
];

/** The real look's day sun: a little lower and from the south-west, so shadows show the shapes. */
export const REAL_DAY_SUN_DIRECTION: Vector3 = new Vector3(-1.1, 1.3, 1.0).normalize();

/** The sky light is about a third of today's, the sun stronger: the room light fills in the rest. */
export const REAL_SKY_SHARE = 0.35;
export const REAL_DAY_SUN_SHARE = 1.46;
export const REAL_SUN_SHARE = 1.5;

const REAL: readonly { sunShare: number; environment: number; exposure: number; sun?: number; direction?: Vector3 }[] = [
  { sunShare: REAL_DAY_SUN_SHARE, environment: 0.47, exposure: 0.69, sun: PALETTE.lookSun, direction: REAL_DAY_SUN_DIRECTION },
  { sunShare: REAL_SUN_SHARE, environment: 0.3, exposure: 0.75 },
  { sunShare: REAL_SUN_SHARE, environment: 0.12, exposure: 1.4 },
];

const REAL_KEYFRAMES: readonly Keyframe[] = KEYFRAMES.map((frame, i) => {
  const real = REAL[i] as (typeof REAL)[number];
  return {
    ...frame,
    sun: real.sun ?? frame.sun,
    direction: real.direction ?? frame.direction,
    sunIntensity: frame.sunIntensity * real.sunShare,
    skyIntensity: frame.skyIntensity * REAL_SKY_SHARE,
    environment: real.environment,
    exposure: real.exposure,
  };
});

/**
 * Every light value for a position (0 day, 1 dusk, 2 night), blended between
 * the two neighbouring settings; the day and dusk ends are exactly what they
 * were before night existed.
 */
export function daylightAt(position: number, look: LightLook = 'plain'): Daylight {
  const p = Number.isFinite(position) ? Math.min(LAST, Math.max(0, position)) : 0;
  const segment = Math.min(LAST - 1, Math.floor(p)) as 0 | 1;
  const frames = look === 'real' ? REAL_KEYFRAMES : KEYFRAMES;
  const from = frames[segment] as Keyframe;
  const to = frames[segment + 1] as Keyframe;
  const t = ease(p - segment);
  const mix = (a: number, b: number): number => a + (b - a) * t;
  return {
    sun: {
      color: new Color().lerpColors(new Color(from.sun), new Color(to.sun), t),
      intensity: mix(from.sunIntensity, to.sunIntensity),
      direction: new Vector3().lerpVectors(from.direction, to.direction, t).normalize(),
    },
    sky: new Color().lerpColors(new Color(from.sky), new Color(to.sky), t),
    ground: new Color().lerpColors(new Color(from.ground), new Color(to.ground), t),
    skyIntensity: mix(from.skyIntensity, to.skyIntensity),
    environment: mix(from.environment, to.environment),
    exposure: mix(from.exposure, to.exposure),
    glow: segment === 0 ? t : 1,
    segment,
    t,
  };
}

/** How bright unlit things (smoke sprites) should draw at `position`: 1 by day, less as the light goes. */
export function unlitBrightness(position: number): number {
  const day = daylightAt(0);
  const now = daylightAt(position);
  return (now.sun.intensity + now.skyIntensity) / (day.sun.intensity + day.skyIntensity);
}

interface GlowMark {
  day: number;
  dusk: number;
  night?: number;
}

/** A thing the fade drives: a mesh's emissive intensity, or a spot or point light's intensity. */
export type GlowPart = Mesh | SpotLight | PointLight;

/** Marks a mesh, spotlight or point light to glow: its intensity is `day` by day, `dusk` at dusk and `night` (default `dusk`) at night. */
export function markGlow(mesh: GlowPart, glow: GlowMark): void {
  mesh.userData.glow = glow.night === undefined ? { day: glow.day, dusk: glow.dusk } : { day: glow.day, dusk: glow.dusk, night: glow.night };
}

/** Reads a glow mark; one written before night existed reads its night as its dusk. */
function glowOf(value: unknown): Required<GlowMark> | null {
  if (typeof value !== 'object' || value === null) return null;
  const { day, dusk, night } = value as { day?: unknown; dusk?: unknown; night?: unknown };
  if (typeof day !== 'number' || typeof dusk !== 'number') return null;
  return { day, dusk, night: typeof night === 'number' ? night : dusk };
}

/** Every marked glow part in `world`. Walk the scene once and reuse the list every frame. */
export function collectGlow(world: Object3D): GlowPart[] {
  const found: GlowPart[] = [];
  world.traverse((object) => {
    if (!glowOf(object.userData.glow)) return;
    if (object instanceof SpotLight || object instanceof PointLight || (object as Mesh).material instanceof MeshStandardMaterial) found.push(object as GlowPart);
  });
  return found;
}

/** How much of the sky colour the pane keeps as its lit colour; the rest of what it shows is its own glow, so it reads as sky blue and never washes out to white. */
export const PANE_DIFFUSE = 0.35;

/**
 * The room's own night light: how strongly a room surface shows its own
 * colour, moonlit, at dusk and at night, so no wall falls to black. Day is 0
 * (the sun and the sky light do the work). Only room surfaces carry it; the
 * board's lighting is untouched.
 */
export const ROOM_FILL_DUSK = 0.05;
export const ROOM_FILL_NIGHT = 0.3;

/** The room fill at a blend position (0 day, 1 dusk, 2 night). */
export function roomFillAt(position: number): number {
  const p = Math.min(2, Math.max(0, position));
  return p <= 1 ? ROOM_FILL_DUSK * p : ROOM_FILL_DUSK + (ROOM_FILL_NIGHT - ROOM_FILL_DUSK) * (p - 1);
}

/** Tags a room mesh whose `emissiveIntensity` follows `roomFillAt`. Its emissive colour and map are set when it is built. */
export function markRoomSurface(mesh: Mesh): void {
  mesh.userData.roomSurface = true;
  for (const material of [mesh.material].flat()) shadeRoom(material);
}

/** Every room surface under `root`. Walk once and reuse the list every frame. */
export function collectRoomSurfaces(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object) => {
    if (object.userData.roomSurface === true && (object as Mesh).material instanceof MeshStandardMaterial) found.push(object as Mesh);
  });
  return found;
}

/** Tags a mesh as a window onto the sky: `applyDaylight` paints it the sky's colour. */
export function markSkyPane(mesh: Mesh): void {
  mesh.userData.skyPane = true;
}

/** Every sky pane under `root`. Walk once and reuse the list every frame. */
export function collectSkyPanes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object) => {
    if (object.userData.skyPane === true && (object as Mesh).material instanceof MeshStandardMaterial) found.push(object as Mesh);
  });
  return found;
}

/** Sets the sun, the sky light, the background, every glow part and every sky pane to a position (0 day, 1 dusk, 2 night). */
export function applyDaylight(
  scene: Scene,
  world: Object3D,
  position: number,
  glow: readonly GlowPart[] = collectGlow(world),
  skyPanes: readonly Mesh[] = collectSkyPanes(scene),
  roomSurfaces: readonly Mesh[] = collectRoomSurfaces(scene),
  look: LightLook = 'plain',
): void {
  const light = daylightAt(position, look);
  scene.environmentIntensity = light.environment || 1;
  scene.userData.exposure = light.exposure;
  // The lights hang straight off the scene: look there only, never down through the world.
  const sun = scene.children.find((child) => child.name === SUN_NAME);
  if (sun instanceof DirectionalLight) {
    // Measured from the target, which the real look moves to what is in view.
    const radius = sun.position.distanceTo(sun.target.position);
    sun.color.copy(light.sun.color);
    sun.intensity = light.sun.intensity;
    sun.position.copy(light.sun.direction).multiplyScalar(radius).add(sun.target.position);
  }
  const sky = scene.children.find((child) => child.name === SKY_LIGHT_NAME);
  if (sky instanceof HemisphereLight) {
    sky.color.copy(light.sky);
    sky.groundColor.copy(light.ground);
    sky.intensity = light.skyIntensity;
  }
  if (scene.background instanceof Color) scene.background.copy(light.sky);
  for (const pane of skyPanes) {
    const material = pane.material;
    if (!(material instanceof MeshStandardMaterial)) continue;
    material.color.copy(light.sky).multiplyScalar(PANE_DIFFUSE);
    material.emissive.copy(light.sky);
  }

  const fill = roomFillAt(position);
  for (const surface of roomSurfaces) {
    if (surface.material instanceof MeshStandardMaterial) surface.material.emissiveIntensity = fill;
  }

  for (const part of glow) {
    const mark = glowOf(part.userData.glow);
    if (!mark) continue;
    const [from, to] = light.segment === 0 ? [mark.day, mark.dusk] : [mark.dusk, mark.night];
    const level = from + (to - from) * light.t;
    if (part instanceof SpotLight || part instanceof PointLight) {
      part.intensity = level;
      continue;
    }
    const material = part.material;
    if (material instanceof MeshStandardMaterial) material.emissiveIntensity = level;
  }
}
