/**
 * The table growing as a prize, pure. The same number of squares is added on opposite sides, so every
 * item keeps its place on the centred table. Only a table of exactly a ladder size grows; a board of any
 * other size (a railway from before the ladder, or the ready-made one) is left alone. Never shrinks.
 */
import { TABLE_LADDER } from '../track/tableLadder';
import type { Layout } from '../track/types';
import { sameBoardSize } from './boardSize';
import type { EditHistory } from './history';
import { resizeLayout } from './resize';

export { TABLE_LADDER };

/** `layout` on the table of `step`, or the very same object when there is nothing to do. */
export function grownLayout(layout: Layout, step: number): Layout {
  const target = TABLE_LADDER[step];
  const at = TABLE_LADDER.findIndex((size) => sameBoardSize(size, layout.board));
  if (!target || at < 0 || at >= step) return layout;
  const east = (target.cols - layout.board.cols) / 2;
  const south = (target.rows - layout.board.rows) / 2;
  return resizeLayout(layout, { north: south, south, east, west: east }).layout;
}

/** Every snapshot grown, so Undo never shrinks the table; the same history when none changes. */
export function growHistory(history: EditHistory, step: number): EditHistory {
  let changed = false;
  const grow = (layout: Layout): Layout => {
    const grown = grownLayout(layout, step);
    if (grown !== layout) changed = true;
    return grown;
  };
  const next = { past: history.past.map(grow), present: grow(history.present), future: history.future.map(grow) };
  return changed ? next : history;
}
