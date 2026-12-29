/**
 * Rub out, pure: the Erase stroke of the building row. Every square the stroke passes over loses everything
 * on it (track, road, scenery and a station it touches), one 1 x 1 bulldoze per square, worked out from the
 * layout the stroke began on. The hill and what stands under it stay. No three, no DOM; the input is never mutated.
 */
import type { Cell } from '../track/geometry';
import { stationsOf } from '../track/stations';
import type { Layout } from '../track/types';
import { bulldozeArea, NOTHING_TO_CLEAR_NOTE } from './bulldoze';

export interface RubbedOut {
  /** `start` itself when nothing was on any of the squares. */
  layout: Layout;
  note: string | null;
  /** How many stations went. */
  stations: number;
  /** True when road went and no track piece did. */
  roadOnly: boolean;
}

export function rubOut(start: Layout, cells: readonly Cell[]): RubbedOut {
  let layout = start;
  for (const cell of cells) layout = bulldozeArea(layout, { col: cell.col, row: cell.row, cols: 1, rows: 1 }).layout;
  if (layout === start) return { layout, note: NOTHING_TO_CLEAR_NOTE, stations: 0, roadOnly: false };
  const roadGone = (layout.road ?? []).length < (start.road ?? []).length;
  return {
    layout,
    note: null,
    stations: stationsOf(start).length - stationsOf(layout).length,
    roadOnly: roadGone && layout.pieces.length === start.pieces.length,
  };
}
