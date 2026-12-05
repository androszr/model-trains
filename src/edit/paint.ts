/**
 * Painting track and road: a stroke is the run of squares a press-and-drag passed over, and each
 * square gets the piece the line through it needs — a straight where it goes on, a curve where it
 * turns, points or a tee where it leaves the side of an existing line — worked out by searching the
 * port tables in `src/track/pieces.ts`, never by a table of its own. Pure: the input is never
 * mutated, and the same object comes back when nothing changed. No three, no DOM.
 */
import { CELL_SIZE } from '../track/constants';
import { type Cell, cellAt } from '../track/geometry';
import { allPortsOf, cellKey, divergingPort, headingStep, isCarParkKind, isTurnout, oppositeHeading, portsOf, roadPortsOf } from '../track/pieces';
import type { Heading, Layout, PieceKind, Point2, RoadPiece, RoadPieceKind, Rotation, TrackPiece } from '../track/types';
import { type Layer, nextId, trackIdAt } from './edit';

export interface StrokeResult {
  /** The input object itself when nothing changed, a new object otherwise. */
  layout: Layout;
  /** The squares the stroke could not lay, each left exactly as it was. */
  refused: Cell[];
  /** The first refusal's reason in one plain sentence, or the reason nothing happened; `null` when all went well. */
  note: string | null;
}

const ROTATIONS: readonly Rotation[] = [0, 1, 2, 3];
const RAIL_KINDS: readonly PieceKind[] = ['straight', 'curve', 'turnout-left', 'turnout-right'];
const ROAD_KINDS: readonly RoadPieceKind[] = ['straight', 'curve', 'tee'];

export const PLATFORM_NOTE = 'That straight is part of a platform.';
export const TWO_CURVES_NOTE = "Two curves can't share one square.";
export const SCENERY_NOTE = 'A tree or building is in the way.';
export const HILL_NOTE = 'The hill is in the way.';
export const OFF_BOARD_NOTE = 'That square is off the table.';
export const RAIL_CROSS_NOTE = "Track can't cross track — there is no diamond crossing.";
export const RAIL_SPLIT_NOTE = "Track can't split there.";
export const ROAD_FOUR_NOTE = 'There is no four-way road junction.';
export const CAR_PARK_NOTE = 'Car parks are laid by their own tool.';
export const RAIL_ON_ROAD_NOTE = 'Track may only cross a straight road at right angles.';
export const ROAD_ON_RAIL_NOTE = 'A road may only cross straight track at right angles, without sidewalks.';
export const NO_PIECE_NOTE = 'No piece fits there.';
export const NOTHING_TO_LIFT_NOTE = 'Nothing to lift there.';

const same = (a: Cell, b: Cell | undefined): boolean => b !== undefined && a.col === b.col && a.row === b.row;

/** The heading that steps from `a` to the 4-neighbour `b`, or `undefined` when they are not neighbours. */
export function stepHeading(a: Cell, b: Cell): Heading | undefined {
  const dcol = b.col - a.col;
  const drow = b.row - a.row;
  if (dcol === 1 && drow === 0) return 'E';
  if (dcol === -1 && drow === 0) return 'W';
  if (dcol === 0 && drow === 1) return 'S';
  if (dcol === 0 && drow === -1) return 'N';
  return undefined;
}

/** The squares between `from` (excluded) and `to` (included), one side-step at a time, never diagonally: the longer axis steps first. */
function fillBetween(from: Cell, to: Cell): Cell[] {
  const dx = to.col - from.col;
  const dy = to.row - from.row;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const cells: Cell[] = [];
  let col = from.col;
  let row = from.row;
  let tx = 0;
  let ty = 0;
  while (tx < ax || ty < ay) {
    // Step the axis that is furthest behind its share of the line; ties go to the longer axis.
    const behindX = ax === 0 ? -1 : (tx + 0.5) / ax;
    const behindY = ay === 0 ? -1 : (ty + 0.5) / ay;
    const stepX = ty >= ay || (tx < ax && (behindX < behindY || (behindX === behindY && ax >= ay)));
    if (stepX) {
      col += sx;
      tx += 1;
    } else {
      row += sy;
      ty += 1;
    }
    cells.push({ col, row });
  }
  return cells;
}

