/**
 * The chimney's puffs as pure frame state: one is born on every wheel beat,
 * sized and shaded by how hard the engine is working, then rises, drifts with
 * a steady breeze, grows and fades until it is gone. A fixed pool caps how
 * many exist at once. No randomness: each puff's variation comes from its
 * serial number. Pure; no rendering types.
 */
import { beatFractions } from './beats';
import { MAX_STEP_SECONDS } from './motion';

/** Most puffs alive at once; the oldest is recycled when a new one would pass it. */
export const PUFF_POOL = 64;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** One live puff. `age` and `life` are in seconds; `darkness` is in `[0, 1]`. */
export interface Puff {
  readonly serial: number;
  readonly age: number;
  readonly life: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly size: number;
  readonly darkness: number;
  /** 0 round … 1 flat: how far an obstacle has pressed the puff (0 at birth). */
  readonly squash: number;
}

/**
 * An obstacle's say over one puff: given the puff as it was, the puff as free
 * flight would have it and the frame's step, returns the puff to keep. Lets
 * this module stay ignorant of hills.
 */
export type PuffConfiner = (previous: Puff, moved: Puff, step: number) => Puff;

/** `effort` is the eased effort in `[0, 1]`. Frame state only — never stored. */
export interface SmokeState {
  readonly effort: number;
  readonly nextSerial: number;
  readonly puffs: readonly Puff[];
}

/**
 * One frame: the chimney top is at `source`; the wheel was at `wheelAngle`
 * (before any wrap) and turned `turned` radians (signed); `effort` is the
 * throttle's current effort.
 */
export interface SmokeInput {
  readonly source: Vec3;
  readonly wheelAngle: number;
  readonly turned: number;
  readonly effort: number;
  readonly dt: number;
  /** Optional obstacle rule; absent means open air. */
  readonly confine?: PuffConfiner;
}

export interface SmokeConfig {
  readonly pool: number;
  readonly life: number;
  readonly lifePerEffort: number;
  readonly size: number;
  readonly sizePerEffort: number;
  readonly growth: number;
  readonly rise: number;
  readonly wind: { readonly x: number; readonly z: number };
  readonly scatter: number;
  readonly effortTimeConstant: number;
  /** Extra width at full squash (fraction of `scale`). */
  readonly squashSpread: number;
  /** Height lost at full squash (fraction of `scale`). */
  readonly squashFlatten: number;
}

export const DEFAULT_SMOKE_CONFIG: SmokeConfig = {
  pool: PUFF_POOL,
  life: 1.2,
  lifePerEffort: 0.5,
  size: 0.03,
  sizePerEffort: 0.04,
  growth: 1.6,
  rise: 0.25,
  wind: { x: 0.05, z: 0.03 },
  scatter: 0.06,
  effortTimeConstant: 0.4,
  squashSpread: 0.7,
  squashFlatten: 0.6,
};

const GOLDEN = 0.6180339887;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function frac(value: number): number {
  return value - Math.floor(value);
}

/** An engine that has not started: no puffs, no effort. */
export function createSmoke(): SmokeState {
  return { effort: 0, nextSerial: 0, puffs: [] };
}

/**
 * One frame. `dt` is capped at `MAX_STEP_SECONDS`, as the motion code caps
 * it. A non-finite or non-positive `dt`, or a non-finite `turned` or
 * `effort`, returns `state` itself. Never mutates `state`.
 */
export function stepSmoke(state: SmokeState, input: SmokeInput, config: SmokeConfig = DEFAULT_SMOKE_CONFIG): SmokeState {
  if (!Number.isFinite(input.dt) || input.dt <= 0 || !Number.isFinite(input.turned) || !Number.isFinite(input.effort)) {
    return state;
  }
  const step = Math.min(input.dt, MAX_STEP_SECONDS);
  const effort = state.effort + (clamp(input.effort, 0, 1) - state.effort) * (1 - Math.exp(-step / config.effortTimeConstant));

  const puffs: Puff[] = [];
  for (const puff of state.puffs) {
    const age = puff.age + step;
    if (age >= puff.life) continue;
    const moved: Puff = {
      ...puff,
      age,
      x: puff.x + (puff.vx + config.wind.x) * step,
      y: puff.y + config.rise * step,
      z: puff.z + (puff.vz + config.wind.z) * step,
    };
    puffs.push(input.confine ? input.confine(puff, moved, step) : moved);
  }

  let nextSerial = state.nextSerial;
  for (const fraction of beatFractions(input.wheelAngle, input.turned)) {
    const serial = nextSerial;
    nextSerial += 1;
    // Born part-way through the frame, so it has already drifted and risen for its age.
    const age = (1 - fraction) * step;
    const vx = (frac(serial * GOLDEN) - 0.5) * 2 * config.scatter;
    const vz = (frac(serial * GOLDEN + 0.5) - 0.5) * 2 * config.scatter;
    const life = config.life + config.lifePerEffort * effort;
    const size = config.size + config.sizePerEffort * effort;
    const born: Puff = { serial, age: 0, life, x: input.source.x, y: input.source.y, z: input.source.z, vx, vz, size, darkness: effort, squash: 0 };
    const drifted: Puff = {
      ...born,
      age,
      x: input.source.x + (vx + config.wind.x) * age,
      y: input.source.y + config.rise * age,
      z: input.source.z + (vz + config.wind.z) * age,
    };
    puffs.push(input.confine ? input.confine(born, drifted, step) : drifted);
  }
  while (puffs.length > config.pool) {
    let oldest = 0;
    for (let i = 1; i < puffs.length; i += 1) {
      if ((puffs[i]?.age ?? 0) > (puffs[oldest]?.age ?? 0)) oldest = i;
    }
    puffs.splice(oldest, 1);
  }
  return { effort, nextSerial, puffs };
}

/**
 * How a puff is drawn: `scale` grows from `size` as it ages, `opacity` fades
 * to 0 at the end of its life (darker smoke is more opaque), `darkness`
 * passes through. `width` and `height` are `scale` spread and flattened by `squash`.
 */
export function puffLook(
  puff: Puff,
  config: SmokeConfig = DEFAULT_SMOKE_CONFIG,
): { readonly scale: number; readonly width: number; readonly height: number; readonly opacity: number; readonly darkness: number } {
  const t = puff.life > 0 ? clamp(puff.age / puff.life, 0, 1) : 1;
  const scale = puff.size * (1 + config.growth * t);
  return {
    scale,
    width: scale * (1 + config.squashSpread * puff.squash),
    height: scale * (1 - config.squashFlatten * puff.squash),
    opacity: clamp((0.25 + 0.55 * puff.darkness) * Math.pow(1 - t, 1.5), 0, 1),
    darkness: puff.darkness,
  };
}
