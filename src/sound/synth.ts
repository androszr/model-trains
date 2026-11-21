/**
 * Sound recipes as plain numbers: no audio types, no randomness beyond a
 * seeded generator, so every visit sounds the same.
 */

export const MASTER_GAIN = 0.6;
export const CHUFF_PEAK = 0.5;
export const WHISTLE_PEAK = 0.35;
export const SQUEAL_PEAK = 0.15;
export const CLANK_PEAK = 0.3;
export const SOFT_CLANK_PEAK = 0.12;

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export interface ChuffRecipe {
  readonly seconds: number;
  readonly filterHz: number;
  readonly peak: number;
}

export function chuffRecipe(strength: number): ChuffRecipe {
  const s = clamp01(strength);
  return { seconds: 0.16 - 0.09 * s, filterHz: 400 + 1400 * s, peak: CHUFF_PEAK * (0.45 + 0.55 * s) };
}

export interface SquealRecipe {
  readonly hz: number;
  readonly gain: number;
}

export function squealRecipe(level: number): SquealRecipe {
  const l = clamp01(level);
  return { hz: 2400 + 300 * l, gain: SQUEAL_PEAK * l };
}

export interface Partial {
  readonly hz: number;
  readonly gain: number;
}

/** Two detuned partials around 880 Hz and 1109 Hz. */
export const WHISTLE_PARTIALS: readonly Partial[] = [
  { hz: 878, gain: 0.5 },
  { hz: 883, gain: 0.5 },
  { hz: 1106, gain: 0.5 },
  { hz: 1112, gain: 0.5 },
];

export interface WhistleRecipe {
  readonly seconds: number;
  readonly attack: number;
  readonly release: number;
  readonly partials: readonly Partial[];
}

export function whistleRecipe(): WhistleRecipe {
  return { seconds: 0.7, attack: 0.04, release: 0.25, partials: WHISTLE_PARTIALS };
}

const CLANK_HZ: readonly number[] = [1870, 2730, 4190];

export interface ClankRecipe {
  readonly seconds: number;
  readonly partials: readonly number[];
  readonly peak: number;
}

export function clankRecipe(soft: boolean): ClankRecipe {
  return { seconds: 0.12, partials: CLANK_HZ, peak: soft ? SOFT_CLANK_PEAK : CLANK_PEAK };
}

/** A seeded linear congruential generator filling `[-1, 1)`. */
export function noiseSamples(count: number, seed = 1): Float32Array {
  const out = new Float32Array(Math.max(0, Math.floor(count)));
  let x = seed >>> 0;
  for (let i = 0; i < out.length; i += 1) {
    x = (1664525 * x + 1013904223) >>> 0;
    out[i] = x / 2 ** 31 - 1;
  }
  return out;
}
