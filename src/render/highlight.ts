import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { CELL_SIZE } from '../track/constants';
import { type Cell, cellCenter } from '../track/geometry';
import { footprintAxis, hillBounds, hillHeightAt, orderedTunnelSpan, tunnelAxis } from '../track/hill';
import type { Layout } from '../track/types';
import { cellKey } from '../track/pieces';
import { PALETTE } from './palette';
import { RAIL_TOP } from './track';

/** Just above the rails, so a pad reads through track, and under every tree crown. */
export const HIGHLIGHT_Y = RAIL_TOP + 0.01;

/** The group's name; the app finds it by this to take it away again. */
export const HIGHLIGHTS_NAME = 'highlights';

/** The name prefix of a pad lighting a square the paint stroke under way could not lay. */
export const REFUSED_PREFIX = 'refused:';

/**
 * One flat translucent pad per cell, named by `cellKey`, lighting the squares the layout checker complains about;
 * then one more, named `refused:<key>`, for each square in `refused` (the squares a paint stroke could not lay)
 * not already lit. Both are the same problem glow.
 */
export function buildHighlights(cells: readonly Cell[], lift: (cell: Cell) => number = () => 0, refused: readonly Cell[] = []): Group {
  const group = new Group();
  group.name = HIGHLIGHTS_NAME;
  const material = new MeshBasicMaterial({ color: PALETTE.problem, transparent: true, opacity: 0.55, depthWrite: false });
  const geometry = new PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  const lit = new Set<string>();
  const addPad = (cell: Cell, name: string): void => {
    const pad = new Mesh(geometry, material);
    pad.name = name;
    pad.rotation.x = -Math.PI / 2;
    const centre = cellCenter(cell.col, cell.row);
    pad.position.set(centre.x, HIGHLIGHT_Y + lift(cell), centre.z);
    pad.castShadow = false;
    pad.receiveShadow = false;
    group.add(pad);
  };
  for (const cell of cells) {
    const key = cellKey(cell.col, cell.row);
    lit.add(key);
    addPad(cell, key);
  }
  for (const cell of refused) {
    const key = cellKey(cell.col, cell.row);
    if (lit.has(key)) continue;
    lit.add(key);
    addPad(cell, `${REFUSED_PREFIX}${key}`);
  }
  return group;
}

/** How far above the grass the hill stands over a square (its highest sampled point plus a margin); 0 off the hill. */
export function hillLift(layout: Layout): (cell: Cell) => number {
  const hill = layout.hill;
  const span = hill ? orderedTunnelSpan(layout.pieces, hill.tunnel.pieceIds) : null;
  if (!hill) return () => 0;
  const axis = span ? tunnelAxis(span) : footprintAxis(hill.footprint);
  const bounds = hillBounds(hill);
  return (cell) => {
    const x0 = cell.col * CELL_SIZE;
    const z0 = cell.row * CELL_SIZE;
    if (x0 >= bounds.maxX || x0 + CELL_SIZE <= bounds.minX || z0 >= bounds.maxZ || z0 + CELL_SIZE <= bounds.minZ) return 0;
    let top = 0;
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) top = Math.max(top, hillHeightAt(hill, axis, x0 + (i / 4) * CELL_SIZE, z0 + (j / 4) * CELL_SIZE));
    }
    return top + 0.03;
  };
}
