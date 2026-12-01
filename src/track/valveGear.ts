import { type CrankOffset, crankOffset } from './wheels';

/** All lengths in board units, relative to the driving axle; `pivotAlong`/`pivotUp` is the fixed trunnion. */
export interface ValveGearGeometry {
  readonly crankRadius: number;
  readonly eccentricRadius: number;
  readonly eccentricLead: number;
  readonly pivotAlong: number;
  readonly pivotUp: number;
  readonly linkArm: number;
  readonly rodLength: number;
}

/**
 * A bar's midpoint relative to the axle and the rotation about the across-axis
 * that lays it from its rear (local -x) end to its front (local +x) end:
 * `tilt = atan2(front.up - rear.up, front.along - rear.along)`.
 */
export interface BarPose {
  readonly along: number;
  readonly up: number;
  readonly tilt: number;
}

/** `linkAngle` is 0 when the foot hangs straight down, positive when the foot is forward. */
export interface ValveGearPose {
  readonly crankPin: CrankOffset;
  readonly eccentricPin: CrankOffset;
  readonly returnCrank: BarPose;
  readonly foot: CrankOffset;
  readonly linkAngle: number;
  readonly eccentricRod: BarPose;
}

function bar(rear: CrankOffset, front: CrankOffset): BarPose {
  return {
    along: (rear.along + front.along) / 2,
    up: (rear.up + front.up) / 2,
    tilt: Math.atan2(front.up - rear.up, front.along - rear.along),
  };
}

/** The return crank's length: crank pin to eccentric pin, constant over the turn. Non-finite geometry gives 0. */
export function returnCrankLength(g: ValveGearGeometry): number {
  if (!Number.isFinite(g.crankRadius) || !Number.isFinite(g.eccentricRadius) || !Number.isFinite(g.eccentricLead)) return 0;
  const c = crankOffset(0, g.crankRadius, 0);
  const e = crankOffset(0, g.eccentricRadius, g.eccentricLead);
  const length = Math.hypot(e.along - c.along, e.up - c.up);
  return Number.isFinite(length) ? length : 0;
}

/**
 * A simplified Walschaerts gear: a return crank rigid to the wheel carries an
 * eccentric pin on a small circle about the axle; an eccentric rod of fixed
 * length runs from that pin to the foot of an expansion link that rocks about
 * a fixed trunnion; given the wheel's forward roll from `advanceWheelAngle`,
 * where every part is. The render layer only applies these numbers.
 */
export function valveGearPose(angle: number, g: ValveGearGeometry, phase = 0): ValveGearPose {
  const crankPin = crankOffset(angle, g.crankRadius, phase);
  const eccentricPin = crankOffset(angle, g.eccentricRadius, phase + g.eccentricLead);
  const returnCrank = bar(crankPin, eccentricPin);
  const pivot: CrankOffset = { along: g.pivotAlong, up: g.pivotUp };
  // A foot that stays finite whatever the geometry: a number that is not finite counts as 0.
  const fin = (n: number): number => (Number.isFinite(n) ? n : 0);
  const rest: CrankOffset = { along: fin(g.pivotAlong), up: fin(g.pivotUp) - fin(g.linkArm) };
  const fallback: ValveGearPose = { crankPin, eccentricPin, returnCrank, foot: rest, linkAngle: 0, eccentricRod: bar(eccentricPin, rest) };
  const sane = [g.linkArm, g.rodLength, g.pivotAlong, g.pivotUp].every(Number.isFinite) && g.linkArm > 0 && g.rodLength > 0;
  if (!sane) return fallback;
  const dx = eccentricPin.along - pivot.along;
  const dy = eccentricPin.up - pivot.up;
  const d = Math.hypot(dx, dy);
  if (d === 0 || d > g.rodLength + g.linkArm || d < Math.abs(g.rodLength - g.linkArm)) return fallback;
  const h = (g.linkArm * g.linkArm - g.rodLength * g.rodLength + d * d) / (2 * d);
  const k = Math.sqrt(Math.max(g.linkArm * g.linkArm - h * h, 0));
  const ux = dx / d;
  const uy = dy / d;
  const mx = pivot.along + h * ux;
  const my = pivot.up + h * uy;
  const a: CrankOffset = { along: mx + k * uy, up: my - k * ux };
  const b: CrankOffset = { along: mx - k * uy, up: my + k * ux };
  const foot = a.up <= b.up ? a : b;
  const linkAngle = Math.atan2(foot.along - pivot.along, -(foot.up - pivot.up));
  return { crankPin, eccentricPin, returnCrank, foot, linkAngle, eccentricRod: bar(eccentricPin, foot) };
}
