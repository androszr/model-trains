/**
 * The throttle gauge's numbers: which notch is chosen, how full the speed bar
 * is and where its target marker sits. Pure and renderer-free; the DOM
 * adapter in `controls.ts` paints what this reads.
 */
import { DEFAULT_THROTTLE_CONFIG, targetSpeed, type ThrottleConfig, type ThrottleState } from './throttle';

export interface GaugeReading {
  /** The chosen notch, `0 … notchCount`. */
  readonly notch: number;
  readonly notchCount: number;
  /** |actual speed| as a share of top speed, `0 … 1`. */
  readonly speedFraction: number;
  /** |target speed| as a share of top speed, `0 … 1`; 0 while a reverse is pending. */
  readonly targetFraction: number;
  /** The train has not yet reached the speed the notch is asking for. */
  readonly lagging: boolean;
}

function fraction(speed: number, topSpeed: number): number {
  if (!Number.isFinite(speed) || !Number.isFinite(topSpeed) || topSpeed <= 0) return 0;
  return Math.min(Math.max(Math.abs(speed) / topSpeed, 0), 1);
}

export function gaugeReading(s: ThrottleState, config: ThrottleConfig = DEFAULT_THROTTLE_CONFIG): GaugeReading {
  const speedFraction = fraction(s.speed, config.topSpeed);
  const targetFraction = fraction(targetSpeed(s, config), config.topSpeed);
  return {
    notch: s.notch,
    notchCount: config.notchCount,
    speedFraction,
    targetFraction,
    lagging: speedFraction !== targetFraction,
  };
}

/** Three decimals, `-0` folded to `0.000`: the string the painter compares and writes. */
export function formatFraction(f: number): string {
  return (f || 0).toFixed(3);
}
