/**
 * How a puff behaves around the tunnel: under the roof it is held below the
 * ceiling, pressed flat, kept off the walls and slid along the bore toward the
 * nearer mouth; just outside a mouth it lingers; elsewhere it rounds out
 * again. `age` and `life` pass through untouched, so lingering never extends
 * a puff's life. Pure; supplies the `confine` hook `stepSmoke` accepts.
 */
import type { Puff, PuffConfiner } from './smoke';
import { boreCeiling, boreCoordinates, insideBore, nearestMouth, type TunnelBore } from './tunnelBore';

export interface TunnelSmokeConfig {
  /** How far below the ceiling a puff's centre is held (its drawn edge may reach past it). */
  readonly roofGap: number;
  /** How far from the side walls a puff is kept. */
  readonly wallGap: number;
  /** Squash gained per second while inside. */
  readonly squashRate: number;
  /** Squash lost per second while outside. */
  readonly relaxRate: number;
  /** Slide along the bore, per second, while blocked by the roof. */
  readonly slideSpeed: number;
  /** How far past a mouth puffs still gather. */
  readonly mouthReach: number;
  /** Fraction of its usual movement a gathering puff keeps. */
  readonly linger: number;
}

export const DEFAULT_TUNNEL_SMOKE_CONFIG: TunnelSmokeConfig = {
  roofGap: 0.03,
  wallGap: 0.04,
  squashRate: 4,
  relaxRate: 2,
  slideSpeed: 0.2,
  mouthReach: 0.4,
  linger: 0.3,
};

/** Returns `moved` itself on a non-finite or non-positive `step`. */
export function confinePuff(
  previous: Puff,
  moved: Puff,
  step: number,
  bore: TunnelBore,
  config: TunnelSmokeConfig = DEFAULT_TUNNEL_SMOKE_CONFIG,
): Puff {
  if (!Number.isFinite(step) || step <= 0) return moved;
  const c = boreCoordinates(bore, moved.x, moved.z);
  const relaxed = Math.max(0, previous.squash - config.relaxRate * step);

  // Judged at the height the puff had before it rose, so a long frame cannot lift a held puff out of the bore;
  // one that was already above the arch stays open air.
  if (insideBore(bore, moved.x, Math.min(moved.y, previous.y), moved.z)) {
    const ceiling = boreCeiling(bore, c.across) - config.roofGap;
    const blocked = moved.y > ceiling;
    const limit = bore.halfWidth - config.wallGap;
    const across = Math.min(limit, Math.max(-limit, c.across));
    const sign = c.along < bore.length / 2 ? -1 : 1;
    const along = c.along + (blocked ? sign * config.slideSpeed * step : 0);
    const left = { x: bore.dir.z, z: -bore.dir.x };
    return {
      ...moved,
      x: bore.mouths[0].x + bore.dir.x * along + left.x * across,
      y: Math.min(moved.y, ceiling),
      z: bore.mouths[0].z + bore.dir.z * along + left.z * across,
      squash: Math.min(1, previous.squash + config.squashRate * step),
    };
  }

  const near = nearestMouth(bore, moved.x, moved.z);
  if (near.beyond >= 0 && near.beyond <= config.mouthReach && Math.abs(near.across) <= bore.halfWidth + config.wallGap) {
    return {
      ...moved,
      x: previous.x + (moved.x - previous.x) * config.linger,
      y: previous.y + (moved.y - previous.y) * config.linger,
      z: previous.z + (moved.z - previous.z) * config.linger,
      squash: relaxed,
    };
  }
  return { ...moved, squash: relaxed };
}

/** The `confine` hook for one bore, built once. */
export function tunnelConfiner(bore: TunnelBore, config: TunnelSmokeConfig = DEFAULT_TUNNEL_SMOKE_CONFIG): PuffConfiner {
  return (previous, moved, step) => confinePuff(previous, moved, step, bore, config);
}
