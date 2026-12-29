/**
 * Road junctions, pure: when a side road is taken away, the junction that joined it turns back into plain
 * road. Imports `src/track/`, `./paint` and `./edit` only; nothing from them is used at module top level
 * (they import this file in turn). No three, no DOM, no randomness.
 */
import { headingStep, oppositeHeading, roadPortsOf } from '../track/pieces';
import { type RoadCells, roadCellIndex } from '../track/trackCells';
import type { Heading, Layout, RoadPiece } from '../track/types';
import { nextId } from './edit';
import { resolveRoad } from './paint';

/** Whether the road piece's `port` meets a road piece on the next square that faces back at it. */
function joined(cells: RoadCells, piece: RoadPiece, port: Heading): boolean {
  const { dcol, drow } = headingStep(port);
  const back = oppositeHeading(port);
  const other = cells.facing(piece.col + dcol, piece.row + drow, back);
  return !!other && roadPortsOf(other).includes(back);
}

/**
 * A tee that the edit left alone but that lost exactly one joined arm becomes plain road on the two arms
 * left: a straight when the stem went, a curve when a through arm went. Returns `after` itself when no tee
 * changed. Never mutates either layout.
 */
export function healJunctions(before: Layout, after: Layout): Layout {
  const beforeRoad: readonly RoadPiece[] = Array.isArray(before.road) ? before.road : [];
  const afterRoad: readonly RoadPiece[] = Array.isArray(after.road) ? after.road : [];
  if (afterRoad === beforeRoad) return after;
  const cellsBefore = roadCellIndex(beforeRoad);
  const cellsAfter = roadCellIndex(afterRoad);
  const untouched = new Set(beforeRoad);
  let road: RoadPiece[] = [...afterRoad];
  let changed = false;
  for (const piece of afterRoad) {
    if (piece.kind !== 'tee' || !untouched.has(piece)) continue;
    const ports = roadPortsOf(piece);
    const was = ports.filter((p) => joined(cellsBefore, piece, p));
    const now = ports.filter((p) => joined(cellsAfter, piece, p));
    const lost = was.filter((p) => !now.includes(p));
    if (lost.length !== 1 || now.length !== 2) continue;
    const pick = resolveRoad(new Set(now));
    if (!pick) continue;
    const healed: RoadPiece = { ...piece, id: nextId({ ...after, road }, `road-${pick.kind}`), kind: pick.kind, rotation: pick.rotation };
    road = road.map((r) => (r === piece ? healed : r));
    changed = true;
  }
  return changed ? { ...after, road } : after;
}
