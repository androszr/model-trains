/** Which lit square says "Click here", pure: the one nearest the middle of the table. */
import type { Cell } from '../track/geometry';

/** Ties go to the upper row, then the left column; `null` with no lit square. */
export function hereSpot(cells: readonly Cell[], board: { readonly cols: number; readonly rows: number }): Cell | null {
  const away = (cell: Cell): number => (cell.col - (board.cols - 1) / 2) ** 2 + (cell.row - (board.rows - 1) / 2) ** 2;
  return [...cells].sort((a, b) => away(a) - away(b) || a.row - b.row || a.col - b.col)[0] ?? null;
}
