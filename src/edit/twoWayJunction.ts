/**
 * The two-way junction, pure: a branch painted square-on into the side of a plain straight gets two
 * sets of points on the main line, one at the branch's first square and a short curve joining them, so
 * a train can turn into the branch from either direction and leave it either way. Every piece comes
 * from the existing kit by the same `resolveRail` search Paint uses, so the stored shape is unchanged.
 * A tree on the corner square gives way to the curve, and a platform on the branch's first square or on
 * the partner square gives up that one square (`./platformRoom`). When the join cannot be made two-way
 * the reason is named, never dropped.
 * Imports `src/track/`, `./paint`, `./edit` and `./platformRoom` only; nothing from them is used at module
 * top level (`paint.ts` imports this file in turn). No three, no DOM, no randomness.
 */
import type { Cell } from '../track/geometry';
import { isRaised } from '../track/grade';
import { allPortsOf, cellKey, divergingPort, headingStep, isTurnout, oppositeHeading, portsOf } from '../track/pieces';
import { stationCells, stationsOf } from '../track/stations';
import type { Heading, Layout, TrackPiece } from '../track/types';
import { trackIdAt } from './edit';
import { type CellSides, resolveRail } from './paint';
import { freePlatformSquare } from './platformRoom';

/** What keeps a join one-way, the things a player can move first. */
const REASON_ORDER = ['building', 'road', 'platform', 'track', 'raised', 'hill', 'edge'] as const;
export type OneWayReason = (typeof REASON_ORDER)[number];

/** What a platform did to make room. */
export type PlatformRoom = 'none' | 'shorter' | 'moved';

const at = (cell: Cell) => (item: { col: number; row: number }): boolean => item.col === cell.col && item.row === cell.row;

const neighbour = (cell: Cell, side: Heading): Cell => {
  const { dcol, drow } = headingStep(side);
  return { col: cell.col + dcol, row: cell.row + drow };
};

const onBoard = (layout: Layout, cell: Cell): boolean => cell.col >= 0 && cell.row >= 0 && cell.col < layout.board.cols && cell.row < layout.board.rows;

function underHill(layout: Layout, cell: Cell): boolean {
  const fp = layout.hill?.footprint;
  return !!fp && cell.col >= fp.col && cell.col < fp.col + fp.cols && cell.row >= fp.row && cell.row < fp.row + fp.rows;
}

const roadOn = (layout: Layout, cell: Cell): boolean => (Array.isArray(layout.road) ? layout.road : []).some(at(cell));

const named = (layout: Layout, piece: TrackPiece): boolean => (layout.structures ?? []).some((s) => s.pieceIds.includes(piece.id));

const sameSides = (ports: readonly Heading[], sides: readonly Heading[]): boolean => ports.length === sides.length && sides.every((h) => ports.includes(h));

const only = (layout: Layout, cell: Cell): TrackPiece | undefined => {
  const here = layout.pieces.filter(at(cell));
  return here.length === 1 ? here[0] : undefined;
};

/** A straight running between `side` and its opposite, whatever else is true of it. */
const straightAlong = (piece: TrackPiece | undefined, side: Heading): boolean => !!piece && piece.kind === 'straight' && sameSides(allPortsOf(piece), [side, oppositeHeading(side)]);

/**
 * Why the square cannot be used as a plain straight with these ports (flat, on its own, not a station's and with no
 * road on it), or `null` when it can. `'platform'` means the station is the only thing in the way.
 */
function straightBlocked(layout: Layout, cell: Cell, ports: readonly Heading[]): OneWayReason | null {
  if (!onBoard(layout, cell)) return 'edge';
  const here = layout.pieces.filter(at(cell));
  const piece = here[0];
  if (here.some(isRaised)) return 'raised';
  if (roadOn(layout, cell)) return 'road';
  if (underHill(layout, cell)) return 'hill';
  if (here.length !== 1 || !piece || piece.kind !== 'straight' || !sameSides(allPortsOf(piece), ports)) return 'track';
  return named(layout, piece) ? 'platform' : null;
}

