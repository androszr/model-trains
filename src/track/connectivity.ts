import { allPortsOf, carParkSides, divergingPort, headingStep, isCarParkKind, isPieceKind, isRoadKind, isRotation, isTurnout, oppositeHeading, portsOf, roadPortsOf } from './pieces';
import { roadCellIndex, trackCells } from './trackCells';
import type { Heading, Layout, RoadPiece, TrackPiece } from './types';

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
  const cells = trackCells(pieces);

  const inLoop = new Set<TrackPiece>();
  const loops: string[][] = [];

  for (const start of pieces) {
    if (inLoop.has(start) || !cells.owns(start)) continue;
    const [entry, firstExit] = portsOf(start);
    const path: TrackPiece[] = [start];
    const onPath = new Set<TrackPiece>(path);
    let current = start;
    let exit: Heading = firstExit;
    let closed = false;

    for (let steps = 0; steps <= pieces.length; steps += 1) {
      const step = headingStep(exit);
      const arriving = oppositeHeading(exit);
      const next = cells.facing(current.col + step.dcol, current.row + step.drow, arriving);
      if (!next) break;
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
  const cells = trackCells(pieces);
  const start = pieces.find((piece) => piece.id === turnoutId && cells.owns(piece));
  const first = start ? divergingPort(start) : undefined;
  if (!start || first === undefined) return { pieceIds: [], end: 'loose' };

  const walked: TrackPiece[] = [];
  const seen = new Set<TrackPiece>();
  let current = start;
  let exit: Heading = first;
  for (let steps = 0; steps <= pieces.length; steps += 1) {
    const step = headingStep(exit);
    const arriving = oppositeHeading(exit);
    const next = cells.facing(current.col + step.dcol, current.row + step.drow, arriving);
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

/**
 * The layout's track split into joined-up groups, as piece ids. Two
 * neighbouring pieces are joined when each lists the shared edge among its
 * `allPortsOf` (a turnout's branch counts; direction and setting do not).
 * Only the first piece on a square is read, except that a bridge's two pieces are both read, each joined through the port that meets it. Groups list ids in discovery order,
 * seeded in `layout.pieces` order, and come largest first; a tie goes to the
 * group whose first piece is earlier in `layout.pieces`. Never throws; `[]`
 * when nothing is readable.
 */
export function trackNetworks(layout: Layout): string[][] {
  const pieces = readablePieces(layout);
  const cells = trackCells(pieces);
  const seen = new Set<TrackPiece>();
  const groups: { ids: string[]; first: number }[] = [];
  pieces.forEach((seed, index) => {
    if (seen.has(seed) || !cells.owns(seed)) return;
    const ids: string[] = [];
    const queue: TrackPiece[] = [seed];
    seen.add(seed);
    for (let head = 0; head < queue.length; head += 1) {
      const piece = queue[head] as TrackPiece;
      ids.push(piece.id);
      for (const port of allPortsOf(piece)) {
        const step = headingStep(port);
        const next = cells.facing(piece.col + step.dcol, piece.row + step.drow, oppositeHeading(port));
        if (!next || seen.has(next) || !allPortsOf(next).includes(oppositeHeading(port))) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    groups.push({ ids, first: index });
  });
  return groups.sort((a, b) => b.ids.length - a.ids.length || a.first - b.first).map((g) => g.ids);
}

/** A port that leads nowhere: an empty square or off the board. */
export interface DeadEnd {
  readonly pieceId: string;
  readonly port: Heading;
}

/**
 * Every port of a readable, first-on-its-square piece whose neighbouring
 * square holds no piece or lies off the board, in `layout.pieces` order then
 * `allPortsOf` order. A port meeting a piece that does not connect back is a
 * fault, not a dead end, and is not listed.
 */
export function deadEnds(layout: Layout): DeadEnd[] {
  const pieces = readablePieces(layout);
  const cells = trackCells(pieces);
  const board = (layout as { board?: { cols?: unknown; rows?: unknown } } | null)?.board;
  const cols = typeof board?.cols === 'number' ? board.cols : Infinity;
  const rows = typeof board?.rows === 'number' ? board.rows : Infinity;
  const ends: DeadEnd[] = [];
  for (const piece of pieces) {
    if (!cells.owns(piece)) continue;
    for (const port of allPortsOf(piece)) {
      const step = headingStep(port);
      const col = piece.col + step.dcol;
      const row = piece.row + step.drow;
      const off = col < 0 || row < 0 || col >= cols || row >= rows;
      if (off || !cells.has(col, row)) ends.push({ pieceId: piece.id, port });
    }
  }
  return ends;
}

/** The entries of `list` that are road pieces of a known shape on a whole square; `[]` when it is not an array. */
function readableRoad(list: unknown): RoadPiece[] {
  if (!Array.isArray(list)) return [];
  return (list as RoadPiece[]).filter(
    (p) =>
      typeof p === 'object' &&
      p !== null &&
      isRoadKind(p.kind) &&
      isRotation(p.rotation) &&
      Number.isInteger(p.col) &&
      Number.isInteger(p.row),
  );
}

interface RoadGraph {
  roads: RoadPiece[];
  /** The road piece joined to `piece` through its `port`, if any. */
  joined: (piece: RoadPiece, port: Heading) => RoadPiece | undefined;
  /** The car-park tarmac joined to `piece` across a side edge (same rotation); `[]` for any other kind. */
  tarmacNeighbours: (piece: RoadPiece) => RoadPiece[];
  /** The first piece with an open port, and the port a walk leaves it by; undefined when there is no road. */
  start: { piece: RoadPiece; exit: Heading } | undefined;
}

/** The port a walk leaves a road piece by when it arrived through `arriving`. */
function leaveBy(piece: RoadPiece, arriving: Heading): Heading {
  const ports = roadPortsOf(piece);
  const [a, b] = ports;
  // An annex has no port and is never reached through one; the walk never asks, but turn back rather than throw.
  if (a === undefined) return arriving;
  // A car park has one port: the walk turns back through it.
  if (b === undefined) return a as Heading;
  if (piece.kind === 'tee') {
    // Through port in: the other through port out. Stem in: the first through port out.
    if (arriving === ports[2]) return a as Heading;
    return arriving === a ? (b as Heading) : (a as Heading);
  }
  return arriving === a ? (b as Heading) : (a as Heading);
}

/**
 * Two pieces of car-park tarmac are one car park when they share a rotation and
 * `b` is one step from `a` along a side of `a` (across the entrance axis, never
 * in front of the entrance or behind the bays).
 */
function tarmacJoined(a: RoadPiece, b: RoadPiece): boolean {
  if (!isCarParkKind(a.kind) || !isCarParkKind(b.kind) || a.rotation !== b.rotation) return false;
  return carParkSides(a).some((side) => {
    const step = headingStep(side);
    return a.col + step.dcol === b.col && a.row + step.drow === b.row;
  });
}

function roadGraph(layout: Layout): RoadGraph {
  const pieces = readableRoad((layout as { road?: unknown } | null)?.road);
  const cells = roadCellIndex(pieces);
  const roads = pieces.filter((piece) => cells.owns(piece));

  const joined = (piece: RoadPiece, port: Heading): RoadPiece | undefined => {
    const step = headingStep(port);
    const back = oppositeHeading(port);
    const next = cells.facing(piece.col + step.dcol, piece.row + step.drow, back);
    return next && roadPortsOf(next).includes(back) ? next : undefined;
  };

  const tarmacNeighbours = (piece: RoadPiece): RoadPiece[] => {
    if (!isCarParkKind(piece.kind)) return [];
    const found: RoadPiece[] = [];
    for (const side of carParkSides(piece)) {
      const step = headingStep(side);
      const next = cells.on(piece.col + step.dcol, piece.row + step.drow).find((candidate) => tarmacJoined(piece, candidate));
      if (next) found.push(next);
    }
    return found;
  };

  let start: RoadGraph['start'];
  for (const piece of roads) {
    const open = roadPortsOf(piece).find((port) => !joined(piece, port));
    if (open !== undefined) {
      start = { piece, exit: leaveBy(piece, open) };
      break;
    }
  }
  // A closed ring of road has no open end: drive it from its first piece with two ports (a car park has one).
  const first = roads.find((piece) => roadPortsOf(piece).length >= 2);
  if (!start && first) start = { piece: first, exit: roadPortsOf(first)[1] as Heading };
  return { roads, joined, tarmacNeighbours, start };
}

/**
 * The road's piece ids in driving order. The walk starts at the first piece in
 * `layout.road` with an open port — one whose neighbouring square holds no
 * road piece joining back, or lies off the board — leaves through its other
 * port and follows the road port to port until it reaches an open end or a
 * piece it has already visited. Entering a tee by a through port it leaves by
 * the other through port; entering by the stem it leaves by the first through
 * port (`roadPortsOf` order). A car park has one port, so a walk ends there; a car-park annex has none and is never on the drive. `[]` when there is no road. Assumes nothing
 * about validity and always terminates.
 */
export function roadRoute(layout: Layout): string[] {
  const { roads, joined, start } = roadGraph(layout);
  if (!start) return [];
  const route: RoadPiece[] = [start.piece];
  const seen = new Set<RoadPiece>(route);
  let current = start.piece;
  let exit = start.exit;
  for (let steps = 0; steps < roads.length; steps += 1) {
    const next = joined(current, exit);
    if (!next || seen.has(next)) break;
    route.push(next);
    seen.add(next);
    exit = leaveBy(next, oppositeHeading(exit));
    current = next;
  }
  return route.map((piece) => piece.id);
}

/**
 * The ids of every road piece reachable from the start of `roadRoute` by
 * port-to-port joins in any direction, branches included, in the order found,
 * and every car-park annex reached through tarmac joins to a car park.
 * `[]` when there is no road. Iterative and bounded by the piece count.
 */
export function roadConnected(layout: Layout): string[] {
  const { joined, tarmacNeighbours, start } = roadGraph(layout);
  if (!start) return [];
  const found: RoadPiece[] = [start.piece];
  const seen = new Set<RoadPiece>(found);
  for (let index = 0; index < found.length; index += 1) {
    const piece = found[index] as RoadPiece;
    for (const port of roadPortsOf(piece)) {
      const next = joined(piece, port);
      if (next && !seen.has(next)) {
        seen.add(next);
        found.push(next);
      }
    }
    for (const next of tarmacNeighbours(piece)) {
      if (!seen.has(next)) {
        seen.add(next);
        found.push(next);
      }
    }
  }
  return found.map((piece) => piece.id);
}

/**
 * The squares of the car park with `id`: that car park (or annex) and every
 * annex reachable from it by tarmac joins, in the order found. `[]` when `id`
 * is not a readable car-park piece. This and `carParkBayCentres` are the
 * parking logic's list of bays: `carParkSquares(layout, id).flatMap(carParkBayCentres)`.
 */
export function carParkSquares(layout: Layout, id: string): RoadPiece[] {
  const { roads, tarmacNeighbours } = roadGraph(layout);
  const first = roads.find((piece) => piece.id === id && isCarParkKind(piece.kind));
  if (!first) return [];
  const found: RoadPiece[] = [first];
  for (let index = 0; index < found.length; index += 1) {
    for (const next of tarmacNeighbours(found[index] as RoadPiece)) {
      if (!found.includes(next)) found.push(next);
    }
  }
  return found;
}
