/** A soft glow on every loose end of line while building, so the player sees where to carry on. */
import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { deadEnds } from '../track/connectivity';
import { CELL_SIZE } from '../track/constants';
import { type Cell, portPoint } from '../track/geometry';
import { cellKey } from '../track/pieces';
import type { Layout } from '../track/types';
import { HIGHLIGHT_Y } from './highlight';
import { PALETTE } from './palette';

export const LOOSE_ENDS_NAME = 'loose-ends';
const RADIUS = CELL_SIZE * 0.3;
const PERIOD_SECONDS = 1.2;
const DIMMEST = 0.35;
const BRIGHTEST = 0.9;

/** How bright the glow is at `seconds`: a slow pulse. */
export function glowOpacity(seconds: number): number {
  return DIMMEST + (BRIGHTEST - DIMMEST) * (0.5 + 0.5 * Math.sin((2 * Math.PI * seconds) / PERIOD_SECONDS));
}

/** One flat disc at each loose end, above the rails, named by its square and port; they share one material. */
export function buildLooseEnds(layout: Layout, lift: (cell: Cell) => number = () => 0): Group {
  const group = new Group();
  group.name = LOOSE_ENDS_NAME;
  const ends = deadEnds(layout);
  if (ends.length === 0) return group;
  const material = new MeshBasicMaterial({ color: PALETTE.looseEnd, transparent: true, opacity: BRIGHTEST, depthWrite: false, toneMapped: false });
  const geometry = new CircleGeometry(RADIUS, 24);
  const byId = new Map(layout.pieces.map((p) => [p.id, p]));
  for (const end of ends) {
    const piece = byId.get(end.pieceId);
    if (!piece) continue;
    const disc = new Mesh(geometry, material);
    disc.name = `${cellKey(piece.col, piece.row)}:${end.port}`;
    disc.rotation.x = -Math.PI / 2;
    const at = portPoint(piece.col, piece.row, end.port);
    disc.position.set(at.x, HIGHLIGHT_Y + 0.002 + lift(piece), at.z);
    disc.castShadow = false;
    disc.receiveShadow = false;
    group.add(disc);
  }
  return group;
}

/** Sets the pulse on a group built by `buildLooseEnds`. */
export function setGlow(group: Group, opacity: number): void {
  const disc = group.children[0];
  if (disc instanceof Mesh) (disc.material as MeshBasicMaterial).opacity = opacity;
}