/**
 * The stroke after the pointer reached `cell`: the same array when it is still on the last square,
 * the last square dropped when it stepped back onto the one before, else the squares in between
 * filled in side by side. A square already in the stroke further back is added again, so a loop can
 * close on its first square.
 */
export function extendStroke(stroke: readonly Cell[], cell: Cell): readonly Cell[] {
  const last = stroke[stroke.length - 1];
  if (!last) return [{ col: cell.col, row: cell.row }];
  if (same(cell, last)) return stroke;
  let next: Cell[] = [...stroke];
  for (const step of fillBetween(last, cell)) {
    if (next.length >= 2 && same(step, next[next.length - 2])) next = next.slice(0, -1);
    else next.push(step);
  }
  return next;
}

/** How far inside a neighbouring square, as a share of a square, the pointer must be before the stroke steps onto it. */
export const EDGE_MARGIN = 0.15;

/**
 * The square the stroke is on when the pointer is at board point `point`: `null` off the table;
 * the stroke's `last` square still while the pointer is within `EDGE_MARGIN` of the edge it crossed
 * into a neighbouring square, so a wobble along a square's edge lays nothing; else the square under it.
 */
export function strokeCellAt(point: Point2, last: Cell | undefined, board: Layout['board'], margin = EDGE_MARGIN): Cell | null {
  const cell = cellAt(point, board);
  if (!cell || !last || same(cell, last)) return cell;
  const dcol = cell.col - last.col;
  const drow = cell.row - last.row;
  if (Math.abs(dcol) > 1 || Math.abs(drow) > 1) return cell;
  const fx = point.x / CELL_SIZE - cell.col;
  const fz = point.z / CELL_SIZE - cell.row;
  const deep = (dcol === 0 || (dcol > 0 ? fx : 1 - fx) >= margin) && (drow === 0 || (drow > 0 ? fz : 1 - fz) >= margin);
  return deep ? cell : last;
}

/** One pass of the stroke through a square: the side it came in by and the side it left by (`null` at an open end). */
export type StrokePath = readonly [Heading | null, Heading | null];

export interface CellSides {
  cell: Cell;
  /** Every side of the square the stroke opened. */
  sides: Set<Heading>;
  /** Each pass through the square, in stroke order. */
  paths: StrokePath[];
  /** For a pass that only leaves (the stroke's start) or only enters (its end): the side the line bends towards next, if it bends. */
  bend: Heading | undefined;
}

/**
 * The sides the stroke opened on each square it passed over, in the order first visited. Stepping
 * from A east to B opens A's E and B's W. A stroke of one square opens nothing. A stroke that ends
 * on its first square is a closed loop: that square's first leaving and last entering are one pass.
 */
export function strokeSides(cells: readonly Cell[]): CellSides[] {
  const byKey = new Map<string, CellSides>();
  const n = cells.length;
  const first = cells[0];
  const closed = n > 2 && first !== undefined && same(first, cells[n - 1]);
  const heads: (Heading | undefined)[] = [];
  for (let i = 0; i + 1 < n; i++) heads.push(stepHeading(cells[i] as Cell, cells[i + 1] as Cell));
  for (let i = 0; i < n; i++) {
    const cell = cells[i] as Cell;
    if (closed && i === n - 1) continue; // folded into the first square's pass below
    const key = cellKey(cell.col, cell.row);
    let entry = byKey.get(key);
    if (!entry) {
      entry = { cell: { col: cell.col, row: cell.row }, sides: new Set(), paths: [], bend: undefined };
      byKey.set(key, entry);
    }
    const cameIn = i > 0 ? heads[i - 1] : closed ? heads[n - 2] : undefined;
    const goesOut = i < n - 1 ? heads[i] : undefined;
    const inSide = cameIn === undefined ? null : oppositeHeading(cameIn);
    const outSide = goesOut ?? null;
    if (inSide) entry.sides.add(inSide);
    if (outSide) entry.sides.add(outSide);
    if (inSide || outSide) entry.paths.push([inSide, outSide]);
    if (!inSide && outSide) {
      // The stroke starts here and leaves by `outSide`: which way does it turn afterwards?
      const turn = heads.slice(i + 1).find((h) => h !== undefined && h !== outSide && h !== oppositeHeading(outSide));
      if (turn) entry.bend = turn;
    } else if (inSide && !outSide && cameIn) {
      // The stroke ends here, having arrived moving `cameIn`: which way was it moving before its last bend?
      const before = heads.slice(0, i - 1).reverse().find((h) => h !== undefined && h !== cameIn && h !== oppositeHeading(cameIn));
      if (before) entry.bend = oppositeHeading(before);
    }
  }
  return [...byKey.values()];
}

