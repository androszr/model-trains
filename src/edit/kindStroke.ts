/**
 * Kind drawing, pure: a Paint stroke's squares tidied before the pieces are worked out. A small one-square wobble
 * that comes straight back is straightened, a short bit drawn past the start is trimmed, and an end that stops up
 * to two squares short of its own start or of a loose end of line is joined up. Works over squares only: the
 * pieces are still `paintStroke`'s. The input is never mutated. No three, no DOM, no randomness.
 */
import type { Cell } from '../track/geometry';
import { deadEnds } from '../track/connectivity';
import { isRaised } from '../track/grade';
import { allPortsOf, cellKey, headingStep, isTurnout, oppositeHeading, roadPortsOf } from '../track/pieces';
import { stationCells, stationsOf } from '../track/stations';
import type { Heading, Layout, TrackPiece } from '../track/types';
import { stepHeading } from './paint';

/** The longest stretch a wobble may run beside its line and still be straightened. */
export const MAX_JOG_LENGTH = 3;
/** How far (Manhattan) an end may be from what it is joined to: a gap of up to two squares. */
export const MAX_GAP_DISTANCE = 3;
/** How many different squares a stroke needs before it may close on its own start. */
export const MIN_CLOSE_SQUARES = 8;
/** Under this many different squares a stroke is left as drawn. */
export const MIN_KIND_SQUARES = 4;
/** An overshoot past the start: how far in the start may be met, how long a lap at least, how long a tail at most. */
const OVERSHOOT_LEAD = 2;
const OVERSHOOT_LAP = 4;
const OVERSHOOT_TAIL = 3;

const key = (cell: Cell): string => cellKey(cell.col, cell.row);
const same = (a: Cell, b: Cell): boolean => a.col === b.col && a.row === b.row;
const step = (cell: Cell, heading: Heading): Cell => {
  const { dcol, drow } = headingStep(heading);
  return { col: cell.col + dcol, row: cell.row + drow };
};
const distinct = (cells: readonly Cell[]): number => new Set(cells.map(key)).size;
const isClosed = (cells: readonly Cell[]): boolean => cells.length > 3 && same(cells[0] as Cell, cells[cells.length - 1] as Cell);
const trackSquares = (layout: Layout): Set<string> => new Set(layout.pieces.map((p) => cellKey(p.col, p.row)));

const headings = (cells: readonly Cell[]): Heading[] => cells.slice(1).map((cell, i) => stepHeading(cells[i] as Cell, cell) as Heading);

const walk = (from: Cell, way: readonly Heading[]): Cell[] => way.reduce<Cell[]>((cells, h) => [...cells, step(cells[cells.length - 1] as Cell, h)], [from]);

/**
 * The first jog in `way`, `d, s, d × k, opposite(s), d` with `s` across `d`: the index of the first `d`, and `k`.
 * None that leaves or newly uses track of `taken`, or whose straight line would newly use a square `blocked` for
 * track or one the line passes elsewhere. `cells` are the squares `way` walks.
 */
function findJog(cells: readonly Cell[], way: readonly Heading[], taken: ReadonlySet<string>, blocked: (cell: Cell) => boolean): { at: number; k: number } | null {
  for (let at = 0; at + 4 < way.length; at += 1) {
    const d = way[at] as Heading;
    const s = way[at + 1] as Heading;
    if (s === d || s === oppositeHeading(d)) continue;
    for (let k = 1; k <= MAX_JOG_LENGTH && at + 3 + k < way.length; k += 1) {
      if (way[at + 1 + k] !== d) break;
      if (way[at + 2 + k] !== oppositeHeading(s) || way[at + 3 + k] !== d) continue;
      // The squares the wobble would leave, and those the straight line would newly use.
      const left = cells.slice(at + 2, at + 3 + k);
      const used: Cell[] = [];
      let next = cells[at + 1] as Cell;
      for (let j = 1; j < k; j += 1) {
        next = step(next, d);
        used.push(next);
      }
      if ([...left, ...used].some((c) => taken.has(key(c))) || used.some(blocked)) continue;
      const drawn = new Set(cells.map(key));
      if (used.some((c) => drawn.has(key(c)))) continue;
      return { at, k };
    }
  }
  return null;
}

const flatten = (way: readonly Heading[], jog: { at: number; k: number }): Heading[] => [
  ...way.slice(0, jog.at + 1),
  ...Array.from({ length: jog.k }, () => way[jog.at] as Heading),
  ...way.slice(jog.at + 3 + jog.k),
];

/**
 * The stroke with its one-square wobbles taken out, and how many there were. A jog is at most `MAX_JOG_LENGTH`
 * squares long; one beside or across track of `start`, or round another part of the line itself, is left as
 * drawn. With `closed` the seam is matched too.
 */
