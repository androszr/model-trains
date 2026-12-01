/**
 * Per-frame car sounds, pure: numbers in, numbers out. A moving car hums at a
 * level taken from its speed; a car held still at a closed crossing counts its
 * wait and gives at most one toot per wait, chosen by a hash of its id and the
 * wait's index (never a dice roll). Nothing here knows about audio or meshes.
 */
import { CAR_COUNT, CAR_GAP, CAR_LENGTH, CAR_SPEED, type Car, type CarsState, type StopLine } from '../track/cars';
import { hashUnit } from '../track/hash';
import { MAX_STEP_SECONDS } from '../track/motion';
import type { SoundPlacement } from './spatial';

/** Seconds a car stands at a closed crossing before the earliest toot (assumption). */
export const HONK_MIN_WAIT = 3;
/** The toot comes this much later at most (assumption). */
export const HONK_WAIT_SPREAD = 3;
/** The fraction of waits that earn a toot (assumption). */
export const HONK_CHANCE = 0.4;
/** A stopped car with a closed stop line at most this far ahead is in the queue. */
export const QUEUE_REACH = CAR_COUNT * (CAR_LENGTH + CAR_GAP);

export interface CarSoundCue {
  readonly id: number;
  /** 0..1, the hum's level; 0 is silent. */
  readonly hum: number;
  /** 0..1, fixed per car. */
  readonly pitch: number;
  readonly honk: boolean;
}

export type CarSoundCues = readonly CarSoundCue[];

export interface CarSound extends CarSoundCue {
  readonly placement: SoundPlacement;
}

export interface CarWait {
  readonly waited: number;
  readonly waits: number;
  readonly honked: boolean;
}

export interface CarSoundState {
  /** Indexed by car id. */
  readonly waits: readonly CarWait[];
}

export function createCarSounds(): CarSoundState {
  return { waits: [] };
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** Standing still with a closed stop line just ahead. */
export function isWaiting(car: Car, stops: readonly StopLine[]): boolean {
  return (
    car.speed === 0 &&
    stops.some((s) => s.closed && s.at - car.distance >= -1e-6 && s.at - car.distance <= QUEUE_REACH)
  );
}

/** Seconds into wait number `wait` at which car `id` toots, or null when this wait earns none. */
export function honkDelay(id: number, wait: number): number | null {
  return hashUnit(`car-${id}`, 1000 + wait) < HONK_CHANCE
    ? HONK_MIN_WAIT + HONK_WAIT_SPREAD * hashUnit(`car-${id}`, 2000 + wait)
    : null;
}

export function carPitch(id: number): number {
  return hashUnit(`car-${id}`, 7);
}

const FRESH_WAIT: CarWait = { waited: 0, waits: 0, honked: false };

export function stepCarSounds(
  state: CarSoundState,
  frame: { dt: number; cars: CarsState; stops: readonly StopLine[] },
): { state: CarSoundState; cues: CarSoundCues } {
  const step = Number.isFinite(frame.dt) ? Math.min(MAX_STEP_SECONDS, Math.max(0, frame.dt)) : 0;
  const waits: CarWait[] = [];
  for (let i = 0; i < state.waits.length; i += 1) waits[i] = state.waits[i] ?? FRESH_WAIT;
  const cues: CarSoundCue[] = [];
  frame.cars.forEach((car, index) => {
    const id = car.id ?? index;
    const wait = state.waits[id] ?? FRESH_WAIT;
    let next = wait;
    let honk = false;
    if (isWaiting(car, frame.stops)) {
      const waited = wait.waited + step;
      const delay = honkDelay(id, wait.waits);
      honk = !wait.honked && delay !== null && waited >= delay && step > 0;
      next = { waited, waits: wait.waits, honked: wait.honked || honk };
    } else if (wait.waited > 0) {
      next = { waited: 0, waits: wait.waits + 1, honked: false };
    }
    for (let j = waits.length; j < id; j += 1) waits[j] = FRESH_WAIT;
    waits[id] = next;
    cues.push({ id, hum: clamp01(car.speed / CAR_SPEED), pitch: carPitch(id), honk });
  });
  return { state: { waits }, cues };
}
