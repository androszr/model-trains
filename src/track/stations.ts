/**
 * Stations on a layout, as track logic: which pieces a station serves, in
 * order, which cells its platform stands on and where along the loop its
 * platform begins and ends. Renderer-free; the checker and the renderer both
 * read the same rules from here.
 */
import { traceLoops } from './connectivity';
import { pieceLength } from './geometry';
import { headingStep, roadPortsOf } from './pieces';
import type { Layout, Station, TrackPiece } from './types';

/** The layout's stations; a layout without `structures` has none. */
export function stationsOf(layout: Layout): Station[] {
  return Array.isArray(layout.structures) ? layout.structures.filter((s) => s.kind === 'station') : [];
}

/**
 * Straight pieces ordered along their shared axis (by col for W–E, by row for
 * N–S), or `undefined` unless they are one unbroken straight line: all
 * straights, one axis, one row or column, consecutive with no gap or repeat.
 */
export function orderRun(pieces: readonly TrackPiece[]): TrackPiece[] | undefined {
  const first = pieces[0];
  if (!first || pieces.some((p) => p.kind !== 'straight')) return undefined;
  const westEast = first.rotation % 2 === 0;
  if (pieces.some((p) => p.rotation % 2 !== first.rotation % 2)) return undefined;
  if (pieces.some((p) => (westEast ? p.row !== first.row : p.col !== first.col))) return undefined;
  const along = (p: TrackPiece): number => (westEast ? p.col : p.row);
  const ordered = [...pieces].sort((a, b) => along(a) - along(b));
  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1];
    const here = ordered[i];
    if (!prev || !here || along(here) !== along(prev) + 1) return undefined;
  }
  return ordered;
}

/** The station's pieces in order along their axis, or `undefined` when any is missing or they are not one straight line. */
export function stationRun(layout: Layout, station: Station): TrackPiece[] | undefined {
  if (!Array.isArray(station.pieceIds)) return undefined;
  const byId = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);
  const pieces: TrackPiece[] = [];
  for (const id of station.pieceIds) {
    const piece = byId.get(id);
    if (!piece) return undefined;
    pieces.push(piece);
  }
  return orderRun(pieces);
}

/** One platform cell per piece of the run, on the station's side, in run order; `[]` for a broken run. */
export function stationCells(layout: Layout, station: Station): { col: number; row: number }[] {
  const run = stationRun(layout, station);
  if (!run) return [];
  const step = headingStep(station.side);
  return run.map((p) => ({ col: p.col + step.dcol, row: p.row + step.drow }));
}

/**
 * The forecourt: the row of squares beyond the platform, away from the track,
 * one per platform cell and in the same order. `[]` for a broken run.
 */
export function forecourtCells(layout: Layout, station: Station): { col: number; row: number }[] {
  const step = headingStep(station.side);
  return stationCells(layout, station).map((c) => ({ col: c.col + step.dcol, row: c.row + step.drow }));
}

/**
 * True when the forecourt exists, lies on the board and holds no piece,
 * scenery, road, hill square or another station's platform square. A street
 * (`forecourtHasStreet`) is a road people may walk beside, so it does not
 * block; any other road on the forecourt does, sidewalks or not.
 */
export function forecourtClear(layout: Layout, station: Station): boolean {
  const cells = forecourtCells(layout, station);
  if (cells.length === 0) return false;
  const taken = new Set<string>();
  const street = forecourtHasStreet(layout, station);
  const roads = (layout.road ?? []).filter((piece) => !(street && piece.sidewalks === true));
  for (const item of [...layout.pieces, ...layout.scenery, ...roads]) taken.add(`${item.col},${item.row}`);
  const fp = layout.hill?.footprint;
  if (fp) {
    for (let col = fp.col; col < fp.col + fp.cols; col += 1) {
      for (let row = fp.row; row < fp.row + fp.rows; row += 1) taken.add(`${col},${row}`);
    }
  }
  for (const other of stationsOf(layout)) {
    if (other === station || other.id === station.id) continue;
    for (const c of stationCells(layout, other)) taken.add(`${c.col},${c.row}`);
  }
  return cells.every(
    (c) => c.col >= 0 && c.row >= 0 && c.col < layout.board.cols && c.row < layout.board.rows && !taken.has(`${c.col},${c.row}`),
  );
}

