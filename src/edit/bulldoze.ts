/**
 * Area bulldoze, pure: the squares a dragged box covers, what is inside it, and what would be left if it all
 * went. One private `plan` works out the ids to drop; the preview and the clear both read it, so the squares
 * lit while dragging can never disagree with what goes on release. Imports `src/track/`, `./resize` and `./junction` only
 * — no three, no DOM. The hill and everything under it are never touched.
 */
import { pruneFurniture } from '../track/furniture';
import { carParkSquares } from '../track/connectivity';
import { type Cell, cellAt } from '../track/geometry';
import { cellKey } from '../track/pieces';
import { stationCells, stationsOf } from '../track/stations';
import type { CellRect, Layout, Point2, RoadPiece } from '../track/types';
import { healJunctions } from './junction';
import { describeRemoval, type Removed } from './resize';

/** The note when a box (or a tap) clears nothing. */
export const NOTHING_TO_CLEAR_NOTE = 'Nothing to clear there.';

/** What a box would clear: the box itself, the squares that lose something (lit strongly), and the counts. */
export interface AreaPreview {
  rect: CellRect;
  marked: Cell[];
  removed: Removed;
}

const clampTo = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The inclusive rectangle between two squares, in either corner order, clamped to the board. */
export function areaRect(a: Cell, b: Cell, board: Layout['board']): CellRect {
  const col0 = clampTo(Math.min(a.col, b.col), 0, board.cols - 1);
  const row0 = clampTo(Math.min(a.row, b.row), 0, board.rows - 1);
  const col1 = clampTo(Math.max(a.col, b.col), 0, board.cols - 1);
  const row1 = clampTo(Math.max(a.row, b.row), 0, board.rows - 1);
  return { col: col0, row: row0, cols: col1 - col0 + 1, rows: row1 - row0 + 1 };
}

/** The square under a board point, pinned to the nearest edge square when the point is off the table; `null` only for a non-finite point. */
export function clampedCellAt(point: Point2, board: Layout['board']): Cell | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return null;
  const inside = cellAt(point, board);
  if (inside) return inside;
  const col = clampTo(Math.floor(point.x), 0, board.cols - 1);
  const row = clampTo(Math.floor(point.z), 0, board.rows - 1);
  return { col, row };
}

interface Plan {
  rect: CellRect;
  trackIds: Set<string>;
  sceneryIds: Set<string>;
  roadIds: Set<string>;
  stationIds: Set<string>;
  marked: Cell[];
  removed: Removed;
}

