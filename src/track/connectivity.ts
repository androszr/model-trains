import { cellKey, headingStep, isPieceKind, isRotation, oppositeHeading, portsOf } from './pieces';
import type { Heading, Layout, TrackPiece } from './types';

function readablePieces(layout: Layout): TrackPiece[] {
  const pieces: unknown = (layout as { pieces?: unknown } | null)?.pieces;
  if (!Array.isArray(pieces)) return [];
  return (pieces as TrackPiece[]).filter(
    (p) =>
      typeof p === 'object' &&
      p !== null &&
      isPieceKind(p.kind) &&
      isRotation(p.rotation) &&
      Number.isInteger(p.col) &&
      Number.isInteger(p.row),
  );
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

/** True only when the layout is exactly one closed loop holding every piece. */
export function isSingleClosedLoop(layout: Layout): boolean {
  const loops = traceLoops(layout);
  const total = Array.isArray((layout as { pieces?: unknown } | null)?.pieces) ? layout.pieces.length : 0;
  return loops.length === 1 && total > 0 && loops[0]?.length === total;
}