export interface TwoWayResult {
  layout: Layout;
  /** A square-on junction was made but there was no room to widen it: it keeps its one set of points. */
  oneWay: boolean;
  /** Junctions were made and every one of them is two-way. */
  twoWay: boolean;
  /** At least one existing one-way junction was turned into a two-way one. */
  upgrade: boolean;
  /** What keeps a junction one-way; `null` when none is. */
  reason: OneWayReason | null;
  /** What a platform did to make room. */
  room: PlatformRoom;
}

const worst = (reasons: readonly OneWayReason[]): OneWayReason | null => REASON_ORDER.find((r) => reasons.includes(r)) ?? null;

/**
 * Whether the points on `cell` are one half of a finished two-way junction on its main line: the points beside them on the
 * main line branch the same way, and ahead of the two lie the branch's points and the short curve's two ways
 * (still the curve, or points since another line was drawn off it).
 */
function paired(layout: Layout, cell: Cell, piece: TrackPiece): boolean {
  const branch = divergingPort(piece);
  if (!branch) return false;
  return portsOf(piece).some((o) => {
    const other = only(layout, neighbour(cell, o));
    if (!other || !isTurnout(other.kind) || divergingPort(other) !== branch) return false;
    const [mine, theirs] = [only(layout, neighbour(cell, branch)), only(layout, neighbour(neighbour(cell, o), branch))];
    const points = (p: TrackPiece | undefined) => !!p && isTurnout(p.kind);
    const curves = (p: TrackPiece | undefined, side: Heading) => !!p && allPortsOf(p).includes(oppositeHeading(branch)) && allPortsOf(p).includes(side);
    return (points(mine) && curves(theirs, oppositeHeading(o))) || (points(theirs) && curves(mine, o));
  });
}

/**
 * Whether the points on `cell` belong to a finished two-way junction: one of its two on the main line, or on a
 * square those branch into (the branch's own points, or the short curve once a line was drawn off it).
 */
function finished(layout: Layout, cell: Cell, piece: TrackPiece): boolean {
  if (paired(layout, cell, piece)) return true;
  return (['N', 'E', 'S', 'W'] as const).some((d) => {
    const near = neighbour(cell, d);
    const points = only(layout, near);
    return !!points && isTurnout(points.kind) && divergingPort(points) === oppositeHeading(d) && paired(layout, near, points);
  });
}

/**
 * Turns every square-on junction a stroke made (or ran over) into a two-way one where the squares beside
 * its branch are free, or a platform can give one up, each checked against the table with the earlier ones
 * already widened. `before` is the layout the stroke began on, `after` the layout `paintStroke` built,
 * `entries` the stroke's `strokeSides`. The layout is `after` itself when none was widened.
 */