/**
 * True when a street runs the whole length of the station's front: every
 * forecourt square holds exactly one road piece, a straight with sidewalks
 * running along the platform. Walkers then belong on its station-side
 * pavement. Anything less — a gap, a curve, a tee, a road across the
 * forecourt — is not a street, so the walkers are never put on a pavement
 * that is not there (fail closed).
 */
export function forecourtHasStreet(layout: Layout, station: Station): boolean {
  const cells = forecourtCells(layout, station);
  if (cells.length === 0) return false;
  const road = Array.isArray(layout.road) ? layout.road : [];
  return cells.every((c) => {
    const here = road.filter((piece) => piece.col === c.col && piece.row === c.row);
    const piece = here.length === 1 ? here[0] : undefined;
    return (
      piece !== undefined &&
      piece.sidewalks === true &&
      piece.kind === 'straight' &&
      !roadPortsOf(piece).includes(station.side)
    );
  });
}

/**
 * Where the platform lies along the loop: its pieces in travel order, the
 * distance along `traceLoops(layout)[0]` at which the first begins, where the
 * last ends, and `end − start`. `undefined` when the layout is not one loop or
 * the run is not a consecutive stretch of it.
 */
export function stationSpan(
  layout: Layout,
  station: Station,
): { pieceIds: string[]; start: number; end: number; length: number } | undefined {
  const run = stationRun(layout, station);
  const loops = traceLoops(layout);
  const loop = loops[0];
  if (!run || loops.length !== 1 || !loop) return undefined;
  const wanted = new Set(run.map((p) => p.id));
  const byId = new Map<string, TrackPiece>();
  for (const piece of layout.pieces) if (!byId.has(piece.id)) byId.set(piece.id, piece);
  const size = loop.length;
  if (run.length >= size) return undefined;

  // The slice starts where a station piece follows a piece that is not one.
  const first = loop.findIndex((id, i) => wanted.has(id) && !wanted.has(loop[(i - 1 + size) % size] ?? ''));
  if (first < 0) return undefined;
  const pieceIds: string[] = [];
  for (let k = 0; k < run.length; k += 1) {
    const id = loop[(first + k) % size];
    if (id === undefined || !wanted.has(id)) return undefined;
    pieceIds.push(id);
  }

  let start = 0;
  for (let i = 0; i < first; i += 1) {
    const piece = byId.get(loop[i] ?? '');
    if (!piece) return undefined;
    start += pieceLength(piece);
  }
  const length = run.reduce((sum, p) => sum + pieceLength(p), 0);
  return { pieceIds, start, end: start + length, length };
}

/**
 * Whether `distance` (wrapped into `[0, loopLength)` as `advanceDistance`
 * does) lies within the platform's stretch. A span running past the loop's end
 * (`end > loopLength`) is tolerated: it covers both its halves. Anything not
 * finite, or a loop of no length, is `false`.
 */
export function spanContains(span: { start: number; end: number }, distance: number, loopLength: number): boolean {
  if (![span.start, span.end, distance, loopLength].every(Number.isFinite) || loopLength <= 0) return false;
  const d = ((distance % loopLength) + loopLength) % loopLength;
  if (span.end > loopLength) return d >= span.start || d <= span.end - loopLength;
  return d >= span.start && d <= span.end;
}

/**
 * True when the whole train lies beside the platform: both of its ends are
 * within the span. Direction of travel does not matter, so `front` and `rear`
 * may be swapped.
 */
export function trainAtPlatform(span: { start: number; end: number }, front: number, rear: number, loopLength: number): boolean {
  return spanContains(span, front, loopLength) && spanContains(span, rear, loopLength);
}
