/**
 * Has the line closed a loop, pure: how many loops the track has, and what to say after a stroke. No three, no DOM.
 */
import { deadEnds, trackNetworks } from '../track/connectivity';
import { allPortsOf, divergingPort, headingStep, isTurnout, oppositeHeading, portsOf } from '../track/pieces';
import { trackCells, type TrackCells } from '../track/trackCells';
import type { Heading, Layout, TrackPiece } from '../track/types';

export const LOOP_MESSAGE = "It's a loop!";
export const NEARLY_MESSAGE = 'Nearly! Join the two ends.';

/** Round a 2 x 2 block clockwise from its north-west square: where each piece stands and the two sides it must join. */
const RING: readonly { dcol: number; drow: number; sides: readonly [Heading, Heading] }[] = [
  { dcol: 0, drow: 0, sides: ['E', 'S'] },
  { dcol: 1, drow: 0, sides: ['W', 'S'] },
  { dcol: 1, drow: 1, sides: ['N', 'W'] },
  { dcol: 0, drow: 1, sides: ['N', 'E'] },
];

/** Whether a train can run through `piece` from one of `sides` to the other: points join only their toe to a way. */
function runsThrough(piece: TrackPiece, [a, b]: readonly [Heading, Heading]): boolean {
  if (!isTurnout(piece.kind)) return true;
  const toe = portsOf(piece)[0];
  const other = a === toe ? b : b === toe ? a : undefined;
  return other === portsOf(piece)[1] || (other !== undefined && other === divergingPort(piece));
}

/** A ring of four squares no train can run round: the corner a two-way junction makes, which is not a loop. */
function isJunctionCorner(cells: TrackCells, col: number, row: number): boolean {
  let drivable = true;
  for (const { dcol, drow, sides } of RING) {
    const here = cells.on(col + dcol, row + drow);
    const piece = here[0];
    if (here.length !== 1 || !piece || !sides.every((side) => allPortsOf(piece).includes(side))) return false;
    if (!runsThrough(piece, sides)) drivable = false;
  }
  return !drivable;
}

/** Joined port pairs minus pieces plus networks: the loops a train could run round. */
export function loopCount(layout: Layout): number {
  const cells = trackCells(layout.pieces);
  const pieces = layout.pieces.filter((p) => cells.owns(p));
  let ends = 0;
  let corners = 0;
  for (const piece of pieces) {
    for (const port of allPortsOf(piece)) {
      const { dcol, drow } = headingStep(port);
      const back = oppositeHeading(port);
      const next = cells.facing(piece.col + dcol, piece.row + drow, back);
      if (next && allPortsOf(next).includes(back)) ends += 1;
    }
    if (isJunctionCorner(cells, piece.col, piece.row)) corners += 1;
  }
  return ends / 2 - pieces.length + trackNetworks(layout).length - corners;
}

/** What to say once a stroke has turned `before` into `after`; `null` for nothing. */
export function loopMessage(before: Layout, after: Layout): string | null {
  const loops = loopCount(after);
  if (loops > loopCount(before)) return LOOP_MESSAGE;
  return loops === 0 && deadEnds(after).length > 0 ? NEARLY_MESSAGE : null;
}
