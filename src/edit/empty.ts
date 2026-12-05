/**
 * The bare board: the same table, nothing on it. A plain `Layout` of the stored shape with the
 * optional `structures`, `road` and `hill` keys absent (which every reader takes as none). The
 * input is never mutated and no id is made, so the editor's `nextId` starts again from 1.
 */
import type { Layout } from '../track/types';
import { sameBoardSize, type BoardSize } from './boardSize';

export function emptyLayout(layout: Layout, board: BoardSize = layout.board): Layout {
  return {
    version: layout.version,
    name: layout.name,
    board: { cols: board.cols, rows: board.rows },
    pieces: [],
    scenery: [],
  };
}

/** True when nothing at all stands on the table, so clearing it again would change nothing. */
export function isBare(layout: Layout): boolean {
  return layout.pieces.length === 0 && layout.scenery.length === 0 && (layout.road ?? []).length === 0 && (layout.structures ?? []).length === 0 && !layout.hill;
}

/**
 * True when going from `before` to `after` swaps the whole layout (the table cleared, or that
 * undone), so every drawn part must be built again: the structures change, the table goes bare or
 * stops being bare, the hill comes or goes, or the table changes size, or the pieces or scenery were shifted to other squares under the same ids. A hill moved, stretched or raised is an ordinary edit.
 */
export function isWholeSwap(before: Layout, after: Layout): boolean {
  return (
    after.structures !== before.structures ||
    isBare(after) !== isBare(before) ||
    !after.hill !== !before.hill ||
    !sameBoardSize(before.board, after.board) ||
    moved(before.pieces, after.pieces) ||
    moved(before.road ?? [], after.road ?? []) ||
    moved(before.scenery, after.scenery)
  );
}

/**
 * True when a piece present in both lists under the same id stands on another square: the whole
 * layout was shifted (a resize on the north or west), which no ordinary edit does — the tools lay,
 * turn and lift pieces in place. The turnouts and level crossings the app holds are then stale.
 */
function moved(before: readonly { id: string; col: number; row: number }[], after: readonly { id: string; col: number; row: number }[]): boolean {
  if (before === after) return false;
  const was = new Map(before.map((piece) => [piece.id, piece]));
  return after.some((piece) => {
    const old = was.get(piece.id);
    return old !== undefined && old !== piece && (old.col !== piece.col || old.row !== piece.row);
  });
}