export function straighten(cells: readonly Cell[], start: Layout, closed: boolean): { cells: readonly Cell[]; straightened: number } {
  const taken = trackSquares(start);
  const roads = new Set((start.road ?? []).map((r) => cellKey(r.col, r.row)));
  const closedOff = offLimits(start);
  const blocked = (cell: Cell): boolean => roads.has(key(cell)) || closedOff(cell);
  let current: readonly Cell[] = cells;
  let straightened = 0;
  for (;;) {
    let way = headings(current);
    let from = current[0];
    if (!from) break;
    let jog = findJog(current, way, taken, blocked);
    // Over the seam of a closed stroke: read the loop again from each other square.
    for (let turn = 1; !jog && closed && turn < way.length; turn += 1) {
      const turned = [...way.slice(turn), ...way.slice(0, turn)];
      const origin = current[turn] as Cell;
      jog = findJog(walk(origin, turned), turned, taken, blocked);
      if (jog) {
        way = turned;
        from = origin;
      }
    }
    if (!jog) break;
    current = walk(from, flatten(way, jog));
    straightened += 1;
  }
  return { cells: current, straightened };
}

/**
 * A stroke that comes back onto one of its first squares and runs a little past it is cut to the lap, so it
 * closes. Anything else, a figure of eight too, is returned as it is; so is a stroke where a square that would be
 * cut off holds track of `start` or meets one of its loose ends.
 */
export function trimOvershoot(cells: readonly Cell[], start: Layout): readonly Cell[] {
  const attached = trackSquares(start);
  const byId = new Map(start.pieces.map((p) => [p.id, p]));
  for (const end of deadEnds(start)) {
    const piece = byId.get(end.pieceId);
    if (piece) attached.add(key(step(piece, end.port)));
  }
  const n = cells.length;
  for (let i = 0; i <= OVERSHOOT_LEAD && i < n; i += 1) {
    for (let j = i + OVERSHOOT_LAP; j < n; j += 1) {
      if (n - 1 - j > OVERSHOOT_TAIL || !same(cells[i] as Cell, cells[j] as Cell)) continue;
      const cut = [...cells.slice(0, i), ...cells.slice(j + 1)];
      // The first square is among the cut ones only when something comes before the square the line returns to.
      if (cut.length === 0 || cut.some((c) => attached.has(key(c)))) return cells;
      return cells.slice(i, j + 1);
    }
  }
  return cells;
}

/** A square an end may be joined to: the stroke's own start, or a piece with a loose end. */
interface Target {
  cell: Cell;
  own: boolean;
  piece?: TrackPiece;
  loose: ReadonlySet<Heading>;
}

function looseTargets(start: Layout): Target[] {
  const byId = new Map(start.pieces.map((p) => [p.id, p]));
  const targets = new Map<string, Target & { loose: Set<Heading> }>();
  for (const end of deadEnds(start)) {
    const piece = byId.get(end.pieceId);
    if (!piece) continue;
    const k = cellKey(piece.col, piece.row);
    const found = targets.get(k) ?? { cell: { col: piece.col, row: piece.row }, own: false, piece, loose: new Set<Heading>() };
    found.loose.add(end.port);
    targets.set(k, found);
  }
  return [...targets.values()];
}

const distance = (a: Cell, b: Cell): number => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

/** The squares after `from` up to `to` as an L: along x first, or along y first. */
function elbow(from: Cell, to: Cell, xFirst: boolean): Heading[] {
  const dx = to.col - from.col;
  const dy = to.row - from.row;
  const along: Heading[] = Array.from({ length: Math.abs(dx) }, () => (dx > 0 ? 'E' : 'W'));
  const down: Heading[] = Array.from({ length: Math.abs(dy) }, () => (dy > 0 ? 'S' : 'N'));
  return xFirst ? [...along, ...down] : [...down, ...along];
}

/** A piece that cannot be turned to meet a line from its side: it must be joined through its loose port. */
const fixed = (start: Layout, piece: TrackPiece): boolean =>
  isTurnout(piece.kind) || isRaised(piece) || (start.road ?? []).some((r) => same(r, piece)) || (start.structures ?? []).some((s) => s.pieceIds.includes(piece.id));

function underHill(layout: Layout, cell: Cell): boolean {
  const fp = layout.hill?.footprint;
  return !!fp && cell.col >= fp.col && cell.col < fp.col + fp.cols && cell.row >= fp.row && cell.row < fp.row + fp.rows;
}

/** Squares no tidied line may newly use: under the hill, or a station's platform. */
function offLimits(layout: Layout): (cell: Cell) => boolean {
  const platforms = new Set(stationsOf(layout).flatMap((s) => stationCells(layout, s)).map(key));
  return (cell) => underHill(layout, cell) || platforms.has(key(cell));
}

