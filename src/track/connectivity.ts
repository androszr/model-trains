import { allPortsOf, cellKey, divergingPort, headingStep, isPieceKind, isRotation, isTurnout, oppositeHeading, portsOf } from './pieces';
import type { Heading, Layout, TrackPiece } from './types';

/** The entries of `list` that are pieces of a known shape on a whole square; `[]` when it is not an array. */
function readable(list: unknown): TrackPiece[] {
  if (!Array.isArray(list)) return [];
  return (list as TrackPiece[]).filter(
    (p) =>
      typeof p === 'object' &&
      p !== null &&
      isPieceKind(p.kind) &&
      isRotation(p.rotation) &&
      Number.isInteger(p.col) &&
      Number.isInteger(p.row),
  );
}

function readablePieces(layout: Layout): TrackPiece[] {
  return readable((layout as { pieces?: unknown } | null)?.pieces);
}

/**
 * Every closed loop in the layout, each as the piece ids in travel order. A
 * walk starts at the piece that comes first in `layout.pieces`, leaves
 * through its second port and follows the track port to port; pieces on an
 * open run belong to no loop. Assumes nothing about validity and always
 * terminates: a walk is bounded by the number of pieces and never recurses.
 */
export function traceLoops(layout: Layout): string[][] {
  const pieces = readablePieces(layout);
  const byCell = new Map<string, TrackPiece>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    if (!byCell.has(key)) byCell.set(key, piece);
  }

  const inLoop = new Set<TrackPiece>();
  const loops: string[][] = [];

  for (const start of pieces) {
    if (inLoop.has(start) || byCell.get(cellKey(start.col, start.row)) !== start) continue;
    const [entry, firstExit] = portsOf(start);
    const path: TrackPiece[] = [start];
    const onPath = new Set<TrackPiece>(path);
    let current = start;
    let exit: Heading = firstExit;
    let closed = false;

    for (let steps = 0; steps <= pieces.length; steps += 1) {
      const step = headingStep(exit);
      const next = byCell.get(cellKey(current.col + step.dcol, current.row + step.drow));
      if (!next) break;
      const arriving = oppositeHeading(exit);
      const [a, b] = portsOf(next);
      if (a !== arriving && b !== arriving) break;
      if (next === start) {
        closed = arriving === entry;
        break;
      }
      if (onPath.has(next)) break;
      path.push(next);
      onPath.add(next);
      current = next;
      exit = a === arriving ? b : a;
    }

    if (closed) {
      for (const piece of path) inLoop.add(piece);
      loops.push(path.map((piece) => piece.id));
    }
  }

  return loops;
}

/** How a walk along a turnout's branch ended. */
export type SidingEnd = 'rejoins' | 'main-port' | 'self' | 'loose' | 'repeat';

export interface SidingTrace {
  /** The two-port pieces walked, in order from the turnout's branch port. */
  pieceIds: string[];
  end: SidingEnd;
  /** The turnout the walk arrived at, for `'rejoins'` and `'main-port'`. */
  endId?: string;
}

/**
 * Walks from the branch port of the turnout called `turnoutId` through
 * two-port pieces. `'rejoins'` means it entered another turnout through that
 * turnout's branch port; `'main-port'` through its toe or through port;
 * `'self'` back into the start; `'loose'` into an empty square, off the board
 * or into a piece that does not connect back; `'repeat'` into a piece already
 * walked. A turnout that is not placed, or has no branch, is `'loose'` with no
 * pieces. Assumes nothing about validity, never recurses and is bounded by the
 * piece count.
 */
export function traceSiding(layout: Layout, turnoutId: string): SidingTrace {
  const pieces = readablePieces(layout);
  const byCell = new Map<string, TrackPiece>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    if (!byCell.has(key)) byCell.set(key, piece);
  }
  const start = pieces.find((piece) => piece.id === turnoutId && byCell.get(cellKey(piece.col, piece.row)) === piece);
  const first = start ? divergingPort(start) : undefined;
  if (!start || first === undefined) return { pieceIds: [], end: 'loose' };

  const walked: TrackPiece[] = [];
  const seen = new Set<TrackPiece>();
  let current = start;
  let exit: Heading = first;
  for (let steps = 0; steps <= pieces.length; steps += 1) {
    const step = headingStep(exit);
    const next = byCell.get(cellKey(current.col + step.dcol, current.row + step.drow));
    const arriving = oppositeHeading(exit);
    const ids = walked.map((piece) => piece.id);
    if (!next || !allPortsOf(next).includes(arriving)) return { pieceIds: ids, end: 'loose' };
    if (next === start) return { pieceIds: ids, end: 'self' };
    if (isTurnout(next.kind)) {
      return { pieceIds: ids, end: divergingPort(next) === arriving ? 'rejoins' : 'main-port', endId: next.id };
    }
    if (seen.has(next)) return { pieceIds: ids, end: 'repeat' };
    seen.add(next);
    walked.push(next);
    const [a, b] = portsOf(next);
    exit = a === arriving ? b : a;
    current = next;
  }
  return { pieceIds: walked.map((piece) => piece.id), end: 'repeat' };
}

/** True only when the layout is exactly one closed loop holding every piece. */
export function isSingleClosedLoop(layout: Layout): boolean {
  const loops = traceLoops(layout);
  const total = Array.isArray((layout as { pieces?: unknown } | null)?.pieces) ? layout.pieces.length : 0;
  return loops.length === 1 && total > 0 && loops[0]?.length === total;
}

/**
 * The road's piece ids in driving order. The walk starts at the first piece in
 * `layout.road` with an open port — one whose neighbouring square holds no
 * road piece joining back, or lies off the board — leaves through its other
 * port and follows the road port to port until it reaches an open end or a
 * piece it has already visited. `[]` when there is no road. Assumes nothing
 * about validity and always terminates.
 */
export function roadRoute(layout: Layout): string[] {
  const pieces = readable((layout as { road?: unknown } | null)?.road);
  const byCell = new Map<string, TrackPiece>();
  for (const piece of pieces) {
    const key = cellKey(piece.col, piece.row);
    if (!byCell.has(key)) byCell.set(key, piece);
  }
  const roads = pieces.filter((piece) => byCell.get(cellKey(piece.col, piece.row)) === piece);

  /** The road piece joined to `piece` through its `port`, if any. */
  const joined = (piece: TrackPiece, port: Heading): TrackPiece | undefined => {
    const step = headingStep(port);
    const next = byCell.get(cellKey(piece.col + step.dcol, piece.row + step.drow));
    return next && portsOf(next).includes(oppositeHeading(port)) ? next : undefined;
  };

  let start: TrackPiece | undefined;
  let exit: Heading | undefined;
  for (const piece of roads) {
    const [a, b] = portsOf(piece);
    if (!joined(piece, a)) {
      start = piece;
      exit = b;
      break;
    }
    if (!joined(piece, b)) {
      start = piece;
      exit = a;
      break;
    }
  }
  // A closed ring of road has no open end: drive it from its first piece.
  if (!start) {
    start = roads[0];
    exit = start ? portsOf(start)[1] : undefined;
  }
  if (!start || !exit) return [];

  const route: TrackPiece[] = [start];
  const seen = new Set<TrackPiece>(route);
  let current = start;
  for (let steps = 0; steps < roads.length; steps += 1) {
    const next = joined(current, exit);
    if (!next || seen.has(next)) break;
    route.push(next);
    seen.add(next);
    const arriving = oppositeHeading(exit);
    const [a, b] = portsOf(next);
    exit = a === arriving ? b : a;
    current = next;
  }
  return route.map((piece) => piece.id);
}