const sameSet = (ports: readonly Heading[], target: ReadonlySet<Heading>): boolean =>
  ports.length === target.size && ports.every((h) => target.has(h));

/** One side means a straight through it, as at the open end of a line on an empty square. */
function widen(sides: ReadonlySet<Heading>): Set<Heading> {
  const target = new Set(sides);
  if (target.size === 1) for (const h of sides) target.add(oppositeHeading(h));
  return target;
}

export interface RailPick {
  kind: PieceKind;
  rotation: Rotation;
}

/**
 * The track piece whose ports are exactly `sides` (one side reads as a straight through it), by
 * search over every kind and rotation. The `existing` piece wins when it fits; a straight's two
 * rotations are one piece, so the lower is taken. Points need their toe: `toe` picks between the
 * left- and right-hand kinds that both fit, and without one the answer is `null` (ambiguous).
 */
export function resolveRail(sides: ReadonlySet<Heading>, existing?: Pick<TrackPiece, 'kind' | 'rotation'>, toe?: Heading): RailPick | null {
  const target = widen(sides);
  if (target.size === 0) return null;
  let matches: RailPick[] = [];
  for (const kind of RAIL_KINDS) for (const rotation of ROTATIONS) if (sameSet(allPortsOf({ kind, rotation }), target)) matches.push({ kind, rotation });
  if (existing && matches.some((m) => m.kind === existing.kind && m.rotation === existing.rotation)) return { kind: existing.kind, rotation: existing.rotation };
  if (toe !== undefined && matches.some((m) => isTurnout(m.kind))) matches = matches.filter((m) => portsOf(m)[0] === toe);
  if (new Set(matches.map((m) => m.kind)).size !== 1) return null;
  return matches[0] ?? null;
}

export interface RoadPick {
  kind: RoadPieceKind;
  rotation: Rotation;
}

/** The road piece (straight, curve or tee) whose ports are exactly `sides`, by search; the `existing` piece wins when it fits. Four sides have no piece. */
export function resolveRoad(sides: ReadonlySet<Heading>, existing?: Pick<RoadPiece, 'kind' | 'rotation'>): RoadPick | null {
  const target = widen(sides);
  if (target.size === 0) return null;
  const matches: RoadPick[] = [];
  for (const kind of ROAD_KINDS) for (const rotation of ROTATIONS) if (sameSet(roadPortsOf({ kind, rotation }), target)) matches.push({ kind, rotation });
  if (existing && matches.some((m) => m.kind === existing.kind && m.rotation === existing.rotation)) return { kind: existing.kind, rotation: existing.rotation };
  if (new Set(matches.map((m) => m.kind)).size !== 1) return null;
  return matches[0] ?? null;
}

