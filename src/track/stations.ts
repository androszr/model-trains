/**
 * Stations on a layout, as track logic: which pieces a station serves, in
 * order, which cells its platform stands on, and whether a distance lies beside
 * it. Where along the route a platform lies is `mainRoute.ts`'s and
 * `spansOnRoute`'s business. Renderer-free; the checker and the renderer both
 * read the same rules from here.
 */
import type { Cell } from './geometry';
import { crossAtRightAngles, headingStep, roadPortsOf } from './pieces';
import { trackCells } from './trackCells';
import type { Heading, Layout, RoadPiece, Station, TrackPiece } from './types';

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
 * Whether `distance` lies within the platform's stretch, ends included. With a
 * finite `loopLength` it is wrapped into `[0, loopLength)` as `advanceDistance`
 * does, and a span running past the loop's end (`end > loopLength`) is
 * tolerated: it covers both its halves. The default, `Infinity`, is no wrap:
 * the distance and the span are on one line. Anything not finite (but the
 * default length), or a loop of no length, is `false`.
 */
export function spanContains(
  span: { start: number; end: number },
  distance: number,
  loopLength: number = Number.POSITIVE_INFINITY,
): boolean {
  if (![span.start, span.end, distance].every(Number.isFinite) || Number.isNaN(loopLength) || loopLength <= 0) return false;
  if (loopLength === Number.POSITIVE_INFINITY) return distance >= span.start && distance <= span.end;
  const d = ((distance % loopLength) + loopLength) % loopLength;
  if (span.end > loopLength) return d >= span.start || d <= span.end - loopLength;
  return d >= span.start && d <= span.end;
}

/**
 * True when the whole train lies beside the platform: both of its ends are
 * within the span. Direction of travel does not matter, so `front` and `rear`
 * may be swapped.
 */
export function trainAtPlatform(
  span: { start: number; end: number },
  front: number,
  rear: number,
  loopLength: number = Number.POSITIVE_INFINITY,
): boolean {
  return spanContains(span, front, loopLength) && spanContains(span, rear, loopLength);
}

/**
 * The ids (in `places` order, each once) of the stations whose platform spans
 * hold any of `points`: a goods train counts as at the platform with any
 * vehicle's centre there, whichever way it faces or is pushed.
 */
export function stationsBeside(
  places: readonly { id: string; spans: readonly { start: number; end: number }[] }[],
  points: readonly number[],
): string[] {
  return places.filter((place) => place.spans.some((span) => points.some((point) => spanContains(span, point)))).map((place) => place.id);
}

/**
 * The two headings that lie across a straight piece, the sides a platform may stand on: `[S, N]`
 * for a west–east straight and `[E, W]` for a north–south one (the order is the side rule's tie-break).
 */
export function acrossSides(piece: Pick<TrackPiece | RoadPiece, 'kind' | 'rotation'>): [Heading, Heading] {
  return piece.rotation % 2 === 0 ? ['S', 'N'] : ['E', 'W'];
}

/** True when a square holds two plain straights at right angles: a bridge square, where no station may stand. */
const isBridgeSquare = (here: readonly TrackPiece[]): boolean => {
  const [a, b] = here;
  return here.length === 2 && a !== undefined && b !== undefined && crossAtRightAngles(a, b);
};

/**
 * The maximal straight run through `piece`, in order along its axis: consecutive straights of the
 * same axis on its row or column, stopping at any piece a station already names. `[]` unless `piece`
 * is a straight that no station names. Reads the first piece on each square, stops before a square holding two (a bridge), returns `[]` for a piece on one, and never throws on a
 * layout the checker would refuse.
 */
export function straightRunThrough(layout: Layout, piece: TrackPiece): TrackPiece[] {
  if (piece.kind !== 'straight') return [];
  const named = new Set<string>();
  for (const station of stationsOf(layout)) {
    if (Array.isArray(station.pieceIds)) for (const id of station.pieceIds) named.add(id);
  }
  if (named.has(piece.id)) return [];
  const cells = trackCells(layout.pieces);
  if (isBridgeSquare(cells.on(piece.col, piece.row))) return [];
  const westEast = piece.rotation % 2 === 0;
  const run: TrackPiece[] = [piece];
  const walk = (dir: 1 | -1): void => {
    let col = piece.col;
    let row = piece.row;
    for (;;) {
      if (westEast) col += dir;
      else row += dir;
      const here = cells.on(col, row);
      const next = here[0];
      if (isBridgeSquare(here) || !next || next.kind !== 'straight' || next.rotation % 2 !== piece.rotation % 2 || named.has(next.id)) return;
      if (dir === 1) run.push(next);
      else run.unshift(next);
    }
  };
  walk(1);
  walk(-1);
  return run;
}

/**
 * The station a square belongs to: the first, in `stationsOf` order, whose platform holds `cell` or
 * one of whose track pieces stands on it. A station with a broken run is matched by the squares of the
 * pieces it names alone.
 */
export function stationAt(layout: Layout, cell: Cell): Station | undefined {
  const byId = new Map<string, TrackPiece>();
  for (const p of layout.pieces) if (!byId.has(p.id)) byId.set(p.id, p);
  return stationsOf(layout).find((station) => {
    if (stationCells(layout, station).some((c) => c.col === cell.col && c.row === cell.row)) return true;
    const ids = Array.isArray(station.pieceIds) ? station.pieceIds : [];
    return ids.some((id) => {
      const p = byId.get(id);
      return p !== undefined && p.col === cell.col && p.row === cell.row;
    });
  });
}
