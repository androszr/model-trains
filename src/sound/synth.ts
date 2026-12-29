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
/** A car's engine hum at full level (assumption); all six cars at once stay under one chuff. */
export const HUM_PEAK = 0.08;
/** A car's horn (assumption); under the whistle. */
export const HORN_PEAK = 0.2;
/** How fast a car's hum glides to its new level (assumption). */
export const HUM_GLIDE_SECONDS = 0.1;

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
  readonly attack: number;
  readonly release: number;
  readonly partials: readonly Partial[];
}

/** The fade on let-go: short enough to feel like a stop, long enough to have no click. */
export const WHISTLE_RELEASE_SECONDS = 0.08;

/** The hold decides how long the whistle sounds, so the recipe has no length. */
export function whistleRecipe(): WhistleRecipe {
  return { attack: 0.04, release: WHISTLE_RELEASE_SECONDS, partials: WHISTLE_PARTIALS };
}

export interface HumRecipe {
  readonly hz: number;
  readonly filterHz: number;
  readonly gain: number;
}

/** A car's engine hum: `level` is 0..1 from its speed, `pitch` 0..1 fixed per car. */
export function humRecipe(level: number, pitch: number): HumRecipe {
  const l = clamp01(level);
  const p = clamp01(pitch);
  return { hz: (58 + 18 * p) * (1 + 0.6 * l), filterHz: 240 + 400 * l, gain: HUM_PEAK * l };
}

/** A two-note car horn. */
export const HORN_PARTIALS: readonly Partial[] = [
  { hz: 400, gain: 0.6 },
  { hz: 505, gain: 0.6 },
];

export interface HornRecipe extends WhistleRecipe {
  readonly seconds: number;
  readonly filterHz: number;
}

export function hornRecipe(): HornRecipe {
  return { seconds: 0.22, attack: 0.015, release: 0.06, partials: HORN_PARTIALS, filterHz: 1800 };
}

/** The loop-closed chime: two short rising notes, under the whistle. */
export const CHIME_PEAK = 0.2;

export interface ChimeNote {
  hz: number;
  /** Seconds after the chime starts. */
  at: number;
  seconds: number;
}

export interface ChimeRecipe {
  notes: readonly ChimeNote[];
  peak: number;
  attack: number;
}

export function chimeRecipe(): ChimeRecipe {
  return {
    notes: [
      { hz: 659.25, at: 0, seconds: 0.18 },
      { hz: 987.77, at: 0.14, seconds: 0.36 },
    ],
    peak: CHIME_PEAK,
    attack: 0.02,
  };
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

/** The tunnel echo's numbers (assumptions, tuned by ear). */
export interface EchoRecipe {
  /** Delay line time in seconds: a short slap. */
  readonly delaySeconds: number;
  /** Gain round the loop; under 1 so the repeats die away. */
  readonly feedback: number;
  /** Low-pass corner inside the loop, so each repeat is more muffled. */
  readonly filterHz: number;
  /** Send level at full tunnel depth; sits under the dry signal. */
  readonly wet: number;
}

export function echoRecipe(): EchoRecipe {
  return { delaySeconds: 0.12, feedback: 0.35, filterHz: 1600, wet: 0.45 };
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