/** Whether a line may pass `cell` coming `into` it and going on `out`: over a road, only straight across a plain straight. */
function crossesRoads(start: Layout, cell: Cell, into: Heading, out: Heading): boolean {
  return (start.road ?? []).every((r) => !same(r, cell) || (into === out && r.kind === 'straight' && r.sidewalks !== true && !roadPortsOf(r).includes(out)));
}

/**
 * The squares that join the last end of `cells` to the nearest target within `MAX_GAP_DISTANCE`, by the L with
 * the fewest turns; `[]` when the end needs no join or there is no clean way there.
 */
function joinTail(cells: readonly Cell[], start: Layout, mayClose: boolean): Cell[] {
  const end = cells[cells.length - 1];
  const before = cells[cells.length - 2];
  const first = cells[0];
  const second = cells[1];
  if (!end || !before || !first || !second) return [];
  const taken = trackSquares(start);
  if (taken.has(key(end))) return [];
  const own = new Set(cells.map(key));
  const closedOff = offLimits(start);
  const heading = stepHeading(before, end) as Heading;
  const leaving = stepHeading(first, second) as Heading;

  const targets: Target[] = looseTargets(start).filter((t) => !own.has(key(t.cell)));
  if (mayClose && distinct(cells) >= MIN_CLOSE_SQUARES) targets.unshift({ cell: first, own: true, loose: new Set() });
  let target: Target | undefined;
  for (const t of targets) {
    const d = distance(end, t.cell);
    if (d >= 1 && d <= MAX_GAP_DISTANCE && (!target || d < distance(end, target.cell))) target = t;
  }
  if (!target) return [];

  let best: { way: Heading[]; score: number } | null = null;
  for (const xFirst of [true, false]) {
    const way = elbow(end, target.cell, xFirst);
    if (way[0] === oppositeHeading(heading)) continue;
    const squares = walk(end, way).slice(1);
    if (squares.slice(0, -1).some((c) => own.has(key(c)) || taken.has(key(c)) || closedOff(c))) continue;
    const arriving = way[way.length - 1] as Heading;
    // The way the line goes on once it gets there.
    let next: Heading;
    if (target.own) {
      if (arriving === oppositeHeading(leaving)) continue;
      next = leaving;
    } else {
      const piece = target.piece as TrackPiece;
      const entry = oppositeHeading(arriving);
      const joined = allPortsOf(piece).filter((port) => !target.loose.has(port));
      if (joined.includes(entry)) continue;
      if (!target.loose.has(entry) && (joined.length !== 1 || fixed(start, piece))) continue;
      next = joined[0] ?? arriving;
    }
    const line = [heading, ...way, next];
    // Every square that gets a new piece, the end itself included; a piece already there is `fixed` on a road.
    const laid = [end, ...(target.own ? squares : squares.slice(0, -1))];
    if (!laid.every((c, i) => crossesRoads(start, c, line[i] as Heading, line[i + 1] as Heading))) continue;
    const turns = line.filter((h, i) => i > 0 && h !== line[i - 1]).length;
    // Fewest turns; on a tie the one that carries straight on.
    const score = turns * 2 + (way[0] === heading ? 0 : 1);
    if (!best || score < best.score) best = { way, score };
  }
  return best ? walk(end, best.way).slice(1) : [];
}

/** The stroke with its ends joined up, and how many squares that added. */
export function joinEnds(cells: readonly Cell[], start: Layout): { cells: readonly Cell[]; joined: number } {
  if (cells.length < 2 || isClosed(cells)) return { cells, joined: 0 };
  let current: readonly Cell[] = cells;
  const tail = joinTail(current, start, true);
  if (tail.length > 0) current = [...current, ...tail];
  if (!isClosed(current)) {
    const reversed = [...current].reverse();
    const head = joinTail(reversed, start, false);
    if (head.length > 0) current = [...[...head].reverse(), ...current];
  }
  return { cells: current, joined: current.length - cells.length };
}

export interface KindStroke {
  cells: readonly Cell[];
  /** How many wobbles were straightened. */
  straightened: number;
  /** How many squares the joins added. */
  joined: number;
}

/** Straighten, trim, join, straighten again. A stroke of under `MIN_KIND_SQUARES` squares is the input array. */
export function kindStroke(start: Layout, cells: readonly Cell[]): KindStroke {
  if (distinct(cells) < MIN_KIND_SQUARES) return { cells, straightened: 0, joined: 0 };
  const first = straighten(cells, start, isClosed(cells));
  const joined = joinEnds(trimOvershoot(first.cells, start), start);
  const last = straighten(joined.cells, start, isClosed(joined.cells));
  return { cells: last.cells, straightened: first.straightened + last.straightened, joined: joined.joined };
}