const at = (cell: Cell) => (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;

function inBoard(layout: Layout, cell: Cell): boolean {
  return cell.col >= 0 && cell.row >= 0 && cell.col < layout.board.cols && cell.row < layout.board.rows;
}

function underHill(layout: Layout, cell: Cell): boolean {
  const fp = layout.hill?.footprint;
  return !!fp && cell.col >= fp.col && cell.col < fp.col + fp.cols && cell.row >= fp.row && cell.row < fp.row + fp.rows;
}

const neighbour = (cell: Cell, side: Heading): Cell => {
  const { dcol, drow } = headingStep(side);
  return { col: cell.col + dcol, row: cell.row + drow };
};

/** A port nothing joins: the square across it holds no piece of this layer with a port facing back. */
function openPorts(layout: Layout, cell: Cell, ports: readonly Heading[], layer: Layer): Heading[] {
  return ports.filter((side) => {
    const there = neighbour(cell, side);
    const back = oppositeHeading(side);
    if (layer === 'track') return !layout.pieces.some((p) => at(there)(p) && allPortsOf(p).includes(back));
    return !(layout.road ?? []).some((r) => at(there)(r) && roadPortsOf(r).includes(back));
  });
}

/**
 * The sides the square should join: the stroke's own plus the existing piece's, except an existing
 * port at a loose end the stroke does not use — a line drawn on from the end of a line turns that
 * end rather than splitting it.
 */
function targetSides(layout: Layout, entry: CellSides, have: readonly Heading[], layer: Layer): Set<Heading> {
  const loose = openPorts(layout, entry.cell, have, layer).filter((h) => !entry.sides.has(h));
  return new Set<Heading>([...entry.sides, ...have.filter((h) => !loose.includes(h))]);
}

/** Which end of new points is the toe: the side shared by the straight and the curve the line draws. */
function toeFor(entry: CellSides, existing: TrackPiece, target: ReadonlySet<Heading>): Heading | undefined {
  const have = allPortsOf(existing);
  if (existing.kind === 'curve') {
    // The curve stays the branch: its port whose opposite side is in the target lies on the straight.
    return have.find((h) => target.has(oppositeHeading(h)));
  }
  if (existing.kind !== 'straight') return undefined;
  // The stroke passed through as a curve: its side on the straight's line is the toe.
  for (const [a, b] of entry.paths) {
    if (a && b && a !== oppositeHeading(b)) {
      const onLine = [a, b].find((h) => have.includes(h));
      if (onLine) return onLine;
    }
  }
  // The stroke only started or ended here, then bent: the branch leans that way, so the toe faces back.
  if (entry.bend && have.includes(oppositeHeading(entry.bend))) return oppositeHeading(entry.bend);
  return portsOf(existing)[0];
}

const isStraightAcross = (a: { kind: string; rotation: Rotation }, b: { kind: string; rotation: Rotation }): boolean =>
  a.kind === 'straight' && b.kind === 'straight' && (a.rotation - b.rotation) % 2 !== 0;

interface CellOutcome {
  /** The layout with this square done, or `null` when the square is refused. */
  layout: Layout | null;
  note?: string;
}

/**
 * Points carry two routes, toe–through and toe–branch. Every pass the stroke drew right through the
 * square must be one of them; a pass that is neither (a second curve sharing one side with the
 * existing one) has no piece in the kit.
 */
function carriesEveryPass(pick: RailPick, entry: CellSides): boolean {
  const [toe, through] = portsOf(pick);
  const branch = divergingPort(pick);
  const routes = [[toe, through], [toe, branch]];
  return entry.paths.every(([a, b]) => !a || !b || routes.some(([x, y]) => (a === x && b === y) || (a === y && b === x)));
}

function paintRail(layout: Layout, entry: CellSides, origin: Layout | undefined): CellOutcome {
  const { cell } = entry;
  const existing = layout.pieces.find(at(cell));
  const have = existing ? allPortsOf(existing) : [];
  const target = existing && isTurnout(existing.kind) ? new Set<Heading>([...entry.sides, ...have]) : targetSides(layout, entry, have, 'track');
  // Points already there must carry the line as drawn: through side to branch side is not a route.
  if (existing && isTurnout(existing.kind) && sameSet(have, target) && !carriesEveryPass(existing, entry)) return { layout: null, note: TWO_CURVES_NOTE };
  if (existing && sameSet(have, target)) return { layout };
  if (target.size === 4) return { layout: null, note: RAIL_CROSS_NOTE };
  if (target.size === 3 && (!existing || isTurnout(existing.kind))) return { layout: null, note: existing ? NO_PIECE_NOTE : RAIL_SPLIT_NOTE };
  const toe = existing && target.size === 3 ? toeFor(entry, existing, target) : undefined;
  const pick = resolveRail(target, existing, toe);
  if (!pick) return { layout: null, note: NO_PIECE_NOTE };
  if (isTurnout(pick.kind) && !carriesEveryPass(pick, entry)) return { layout: null, note: TWO_CURVES_NOTE };
  if (existing && pick.kind === existing.kind && pick.rotation === existing.rotation) return { layout };
  if (!inBoard(layout, cell)) return { layout: null, note: OFF_BOARD_NOTE };
  if (layout.scenery.some(at(cell))) return { layout: null, note: SCENERY_NOTE };
  if (underHill(layout, cell)) return { layout: null, note: HILL_NOTE };
  // A platform's straight is never changed at all: not into points, not turned across its line.
  if (existing && (layout.structures ?? []).some((s) => s.pieceIds.includes(existing.id))) return { layout: null, note: PLATFORM_NOTE };
  const road = (layout.road ?? []).find(at(cell));
  if (road && !(isStraightAcross(pick, road) && road.sidewalks !== true)) return { layout: null, note: RAIL_ON_ROAD_NOTE };
  const id = existing && existing.kind === pick.kind ? existing.id : trackIdAt(layout, pick.kind, cell, origin, existing);
  const piece: TrackPiece = { id, kind: pick.kind, col: cell.col, row: cell.row, rotation: pick.rotation };
  const pieces = existing ? layout.pieces.map((p) => (p === existing ? piece : p)) : [...layout.pieces, piece];
  return { layout: { ...layout, pieces } };
}

function paintRoad(layout: Layout, entry: CellSides): CellOutcome {
  const { cell } = entry;
  const roadList = Array.isArray(layout.road) ? layout.road : [];
  const existing = roadList.find(at(cell));
  if (existing && isCarParkKind(existing.kind)) return { layout: null, note: CAR_PARK_NOTE };
  const have = existing ? roadPortsOf(existing) : [];
  const target = targetSides(layout, entry, have, 'road');
  if (existing && sameSet(have, target)) return { layout };
  if (target.size === 4) return { layout: null, note: ROAD_FOUR_NOTE };
  const pick = resolveRoad(target, existing);
  if (!pick) return { layout: null, note: NO_PIECE_NOTE };
  if (existing && pick.kind === existing.kind && pick.rotation === existing.rotation) return { layout };
  if (!inBoard(layout, cell)) return { layout: null, note: OFF_BOARD_NOTE };
  if (layout.scenery.some(at(cell))) return { layout: null, note: SCENERY_NOTE };
  if (underHill(layout, cell)) return { layout: null, note: HILL_NOTE };
  const track = layout.pieces.find(at(cell));
  if (track && !(isStraightAcross(pick, track) && existing?.sidewalks !== true)) return { layout: null, note: ROAD_ON_RAIL_NOTE };
  const piece: RoadPiece = existing
    ? { ...existing, id: existing.kind === pick.kind ? existing.id : nextId(layout, `road-${pick.kind}`), kind: pick.kind, rotation: pick.rotation }
    : { id: nextId(layout, `road-${pick.kind}`), kind: pick.kind, col: cell.col, row: cell.row, rotation: pick.rotation };
  const road = existing ? roadList.map((r) => (r === existing ? piece : r)) : [...roadList, piece];
  return { layout: { ...layout, road } };
}

/**
 * Lays the whole stroke on `layer`, from the layout as it stood when the stroke began (so a
 * back-step is exact and pointer timing cannot matter). Each square the kit has no piece for, or
 * where something is in the way, is left exactly as it was and listed in `refused`. `origin` is the
 * layout editing began from, so a piece laid back on its old square takes its old name.
 */
export function paintStroke(layout: Layout, cells: readonly Cell[], layer: Layer, origin?: Layout): StrokeResult {
  let working = layout;
  const refused: Cell[] = [];
  let note: string | null = null;
  for (const entry of strokeSides(cells)) {
    if (entry.sides.size === 0) continue;
    const outcome = layer === 'track' ? paintRail(working, entry, origin) : paintRoad(working, entry);
    if (outcome.layout) working = outcome.layout;
    else {
      refused.push(entry.cell);
      note ??= outcome.note ?? NO_PIECE_NOTE;
    }
  }
  return { layout: working, refused, note };
}

/** Lifts `layer`'s piece on every square the stroke passed over; scenery and the other layer stay. One square is a tap with Erase. */
export function eraseStroke(layout: Layout, cells: readonly Cell[], layer: Layer): StrokeResult {
  const keys = new Set(cells.map((c) => cellKey(c.col, c.row)));
  const hit = (item: { col: number; row: number }): boolean => keys.has(cellKey(item.col, item.row));
  if (layer === 'track') {
    if (!layout.pieces.some(hit)) return { layout, refused: [], note: NOTHING_TO_LIFT_NOTE };
    return { layout: { ...layout, pieces: layout.pieces.filter((p) => !hit(p)) }, refused: [], note: null };
  }
  const roadList = Array.isArray(layout.road) ? layout.road : [];
  if (!roadList.some(hit)) return { layout, refused: [], note: NOTHING_TO_LIFT_NOTE };
  return { layout: { ...layout, road: roadList.filter((r) => !hit(r)) }, refused: [], note: null };
}
