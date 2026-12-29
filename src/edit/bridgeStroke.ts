/**
 * Paint, then Slope: a Paint stroke dragged straight across another line of track (or a road stroke across
 * another road) lifts the new line onto a bridge. `paintStroke` lays the second straight flat on the crossing
 * square, then the stretch of the stroke around it goes to `slopeRun` on Raise, the one rule that knows the
 * ramps and the clearance; nothing about heights is decided here. A stretch that cannot rise leaves its
 * crossing squares unbuilt (refused) and the rest of the stroke flat. Pure: the input is never mutated, and the
 * same object comes back when nothing changed. Imports `src/track/` and the edit files only — no three, no DOM.
 */
import type { Cell } from '../track/geometry';
import { endLevels } from '../track/grade';
import { cellKey, crossAtRightAngles } from '../track/pieces';
import type { Layout, RoadPiece, TrackPiece } from '../track/types';
import type { Layer } from './edit';
import { paintStroke, type StrokeResult } from './paint';
import { type SlopeAxis, slopeRun } from './slope';

type Piece = TrackPiece | RoadPiece;

/** A crossing square: where the stroke laid a second, flat straight over one flat straight already there. */
export interface DeckSquare {
  cell: Cell;
  /** The new straight, the one that will be the deck. */
  piece: TrackPiece | RoadPiece;
  /** The way the new straight runs. */
  axis: SlopeAxis;
}

/** An unbroken stretch of the stroke, through one or more deck squares, that will be lifted together. */
export interface BridgeRun {
  /** West to east (`'row'`) or north to south (`'col'`). */
  cells: Cell[];
  axis: SlopeAxis;
  /** The run's deck squares, in the order the stroke first reached them. */
  decks: Cell[];
}

/** The pieces of one layer, read defensively (a stored layout may lack `road`). */
const listOf = (layout: Layout, layer: Layer): readonly Piece[] => (layer === 'road' ? (Array.isArray(layout.road) ? layout.road : []) : layout.pieces);

const piecesAt = (layout: Layout, layer: Layer, cell: Cell): Piece[] => listOf(layout, layer).filter((p) => p.col === cell.col && p.row === cell.row);

const isFlat = (piece: Piece): boolean => {
  const [a, b] = endLevels(piece);
  return a === 0 && b === 0;
};

const axisOf = (piece: Piece): SlopeAxis => (piece.rotation % 2 === 0 ? 'row' : 'col');

/**
 * The squares where `painted` holds a new flat straight across the one flat straight `start` held there alone:
 * the squares a bridge is made on. A square that was empty (the stroke crossed itself) or already held two
 * pieces (an existing bridge) is never one. In the order the new pieces were laid.
 */
export function deckSquares(start: Layout, painted: Layout, layer: Layer): DeckSquare[] {
  const before = listOf(start, layer);
  const beforeIds = new Set(before.map((p) => p.id));
  const out: DeckSquare[] = [];
  for (const fresh of listOf(painted, layer)) {
    if (beforeIds.has(fresh.id) || fresh.kind !== 'straight' || !isFlat(fresh)) continue;
    const cell = { col: fresh.col, row: fresh.row };
    const was = piecesAt(start, layer, cell);
    const now = piecesAt(painted, layer, cell);
    const old = was[0];
    if (was.length !== 1 || now.length !== 2 || !old) continue;
    if (old.kind !== 'straight' || !isFlat(old) || !now.includes(old) || !now.includes(fresh)) continue;
    if (!crossAtRightAngles(old, fresh)) continue;
    out.push({ cell, piece: fresh, axis: axisOf(fresh) });
  }
  return out;
}

