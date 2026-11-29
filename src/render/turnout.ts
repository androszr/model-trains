import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { CELL_SIZE } from '../track/constants';
import { pointAlongRoute } from '../track/geometry';
import { isTurnout } from '../track/pieces';
import type { TurnoutRoute } from '../track/turnouts';
import type { Layout, TrackPiece } from '../track/types';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';

/** The prefix of each turnout's group name: `turnout:<piece id>`. */
export const TURNOUT_NAME_PREFIX = 'turnout:';
/** The pad's thickness: it lies on the grass under the ballast, so the rails stay in view. */
export const PAD_HEIGHT = 0.012;
const BLADE_LENGTH = 0.32;
const BLADE_WIDTH = 0.06;
const BLADE_HEIGHT = 0.02;
/** How far from the toe the blade's middle sits, along the chosen route. */
const BLADE_REACH = 0.22;

/** The group name for the turnout `id`. */
export function turnoutName(id: string): string {
  return `${TURNOUT_NAME_PREFIX}${id}`;
}

/** One turnout's group among `root`'s direct children, or `null`. */
export function findTurnout(root: Object3D, id: string): Group | null {
  const found = root.children.find((child) => child.name === turnoutName(id));
  return found instanceof Group ? found : null;
}

/**
 * Where the blade sits and which way it points for `route`: its middle a
 * little way from the toe towards the leg's far end, yawed along the chord to
 * it, so the two routes read differently even though both leave the toe in
 * the same direction. Every number comes from `pointAlongRoute`.
 */
export function bladePlacement(piece: TrackPiece, route: TurnoutRoute): { x: number; z: number; yaw: number } {
  const toe = pointAlongRoute(piece, route, false, 0).point;
  const far = pointAlongRoute(piece, route, false, 1).point;
  const length = Math.hypot(far.x - toe.x, far.z - toe.z) || 1;
  const dx = (far.x - toe.x) / length;
  const dz = (far.z - toe.z) / length;
  return { x: toe.x + dx * BLADE_REACH, z: toe.z + dz * BLADE_REACH, yaw: Math.atan2(-dz, dx) };
}

/** Points the blade of `group` along `route`. */
export function setTurnoutIndicator(group: Object3D, piece: TrackPiece, route: TurnoutRoute): void {
  const blade = group.getObjectByName('blade');
  if (!blade) return;
  const place = bladePlacement(piece, route);
  blade.position.set(place.x, RAIL_TOP + BLADE_HEIGHT / 2 + 0.005, place.z);
  blade.rotation.y = place.yaw;
}

/**
 * One group per turnout, `turnout:<id>`, holding `pad` (a flat square over the
 * whole cell: the thing to click or tap) and `blade` (a short bar at the toe
 * showing the setting). All turnouts start set straight ahead.
 */
export function buildTurnouts(layout: Layout): Group {
  const turnouts = new Group();
  turnouts.name = 'turnouts';
  for (const piece of layout.pieces) {
    if (!isTurnout(piece.kind)) continue;
    const group = new Group();
    group.name = turnoutName(piece.id);

    const pad = new Mesh(new BoxGeometry(CELL_SIZE, PAD_HEIGHT, CELL_SIZE), new MeshStandardMaterial({ color: PALETTE.turnoutPad, roughness: 1 }));
    pad.name = 'pad';
    pad.position.set((piece.col + 0.5) * CELL_SIZE, PAD_HEIGHT / 2 + 0.001, (piece.row + 0.5) * CELL_SIZE);
    pad.receiveShadow = true;

    const blade = new Mesh(new BoxGeometry(BLADE_LENGTH, BLADE_HEIGHT, BLADE_WIDTH), new MeshStandardMaterial({ color: PALETTE.turnoutBlade, roughness: 0.6 }));
    blade.name = 'blade';
    blade.castShadow = true;
    group.add(pad, blade);
    setTurnoutIndicator(group, piece, 'through');
    turnouts.add(group);
  }
  return turnouts;
}