function plan(layout: Layout, rect: CellRect): Plan {
  const footprint = layout.hill?.footprint;
  const inRect = (cell: Cell): boolean => cell.col >= rect.col && cell.col < rect.col + rect.cols && cell.row >= rect.row && cell.row < rect.row + rect.rows;
  const underHill = (cell: Cell): boolean =>
    footprint !== undefined && cell.col >= footprint.col && cell.col < footprint.col + footprint.cols && cell.row >= footprint.row && cell.row < footprint.row + footprint.rows;
  const inArea = (cell: Cell): boolean => inRect(cell) && !underHill(cell);
  const tunnel = new Set(layout.hill?.tunnel.pieceIds ?? []);

  const marks = new Map<string, Cell>();
  const mark = (cell: Cell): void => {
    marks.set(cellKey(cell.col, cell.row), { col: cell.col, row: cell.row });
  };
  const removed: Removed = { track: 0, trees: 0, buildings: 0, road: 0, stations: 0, hill: 0 };

  const trackIds = new Set<string>();
  for (const piece of layout.pieces) {
    if (!inArea(piece) || tunnel.has(piece.id)) continue;
    trackIds.add(piece.id);
    removed.track += 1;
    mark(piece);
  }

  const sceneryIds = new Set<string>();
  for (const item of layout.scenery) {
    if (!inArea(item)) continue;
    sceneryIds.add(item.id);
    if (item.kind === 'tree') removed.trees += 1;
    else removed.buildings += 1;
    mark(item);
  }

  const roadList: RoadPiece[] = Array.isArray(layout.road) ? layout.road : [];
  const roadIds = new Set<string>();
  const roadGone = new Set<RoadPiece>();
  for (const piece of roadList) {
    if (!inArea(piece)) continue;
    roadIds.add(piece.id);
    roadGone.add(piece);
    removed.road += 1;
    mark(piece);
  }
  if (roadGone.size > 0) {
    // An annex whose car park went goes too, the rule Resize table uses.
    const after: Layout = { ...layout, road: roadList.filter((piece) => !roadGone.has(piece)) };
    const hasCarPark = (squares: RoadPiece[]): boolean => squares.some((square) => square.kind === 'car-park');
    for (const piece of roadList) {
      if (piece.kind !== 'car-park-annex' || roadGone.has(piece)) continue;
      if (hasCarPark(carParkSquares(layout, piece.id)) && !hasCarPark(carParkSquares(after, piece.id))) {
        roadIds.add(piece.id);
        removed.road += 1;
        mark(piece);
      }
    }
  }

  const byId = new Map<string, { col: number; row: number }>();
  for (const piece of layout.pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);
  const stationIds = new Set<string>();
  for (const station of stationsOf(layout)) {
    const platform = stationCells(layout, station);
    const ids = Array.isArray(station.pieceIds) ? station.pieceIds : [];
    const touched = platform.some(inArea) || ids.some((id) => {
      const piece = byId.get(id);
      return piece !== undefined && inArea(piece);
    });
    if (!touched) continue;
    stationIds.add(station.id);
    removed.stations += 1;
    for (const cell of platform) mark(cell);
  }

  const marked = [...marks.values()].sort((a, b) => a.row - b.row || a.col - b.col);
  return { rect, trackIds, sceneryIds, roadIds, stationIds, marked, removed };
}

/** What a box would clear, without clearing it: the lit squares and the counts. Never changes the layout. */
export function previewArea(layout: Layout, rect: CellRect): AreaPreview {
  const { marked, removed } = plan(layout, rect);
  return { rect, marked, removed };
}

/**
 * The layout with everything in the box cleared, both layers, scenery and any station the box touches. Nothing
 * to clear gives the input object itself and `NOTHING_TO_CLEAR_NOTE`; otherwise a list that lost nothing is the
 * very same array (so a clear that spares every station is not a whole swap in the app).
 */
export function bulldozeArea(layout: Layout, rect: CellRect): { layout: Layout; removed: Removed; note: string | null } {
  const found = plan(layout, rect);
  const total = found.trackIds.size + found.sceneryIds.size + found.roadIds.size + found.stationIds.size;
  if (total === 0) return { layout, removed: found.removed, note: NOTHING_TO_CLEAR_NOTE };
  const next: Layout = { ...layout };
  if (found.trackIds.size > 0) next.pieces = layout.pieces.filter((piece) => !found.trackIds.has(piece.id));
  if (found.sceneryIds.size > 0) next.scenery = layout.scenery.filter((item) => !found.sceneryIds.has(item.id));
  if (found.roadIds.size > 0 && Array.isArray(layout.road)) next.road = layout.road.filter((piece) => !found.roadIds.has(piece.id));
  if (found.stationIds.size > 0 && Array.isArray(layout.structures)) next.structures = layout.structures.filter((s) => !found.stationIds.has(s.id));
  const cleared = found.roadIds.size > 0 ? healJunctions(layout, next) : next;
  return { layout: pruneFurniture(cleared), removed: found.removed, note: null };
}

/** The sentence for the note line while a box is held. */
export const describeArea = (preview: AreaPreview): string => (preview.marked.length === 0 ? NOTHING_TO_CLEAR_NOTE : describeRemoval(preview.removed));
