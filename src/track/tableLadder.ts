/**
 * The table sizes the prizes open, smallest first, each centred inside the next. A table grows by the
 * same squares on opposite sides, so the rung a square first appeared on never changes. Pure.
 */
export const TABLE_LADDER: readonly { readonly cols: number; readonly rows: number }[] = [
  { cols: 16, rows: 10 },
  { cols: 20, rows: 12 },
  { cols: 28, rows: 16 },
  { cols: 40, rows: 24 },
];

/**
 * The smallest centred rung of `board` that holds the square: what was on the table before it grew ranks
 * under what is new grass. `0` for every square of a board that is not a ladder size.
 */
export function squareRung(board: { cols: number; rows: number }, col: number, row: number): number {
  const top = TABLE_LADDER.findIndex((size) => size.cols === board.cols && size.rows === board.rows);
  for (let rung = 0; rung < top; rung += 1) {
    const size = TABLE_LADDER[rung];
    if (!size) break;
    const west = (board.cols - size.cols) / 2;
    const north = (board.rows - size.rows) / 2;
    if (col >= west && col < board.cols - west && row >= north && row < board.rows - north) return rung;
  }
  return Math.max(0, top);
}
