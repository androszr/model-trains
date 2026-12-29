import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { CELL_SIZE, LEVEL_HEIGHT } from '../track/constants';
import { type Cell, cellCenter } from '../track/geometry';
import { endLevels } from '../track/grade';
import { footprintAxis, hillBounds, hillHeightAt, orderedTunnelSpan, tunnelAxis } from '../track/hill';
import type { CellRect, Layout } from '../track/types';
import { cellKey } from '../track/pieces';
import { PALETTE } from './palette';
import { PLATFORM_TOP } from './station';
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
  const material = new MeshBasicMaterial({ color: PALETTE.problem, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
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

/** Above the platform slab, so the picked station's pads show on it (the problem pads sit under it). */
export const SELECTION_Y = PLATFORM_TOP + 0.01;

/** The group's name; the app finds it by this to take it away again. */
export const SELECTION_NAME = 'station-selection';

/** One flat amber pad per platform square of the picked station, named by `cellKey`, standing on the platform slab. */
export function buildSelection(cells: readonly Cell[], lift: (cell: Cell) => number = () => 0): Group {
  const group = new Group();
  group.name = SELECTION_NAME;
  const material = new MeshBasicMaterial({ color: PALETTE.turnoutPad, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
  const geometry = new PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  for (const cell of cells) {
    const pad = new Mesh(geometry, material);
    pad.name = cellKey(cell.col, cell.row);
    pad.rotation.x = -Math.PI / 2;
    const centre = cellCenter(cell.col, cell.row);
    pad.position.set(centre.x, SELECTION_Y + lift(cell), centre.z);
    pad.castShadow = false;
    pad.receiveShadow = false;
    group.add(pad);
  }
  return group;
}

/**
 * How far above the grass a pad over a square must lift: the hill's highest sampled point plus a margin, or the top of the
 * highest raised track end on the square plus a margin, whichever is larger; 0 over neither.
 */
export function hillLift(layout: Layout): (cell: Cell) => number {
  const hill = layout.hill;
  const trackTops = new Map<string, number>();
  for (const piece of layout.pieces) {
    const top = Math.max(...endLevels(piece)) * LEVEL_HEIGHT;
    if (top > 0) trackTops.set(cellKey(piece.col, piece.row), Math.max(trackTops.get(cellKey(piece.col, piece.row)) ?? 0, top));
  }
  const stored: unknown = (layout as { road?: unknown }).road;
  for (const piece of Array.isArray(stored) ? (stored as NonNullable<Layout['road']>) : []) {
    const top = Math.max(...endLevels(piece)) * LEVEL_HEIGHT;
    if (top > 0) trackTops.set(cellKey(piece.col, piece.row), Math.max(trackTops.get(cellKey(piece.col, piece.row)) ?? 0, top));
  }
  const trackLift = (cell: Cell): number => {
    const top = trackTops.get(cellKey(cell.col, cell.row)) ?? 0;
    return top > 0 ? top + 0.01 : 0;
  };
  if (!hill) return trackLift;
  const span = orderedTunnelSpan(layout.pieces, hill.tunnel.pieceIds);
  const axis = span ? tunnelAxis(span) : footprintAxis(hill.footprint);
  const bounds = hillBounds(hill);
  return (cell) => {
    const x0 = cell.col * CELL_SIZE;
    const z0 = cell.row * CELL_SIZE;
    if (x0 >= bounds.maxX || x0 + CELL_SIZE <= bounds.minX || z0 >= bounds.maxZ || z0 + CELL_SIZE <= bounds.minZ) return trackLift(cell);
    let top = 0;
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) top = Math.max(top, hillHeightAt(hill, axis, x0 + (i / 4) * CELL_SIZE, z0 + (j / 4) * CELL_SIZE));
    }
    return Math.max(top + 0.03, trackLift(cell));
  };
}

/** Above the platform slab (and the picked-station pads), so a removed station's pads show on it. */
export const BULLDOZE_Y = PLATFORM_TOP + 0.02;

/** The group's name; the app finds it by this to take it away again. */
export const BULLDOZE_NAME = 'bulldoze-preview';

/** The name of the one faint plane spanning the box. */
export const BULLDOZE_AREA_NAME = 'bulldoze-area';

/** The name prefix of a strong pad on a square that loses something. */
export const BULLDOZE_PAD_PREFIX = 'bulldoze:';

/**
 * The box a Bulldoze drag holds: one faint plane across `rect` and one strong pad per marked square, named
 * `bulldoze:<cellKey>`, in `PALETTE.bulldoze`. Holds no rule: the marked squares come from `previewArea`.
 */
export function buildBulldozePreview(rect: CellRect, marked: readonly Cell[], lift: (cell: Cell) => number = () => 0): Group {
  const group = new Group();
  group.name = BULLDOZE_NAME;
  const faint = new MeshBasicMaterial({ color: PALETTE.bulldoze, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false });
  const strong = new MeshBasicMaterial({ color: PALETTE.bulldoze, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
  const area = new Mesh(new PlaneGeometry(rect.cols * CELL_SIZE, rect.rows * CELL_SIZE), faint);
  area.name = BULLDOZE_AREA_NAME;
  area.rotation.x = -Math.PI / 2;
  area.position.set((rect.col + rect.cols / 2) * CELL_SIZE, BULLDOZE_Y - 0.005, (rect.row + rect.rows / 2) * CELL_SIZE);
  area.castShadow = false;
  area.receiveShadow = false;
  group.add(area);
  const geometry = new PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  for (const cell of marked) {
    const pad = new Mesh(geometry, strong);
    pad.name = `${BULLDOZE_PAD_PREFIX}${cellKey(cell.col, cell.row)}`;
    pad.rotation.x = -Math.PI / 2;
    const centre = cellCenter(cell.col, cell.row);
    pad.position.set(centre.x, BULLDOZE_Y + lift(cell), centre.z);
    pad.castShadow = false;
    pad.receiveShadow = false;
    group.add(pad);
  }
  return group;
}

/** The group's name; the app finds it by this to take it away again. */
export const SPOTS_NAME = 'station-spots';

/** One flat pad per square where a click would build a station, named by `cellKey`. */
export function buildStationSpots(cells: readonly Cell[], lift: (cell: Cell) => number = () => 0): Group {
  const group = new Group();
  group.name = SPOTS_NAME;
  const material = new MeshBasicMaterial({ color: PALETTE.stationSpot, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
  const geometry = new PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  for (const cell of cells) {
    const pad = new Mesh(geometry, material);
    pad.name = cellKey(cell.col, cell.row);
    pad.rotation.x = -Math.PI / 2;
    const centre = cellCenter(cell.col, cell.row);
    pad.position.set(centre.x, HIGHLIGHT_Y + lift(cell), centre.z);
    pad.castShadow = false;
    pad.receiveShadow = false;
    group.add(pad);
  }
  return group;
}
