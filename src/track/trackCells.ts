import { allPortsOf, cellKey, crossAtRightAngles, roadPortsOf } from './pieces';
import type { Heading, RoadPiece, TrackPiece } from './types';

/** The track pieces indexed by square, so a square holding two lines (a bridge) is read port by port. */
export interface TrackCells {
  /** Every piece on a square, in layout order; `[]` when none. */
  on(col: number, row: number): readonly TrackPiece[];
  /** True when the square holds any piece. */
  has(col: number, row: number): boolean;
  /** The piece on the square that lists `port` among its ports, else the first piece there, else `undefined`. */
  facing(col: number, row: number, port: Heading): TrackPiece | undefined;
  /** True for the first piece on its square, and for the second of exactly two there that cross at right angles. */
  owns(piece: TrackPiece): boolean;
}

/** Indexes `pieces` by square, keeping layout order. */
export function trackCells(pieces: readonly TrackPiece[]): TrackCells {
  const byCell = new Map<string, TrackPiece[]>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    const list = byCell.get(key);
    if (list) list.push(piece);
    else byCell.set(key, [piece]);
  }
  const on = (col: number, row: number): readonly TrackPiece[] => byCell.get(cellKey(col, row)) ?? [];
  return {
    on,
    has: (col, row) => byCell.has(cellKey(col, row)),
    facing(col, row, port) {
      const list = on(col, row);
      return list.find((piece) => allPortsOf(piece).includes(port)) ?? list[0];
    },
    owns(piece) {
      const list = on(piece.col, piece.row);
      if (list[0] === piece) return true;
      const second = list[1];
      return list.length === 2 && second === piece && crossAtRightAngles(list[0] as TrackPiece, piece);
    },
  };
}

/** The road pieces indexed by square: the same lookup as `TrackCells`, read through `roadPortsOf`. */
export type RoadCells = {
  on(col: number, row: number): readonly RoadPiece[];
  has(col: number, row: number): boolean;
  facing(col: number, row: number, port: Heading): RoadPiece | undefined;
  owns(piece: RoadPiece): boolean;
};

/** Indexes `pieces` by square, keeping layout order, so a square holding two roads (a road bridge) is read port by port. */
export function roadCellIndex(pieces: readonly RoadPiece[]): RoadCells {
  const byCell = new Map<string, RoadPiece[]>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    const list = byCell.get(key);
    if (list) list.push(piece);
    else byCell.set(key, [piece]);
  }
  const on = (col: number, row: number): readonly RoadPiece[] => byCell.get(cellKey(col, row)) ?? [];
  return {
    on,
    has: (col, row) => byCell.has(cellKey(col, row)),
    facing(col, row, port) {
      const list = on(col, row);
      return list.find((piece) => roadPortsOf(piece).includes(port)) ?? list[0];
    },
    owns(piece) {
      const list = on(piece.col, piece.row);
      if (list[0] === piece) return true;
      const second = list[1];
      return list.length === 2 && second === piece && crossAtRightAngles(list[0] as RoadPiece, piece);
    },
  };
}
