/**
 * The tunnel's inside as geometry the smoke can be tested against: where the
 * mouths are, how long the bore is, whether a point is inside it and how high
 * the ceiling is there. Derived from `portalPlacements` and the `ARCH_*`
 * constants, so it never disagrees with the drawn lining. Pure; no rendering
 * types; every function is total over finite inputs.
 */
import { ARCH_TOP, ARCH_WALL, ARCH_WIDTH } from './constants';
import { portalPlacements } from './geometry';
import { orderedTunnelSpan, type TunnelAxis, tunnelAxis } from './hill';
import type { Layout, Point2, PortalPlacement } from './types';

export interface TunnelBore {
  readonly mouths: readonly [PortalPlacement, PortalPlacement];
  readonly axis: TunnelAxis;
  readonly length: number;
  /** Unit vector from `mouths[0]` to `mouths[1]`. */
  readonly dir: Point2;
  readonly halfWidth: number;
  readonly wallHeight: number;
  readonly top: number;
}

/** The bore of the layout's tunnel, or `null` without a hill or with an unreadable span. */
export function tunnelBore(layout: Pick<Layout, 'pieces' | 'hill'>): TunnelBore | null {
  const hill = layout.hill;
  if (!hill) return null;
  const span = orderedTunnelSpan(layout.pieces, hill.tunnel.pieceIds);
  if (!span) return null;
  const mouths = portalPlacements(span);
  const length = Math.hypot(mouths[1].x - mouths[0].x, mouths[1].z - mouths[0].z);
  if (!(length > 0)) return null;
  return {
    mouths,
    axis: tunnelAxis(span),
    length,
    dir: { x: (mouths[1].x - mouths[0].x) / length, z: (mouths[1].z - mouths[0].z) / length },
    halfWidth: ARCH_WIDTH / 2,
    wallHeight: ARCH_WALL,
    top: ARCH_TOP,
  };
}

/** `along` runs from mouth 0 to mouth 1; `across` is positive to the left of that travel (as `tunnelLiningLines`). */
export function boreCoordinates(bore: TunnelBore, x: number, z: number): { along: number; across: number } {
  const dx = x - bore.mouths[0].x;
  const dz = z - bore.mouths[0].z;
  return { along: dx * bore.dir.x + dz * bore.dir.z, across: dx * bore.dir.z - dz * bore.dir.x };
}

/** Inside the bore: between the mouths, between the walls and not above the arch. */
export function insideBore(bore: TunnelBore, x: number, y: number, z: number): boolean {
  const { along, across } = boreCoordinates(bore, x, z);
  return along >= 0 && along <= bore.length && Math.abs(across) <= bore.halfWidth && y <= bore.top;
}

/** The ceiling's height at a lateral offset: `top` over the centre, `wallHeight` at the walls. */
export function boreCeiling(bore: TunnelBore, across: number): number {
  return bore.wallHeight + Math.sqrt(Math.max(0, bore.halfWidth * bore.halfWidth - across * across));
}

/** The nearer mouth along the axis; `beyond` is the signed distance past it (positive outside the hill). */
export function nearestMouth(bore: TunnelBore, x: number, z: number): { mouth: PortalPlacement; beyond: number; across: number } {
  const { along, across } = boreCoordinates(bore, x, z);
  if (along < bore.length / 2) return { mouth: bore.mouths[0], beyond: -along, across };
  return { mouth: bore.mouths[1], beyond: along - bore.length, across };
}
