import { crankOffset } from './wheels';

/** Where a main rod and its crosshead sit, relative to the crank's axle, in the model's frame. */
export interface MainRodPose {
  /** The crosshead centre's distance along the nose from the axle (it slides at axle height, so its `up` is 0). */
  readonly crosshead: number;
  /** The rod's midpoint along the nose from the axle. */
  readonly along: number;
  /** The rod's midpoint above the axle. */
  readonly up: number;
  /** Rotation about the across-axis laying the rod from its pin end (rear) to its crosshead end (front). */
  readonly tilt: number;
}

/**
 * The standard slider-crank: a rod of fixed length from a pin on the wheel to a
 * crosshead that slides along the axle line ahead of the wheel; given the
 * wheel's forward roll from `advanceWheelAngle`, where the crosshead is, where
 * the rod's middle is and how far it tilts. Tilt is positive when the pin is
 * below the slide line (the front end is the higher). A rod that cannot reach
 * lies flat on the axle, harmless.
 */
export function mainRodPose(angle: number, crankRadius: number, rodLength: number, phase = 0): MainRodPose {
  if (!Number.isFinite(rodLength) || !(rodLength > Math.abs(crankRadius))) {
    return { crosshead: 0, along: 0, up: 0, tilt: 0 };
  }
  const pin = crankOffset(angle, crankRadius, phase);
  const reach = Math.sqrt(rodLength * rodLength - pin.up * pin.up);
  const crosshead = pin.along + reach;
  return { crosshead, along: (pin.along + crosshead) / 2, up: pin.up / 2, tilt: Math.atan2(-pin.up, reach) };
}