export function twoWayJunctions(before: Layout, after: Layout, entries: readonly CellSides[], origin?: Layout): TwoWayResult {
  let working = after;
  let widened = false;
  let upgraded = false;
  let room: PlatformRoom = 'none';
  const reasons: OneWayReason[] = [];
  const touched = new Set(entries.map((e) => cellKey(e.cell.col, e.cell.row)));
  for (const entry of entries) {
    const [path] = entry.paths;
    if (entry.paths.length !== 1 || !path || entry.bend !== undefined) continue;
    const side = path[0] ?? path[1];
    if (!side || (path[0] !== null && path[1] !== null)) continue;
    const j = entry.cell;
    const jBefore = before.pieces.filter(at(j));
    const jAfter = after.pieces.filter(at(j));
    if (jBefore.length !== 1 || jAfter.length !== 1) continue;
    const was = jBefore[0] as TrackPiece;
    const now = jAfter[0] as TrackPiece;
    const upgrade = isTurnout(was.kind) && divergingPort(was) === side;
    if (!upgrade && !(was.kind === 'straight' && !allPortsOf(was).includes(side))) continue;
    if (!isTurnout(now.kind) || divergingPort(now) !== side || isRaised(now) || roadOn(after, j) || underHill(after, j)) continue;
    if (!upgrade && named(before, was)) continue;
    // The branch's first square: laid by the stroke or, when the stroke joins the end of a line right beside the
    // main one, there before it.
    const q = neighbour(j, side);
    if (upgrade) {
      // An old junction is only looked at where the stroke runs over its branch, and only where that is a join
      // still to be finished: a bending branch and a finished two-way junction are left alone.
      const first = only(after, q);
      const unfinished = straightAlong(first, side) || (!!first && isTurnout(first.kind) && !finished(working, j, now));
      if (!touched.has(cellKey(q.col, q.row)) || !unfinished) continue;
    }
    const [p0, p1] = portsOf(now);
    const outcome = join(working, { j, q, side, now }, [p1, p0], touched, touched, origin);
    if ('reason' in outcome) reasons.push(outcome.reason);
    else {
      working = outcome.layout;
      widened = true;
      upgraded ||= upgrade;
      if (outcome.room === 'moved' || room === 'none') room = outcome.room;
    }
  }
  const oneWay = reasons.length > 0;
  return { layout: working, oneWay, twoWay: widened && !oneWay, upgrade: upgraded, reason: worst(reasons), room };
}

/**
 * Widens the one-way join whose points stand on `cell`, by the same rules; `side` is the partner side to try
 * first (by default the straight-on side, which leaves those points as they are) and `drawn` the squares of the
 * stroke, on which no curve is laid. `null` when there is no one-way join there: no points, a branch that bends
 * at once, or a junction that is two-way already.
 */
export function widenAt(layout: Layout, cell: Cell, side?: Heading, drawn: ReadonlySet<string> = new Set(), origin?: Layout): TwoWayResult | null {
  const now = only(layout, cell);
  if (!now || !isTurnout(now.kind) || isRaised(now)) return null;
  const branch = divergingPort(now) as Heading;
  const q = neighbour(cell, branch);
  const first = only(layout, q);
  if (!straightAlong(first, branch) && !(first && isTurnout(first.kind) && !finished(layout, cell, now))) return null;
  const [toe, through] = portsOf(now);
  const order: Heading[] = side === toe ? [toe, through] : [through, toe];
  const outcome: Outcome = underHill(layout, cell) ? { reason: 'hill' } : join(layout, { j: cell, q, side: branch, now }, order, drawn, new Set(), origin);
  if ('reason' in outcome) return { layout, oneWay: true, twoWay: false, upgrade: false, reason: outcome.reason, room: 'none' };
  return { layout: outcome.layout, oneWay: false, twoWay: true, upgrade: true, reason: null, room: outcome.room };
}

interface Join {
  j: Cell;
  q: Cell;
  /** The branch's side on J. */
  side: Heading;
  now: TrackPiece;
}

type Outcome = { layout: Layout; room: PlatformRoom } | { reason: OneWayReason };

/**
 * Tries both partner sides, first without touching a platform and only then letting one give up a square.
 * `noCorner` are squares no curve may be laid on, `noPartner` squares that may not be the partner.
 */
function join(layout: Layout, plan: Join, order: readonly Heading[], noCorner: ReadonlySet<string>, noPartner: ReadonlySet<string>, origin: Layout | undefined): Outcome {
  let reasons: OneWayReason[] = [];
  for (const free of [false, true]) {
    reasons = [];
    for (const o of order) {
      if (o === plan.side) continue;
      const outcome = widen(layout, plan, o, free, noCorner, noPartner, origin);
      if (!('reason' in outcome)) return outcome;
      reasons.push(outcome.reason);
    }
  }
  return { reason: worst(reasons) ?? 'track' };
}

