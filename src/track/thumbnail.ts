/**
 * A railway as a small top-down map: the board size, one line of points per track piece leg and one point
 * per station, all from the one source of geometry. Pure; no drawing maths of its own.
 */
import { cellCenter, legsOf, pieceCenterline } from './geometry';
import { stationsOf } from './stations';
import type { Layout, Point2 } from './types';

export interface Thumbnail {
  cols: number;
  rows: number;
  /** A turnout gives two, one for each leg. */
  lines: Point2[][];
  /** The middle of each station's platform track; a station with none of its pieces on the table is left out. */
  stations: Point2[];
}

export function railwayThumbnail(layout: Layout): Thumbnail {
  const lines = layout.pieces.flatMap((piece) => legsOf(piece).map((leg) => pieceCenterline(leg)));
  const byId = new Map(layout.pieces.map((piece) => [piece.id, piece]));
  const stations = stationsOf(layout).flatMap((station) => {
    const own = station.pieceIds.flatMap((id) => byId.get(id) ?? []).map((piece) => cellCenter(piece.col, piece.row));
    if (own.length === 0) return [];
    const mean = (pick: (point: Point2) => number): number => own.reduce((sum, point) => sum + pick(point), 0) / own.length;
    return [{ x: mean((point) => point.x), z: mean((point) => point.z) }];
  });
  return { cols: layout.board.cols, rows: layout.board.rows, lines, stations };
}