/** The stretches to lift: from each deck square, the unbroken stroke squares either side that hold a flat plain straight along the same axis. */
export function bridgeRuns(start: Layout, painted: Layout, cells: readonly Cell[], layer: Layer): BridgeRun[] {
  const order = new Map<string, number>();
  cells.forEach((c, i) => {
    if (!order.has(cellKey(c.col, c.row))) order.set(cellKey(c.col, c.row), i);
  });
  const decks = deckSquares(start, painted, layer)
    .filter((d) => order.has(cellKey(d.cell.col, d.cell.row)))
    .sort((a, b) => (order.get(cellKey(a.cell.col, a.cell.row)) as number) - (order.get(cellKey(b.cell.col, b.cell.row)) as number));
  const deckAt = new Map(decks.map((d) => [cellKey(d.cell.col, d.cell.row), d]));
  const taken = new Set<string>();
  const runs: BridgeRun[] = [];
  for (const deck of decks) {
    const key0 = cellKey(deck.cell.col, deck.cell.row);
    if (taken.has(key0)) continue;
    const { axis } = deck;
    const step = (cell: Cell, by: number): Cell => (axis === 'row' ? { col: cell.col + by, row: cell.row } : { col: cell.col, row: cell.row + by });
    const joins = (cell: Cell): boolean => {
      const key = cellKey(cell.col, cell.row);
      if (!order.has(key)) return false;
      const other = deckAt.get(key);
      if (other) return other.axis === axis;
      const here = piecesAt(painted, layer, cell);
      const only = here[0];
      return here.length === 1 && only !== undefined && only.kind === 'straight' && axisOf(only) === axis && isFlat(only);
    };
    const run: Cell[] = [deck.cell];
    for (const by of [-1, 1]) {
      let next = step(by < 0 ? (run[0] as Cell) : (run[run.length - 1] as Cell), by);
      while (joins(next)) {
        if (by < 0) run.unshift(next);
        else run.push(next);
        next = step(next, by);
      }
    }
    run.forEach((c) => taken.add(cellKey(c.col, c.row)));
    runs.push({ cells: run, axis, decks: decks.filter((d) => run.some((c) => c.col === d.cell.col && c.row === d.cell.row)).map((d) => d.cell) });
  }
  return runs;
}

const sameList = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((p, i) => p === b[i]);

/** `paintStroke`, then every stretch across a same-layer crossing lifted onto a bridge by `slopeRun`; what release commits. */
export function bridgeStroke(start: Layout, cells: readonly Cell[], layer: Layer, origin?: Layout): StrokeResult {
  const painted = paintStroke(start, cells, layer, origin);
  const runs = bridgeRuns(start, painted.layout, cells, layer);
  if (runs.length === 0) return painted;
  let working = painted.layout;
  const blocked: Cell[] = [];
  const blockedIds = new Set<string>();
  let blockedNote: string | null = null;
  const fresh = new Map(deckSquares(start, painted.layout, layer).map((d) => [cellKey(d.cell.col, d.cell.row), d.piece.id]));
  for (const run of runs) {
    const r = slopeRun(working, run.cells, run.axis, 'raise', layer);
    if (r.refused.length === 0) {
      working = r.layout;
    } else {
      for (const d of run.decks) {
        blocked.push(d);
        const id = fresh.get(cellKey(d.col, d.row));
        if (id) blockedIds.add(id);
      }
      blockedNote ??= r.note;
    }
  }
  if (blockedIds.size > 0) {
    working = layer === 'road' ? { ...working, road: listOf(working, 'road').filter((p) => !blockedIds.has(p.id)) as RoadPiece[] } : { ...working, pieces: working.pieces.filter((p) => !blockedIds.has(p.id)) };
  }
  const unchanged = sameList(working.pieces, start.pieces) && sameList(listOf(working, 'road'), listOf(start, 'road'));
  const order = new Map(cells.map((c, i) => [cellKey(c.col, c.row), i]));
  blocked.sort((a, b) => (order.get(cellKey(a.col, a.row)) ?? 0) - (order.get(cellKey(b.col, b.row)) ?? 0));
  return {
    layout: unchanged ? start : working,
    refused: [...painted.refused, ...blocked],
    // With nothing refused, Paint's note is only the one-way remark: the reason a bridge was refused comes first.
    note: (painted.refused.length > 0 ? painted.note : (blockedNote ?? painted.note)) ?? null,
    ...(painted.junction ? { junction: painted.junction } : {}),
  };
}