/** The layout with the four pieces laid for partner side `o`, or what keeps the squares from being used. */
function widen(layout: Layout, plan: Join, o: Heading, free: boolean, noCorner: ReadonlySet<string>, noPartner: ReadonlySet<string>, origin: Layout | undefined): Outcome {
  const { j, q, side, now } = plan;
  const back = oppositeHeading(o);
  const axis = portsOf(now);
  const p = neighbour(j, o);
  const k = neighbour(q, o);
  if (noPartner.has(cellKey(p.col, p.row))) return { reason: 'track' };

  let working = layout;
  let room: PlatformRoom = 'none';
  for (const [cell, ports] of [[q, [side, oppositeHeading(side)]], [p, axis]] as const) {
    let blocked = straightBlocked(working, cell, ports);
    if (blocked === 'platform' && free) {
      const freed = freePlatformSquare(working, (only(working, cell) as TrackPiece).id);
      if (freed) {
        working = freed.layout;
        if (freed.how === 'moved' || room === 'none') room = freed.how;
        blocked = straightBlocked(working, cell, ports);
      }
    }
    if (blocked) return { reason: blocked };
  }
  const corner = cornerBlocked(working, k, side, o, noCorner);
  if (corner) return { reason: corner };

  const jPick = resolveRail(new Set<Heading>([...axis, side]), undefined, back);
  const pPick = resolveRail(new Set<Heading>([...axis, side]), undefined, o);
  const qPick = resolveRail(new Set<Heading>([side, oppositeHeading(side), o]), undefined, side);
  const kPick = resolveRail(new Set<Heading>([back, oppositeHeading(side)]));
  if (!jPick || !pPick || !qPick || !kPick || kPick.kind !== 'curve') return { reason: 'track' };
  const pPiece = only(working, p) as TrackPiece;
  const qPiece = only(working, q) as TrackPiece;
  const lay = (cell: Cell, pick: { kind: TrackPiece['kind']; rotation: TrackPiece['rotation'] }, replacing: TrackPiece | undefined): void => {
    // Points or a straight that already are what is wanted stay the very same piece.
    if (replacing && replacing.kind === pick.kind && replacing.rotation === pick.rotation) return;
    const id = replacing && replacing.kind === pick.kind ? replacing.id : trackIdAt(working, pick.kind, cell, origin, replacing);
    const piece: TrackPiece = { id, kind: pick.kind, col: cell.col, row: cell.row, rotation: pick.rotation };
    working = { ...working, pieces: replacing ? working.pieces.map((x) => (x === replacing ? piece : x)) : [...working.pieces, piece] };
  };
  lay(j, jPick, only(working, j));
  lay(p, pPick, pPiece);
  lay(q, qPick, qPiece);
  lay(k, kPick, undefined);
  if (working.scenery.some(at(k))) working = { ...working, scenery: working.scenery.filter((s) => !at(k)(s)) };
  return { layout: working, room };
}

/** What keeps the short curve off `k`. Nobody drew the corner, so it never spoils what stands beside it. */
function cornerBlocked(layout: Layout, k: Cell, side: Heading, o: Heading, noCorner: ReadonlySet<string>): OneWayReason | null {
  if (!onBoard(layout, k)) return 'edge';
  if (layout.scenery.some((s) => s.kind !== 'tree' && at(k)(s))) return 'building';
  if (roadOn(layout, k)) return 'road';
  if (stationsOf(layout).some((s) => stationCells(layout, s).some(at(k)))) return 'platform';
  if (layout.pieces.some(at(k)) || noCorner.has(cellKey(k.col, k.row))) return 'track';
  if (underHill(layout, k)) return 'hill';
  // No curve against the end of another line.
  if ([side, o].some((h) => layout.pieces.some((piece) => at(neighbour(k, h))(piece) && allPortsOf(piece).includes(oppositeHeading(h))))) return 'track';
  return null;
}
