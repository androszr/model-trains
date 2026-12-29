/**
 * The main route as a line of distances: the track pieces walked forward from
 * where the train starts, a turnout taken as its straight leg (the same
 * rule the loop tracer uses), closed or open. Stations, goods
 * jobs and the timetable place themselves along it, so none of them needs the
 * track to be one closed loop. Pure and renderer-free.
 */
import { pieceLength } from './geometry';
import { headingStep, oppositeHeading, portsOf } from './pieces';
import type { RouteStart } from './route';
import { routeStart } from './route';
import { stationRun } from './stations';
import { trackCells } from './trackCells';
import type { Heading, Layout, Station, TrackPiece } from './types';

export interface MainRoute {
  /** The pieces in route order; on an open route, those behind the start come first. */
  readonly pieceIds: readonly string[];
  /** Where each piece begins; pieces behind the start of an open route are negative. */
  readonly starts: ReadonlyMap<string, number>;
  /** The lap of a closed route, or the whole walked length of an open one. */
  readonly length: number;
  /** True when the walk came back to its start piece through its start edge. */
  readonly closed: boolean;
  /** The edge a train running forward along the route enters each piece through. */
  readonly entries: ReadonlyMap<string, Heading>;
}

/** A stretch of the main route: its pieces in route order and where it begins and ends. */
export interface RouteRun {
  pieceIds: string[];
  start: number;
  end: number;
  length: number;
}

/** The other port of a main-route piece, or `null` when `entry` is not one of its ports. */
function leaveBy(piece: TrackPiece, entry: Heading): Heading | null {
  const [a, b] = portsOf(piece);
  if (entry === a) return b;
  if (entry === b) return a;
  return null;
}

/** Walks the main route forward from `start` and, when it does not close, backward out of `start.entry`. Never throws. */
export function walkMainRoute(layout: Layout, start: RouteStart): MainRoute {
  const cells = trackCells(layout.pieces);
  const byId = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);
  const first = byId.get(start.pieceId);
  const empty: MainRoute = { pieceIds: [], starts: new Map(), length: 0, closed: false, entries: new Map() };
  if (!first || leaveBy(first, start.entry) === null) return empty;

  const forward: TrackPiece[] = [];
  const entries = new Map<string, Heading>();
  const seen = new Set<string>();
  let closed = false;
  let piece: TrackPiece | undefined = first;
  let entry: Heading = start.entry;
  for (let steps = 0; piece && steps <= layout.pieces.length; steps += 1) {
    if (seen.has(piece.id)) {
      closed = piece.id === first.id && entry === start.entry;
      break;
    }
    const exit = leaveBy(piece, entry);
    if (exit === null) break;
    seen.add(piece.id);
    entries.set(piece.id, entry);
    forward.push(piece);
    const step = headingStep(exit);
    entry = oppositeHeading(exit);
    piece = cells.facing(piece.col + step.dcol, piece.row + step.drow, entry);
  }

  const starts = new Map<string, number>();
  let total = 0;
  for (const p of forward) {
    starts.set(p.id, total);
    total += pieceLength(p);
  }
  if (closed) return { pieceIds: forward.map((p) => p.id), starts, length: total, closed: true, entries };

  // An open route also runs backward out of the start piece's entry edge.
  const behind: TrackPiece[] = [];
  let cursor = 0;
  let back: TrackPiece | undefined;
  let side: Heading = start.entry;
  {
    const step = headingStep(side);
    side = oppositeHeading(side);
    back = cells.facing(first.col + step.dcol, first.row + step.drow, side);
  }
  for (let steps = 0; back && steps <= layout.pieces.length; steps += 1) {
    if (seen.has(back.id)) break;
    const into = leaveBy(back, side);
    if (into === null) break;
    seen.add(back.id);
    // Walking backward it is left through `into`, so a train running forward enters it there.
    entries.set(back.id, into);
    behind.unshift(back);
    cursor -= pieceLength(back);
    starts.set(back.id, cursor);
    const step = headingStep(into);
    side = oppositeHeading(into);
    back = cells.facing(back.col + step.dcol, back.row + step.drow, side);
  }
  return { pieceIds: [...behind, ...forward].map((p) => p.id), starts, length: total - cursor, closed: false, entries };
}

/**
 * The run's pieces placed along the main route: in route order, `start` the
 * smallest start, `length` the pieces' lengths added up and `end = start +
 * length`. `undefined` when a piece is not on the main route or the run is
 * not one consecutive stretch of it. On a closed route a run straddling the
 * walk's first piece starts at its earliest piece after the gap and runs past
 * `main.length`.
 */
export function runAlong(main: MainRoute, layout: Layout, pieceIds: readonly string[]): RouteRun | undefined {
  if (pieceIds.length === 0) return undefined;
  const order = new Map(main.pieceIds.map((id, i) => [id, i] as const));
  const byId = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);
  const indexes: number[] = [];
  for (const id of pieceIds) {
    const at = order.get(id);
    if (at === undefined || !byId.has(id)) return undefined;
    indexes.push(at);
  }
  if (new Set(indexes).size !== indexes.length) return undefined;
  const size = main.pieceIds.length;
  const wanted = new Set(indexes);

  let from: number;
  if (main.closed) {
    if (indexes.length >= size) return undefined;
    const firsts = [...wanted].filter((i) => !wanted.has((i - 1 + size) % size));
    if (firsts.length !== 1) return undefined;
    from = firsts[0] as number;
  } else {
    from = Math.min(...indexes);
  }
  const ids: string[] = [];
  let length = 0;
  for (let k = 0; k < indexes.length; k += 1) {
    const i = main.closed ? (from + k) % size : from + k;
    const id = main.pieceIds[i];
    if (id === undefined || !wanted.has(i)) return undefined;
    ids.push(id);
    length += pieceLength(byId.get(id) as TrackPiece);
  }
  const start = main.starts.get(main.pieceIds[from] as string) as number;
  return { pieceIds: ids, start, end: start + length, length };
}

/** A station's platform measured along the main route walked from `start`; `undefined` without a start or a valid run. */
export function stationAlong(layout: Layout, station: Station, start: RouteStart | null = routeStart(layout)): RouteRun | undefined {
  if (!start) return undefined;
  const run = stationRun(layout, station);
  if (!run) return undefined;
  return runAlong(walkMainRoute(layout, start), layout, run.map((p) => p.id));
}
