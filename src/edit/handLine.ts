/**
 * The pointer's path read as squares, judged as a whole: a long, nearly straight sweep is one straight row or column,
 * even where the hand or the slanted view drifts it over a square's edge. A bend or a sharp step stays as drawn.
 * Pure: board points in, squares out; no rendering types, no DOM, no randomness.
 */
import { CELL_SIZE } from '../track/constants';
import { type Cell, cellAt } from '../track/geometry';
import type { Layout, Point2 } from '../track/types';
import { EDGE_MARGIN, extendStroke, strokeCellAt } from './paint';

/** All in squares. How far the path may leave a leg's straight chord before it has a corner there. */
export const BEND = 0.45;
/** The shortest leg that is read as one line. */
export const MIN_LEG = 2.5;
/** The steepest drift, across over along, a line may have. */
export const MAX_SLOPE = 0.3;
/** The most a line may drift across, however long it is. */
export const MAX_DRIFT = 3;
/** Neighbouring legs on one axis whose medians are closer than this are one line; a jump of this much is a step. */
export const SAME_LINE = 0.7;
/** How far to each side of a point the path is averaged to tell a step from a shake. */
const STEP_REACH = 1.25;
/** How near an end, along the leg, a step of `SAME_LINE` across is a hook: a drift of `MAX_SLOPE` moves under a quarter of that there. */
const HOOK_ALONG = 0.5;
/** A hook is a step, not a bend: past the end the path runs level this far along, staying within `HOOK_TILT` across. */
const HOOK_LEVEL = 0.4;
const HOOK_TILT = 0.55;
/** The stretch of a line that counts once when its median is taken, however many points a hand left on it. */
const STRETCH = 0.25;
/** How far apart the lines of a loop's first and last leg may be for the last to take the first's. */
const CLOSING_LINE = 1.5;

/** A point in squares, `[x, z]`, so a leg's axis is an index. */
type At = readonly [number, number];

interface Leg {
  from: number;
  to: number;
  /** 0: a row (runs along x), 1: a column (runs along z); `null`: read as drawn. */
  along: 0 | 1 | null;
  /** The row's z or the column's x: the median as drawn until `shareLines`, a square's centre after it. */
  line: number;
}

const other = (axis: 0 | 1): 0 | 1 => (axis === 0 ? 1 : 0);
const centre = (value: number): number => Math.floor(value) + 0.5;

function segmentDistance(p: At, a: At, b: At): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = dx * dx + dz * dz;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

/** The indices of the path's ends and corners, in order: the farthest point from each chord splits it again. */
function corners(path: readonly At[]): number[] {
  const found = new Set([0, path.length - 1]);
  const stack: [number, number][] = [[0, path.length - 1]];
  for (let span = stack.pop(); span; span = stack.pop()) {
    const [from, to] = span;
    let far = -1;
    let most = BEND;
    for (let i = from + 1; i < to; i += 1) {
      const d = segmentDistance(path[i] as At, path[from] as At, path[to] as At);
      if (d > most) {
        far = i;
        most = d;
      }
    }
    if (far < 0) continue;
    found.add(far);
    stack.push([from, far], [far, to]);
  }
  return [...found].sort((a, b) => a - b);
}

interface Fit {
  along: 0 | 1;
  /** The farthest any point stands from the straight line fitted through them all. */
  off: number;
}

/** The line the points read as, when they are one straight line, else `null`. Its drift is fitted, so a shake is not a slope. */
function fit(points: readonly At[]): Fit | null {
  const range = ([0, 1] as const).map((axis) => {
    let low = Infinity;
    let high = -Infinity;
    for (const p of points) {
      low = Math.min(low, p[axis]);
      high = Math.max(high, p[axis]);
    }
    return high - low;
  }) as [number, number];
  const along = range[0] >= range[1] ? 0 : 1;
  const across = other(along);
  if (range[along] < MIN_LEG || range[across] > MAX_DRIFT) return null;
  const mean = (axis: 0 | 1): number => points.reduce((sum, p) => sum + p[axis], 0) / points.length;
  const [u, v] = [mean(along), mean(across)];
  let over = 0;
  let spread = 0;
  for (const p of points) {
    over += (p[along] - u) * (p[across] - v);
    spread += (p[along] - u) ** 2;
  }
  const slope = over / spread;
  if (Math.abs(slope) > MAX_SLOPE) return null;
  return { along, off: points.reduce((most, p) => Math.max(most, Math.abs(p[across] - v - slope * (p[along] - u))), 0) };
}

/** Whether the path jumps across `along` near point `k`: the averages just before and just after it are apart. */
function stepsAt(path: readonly At[], from: number, k: number, to: number, along: 0 | 1): boolean {
  const at = path[k] as At;
  const across = other(along);
  const mean = (i: number, step: 1 | -1, last: number): number | null => {
    let sum = 0;
    let n = 0;
    for (; (last - i) * step >= 0; i += step) {
      const p = path[i] as At;
      if (Math.hypot(p[0] - at[0], p[1] - at[1]) > STEP_REACH) break;
      sum += p[across];
      n += 1;
    }
    return n ? sum / n : null;
  };
  const before = mean(k, -1, from);
  const after = mean(k + 1, 1, to);
  return before !== null && after !== null && Math.abs(after - before) >= SAME_LINE;
}

/** Whether the path past `end`, away from the leg, runs on along `along`; a stroke that stops there counts too. */
function levelPast(path: readonly At[], end: number, away: 1 | -1, along: 0 | 1): boolean {
  const e = path[end] as At;
  const across = other(along);
  for (let i = end + away; i >= 0 && i < path.length; i += away) {
    const p = path[i] as At;
    if (Math.abs(p[across] - e[across]) > HOOK_TILT) return false;
    if (Math.abs(p[along] - e[along]) >= HOOK_LEVEL) break;
  }
  return true;
}

/**
 * Whether the path, walked from `end` towards `stop`, is `SAME_LINE` across from `end` while still near it along
 * `along`, and does not go on turning past `end`: a rounded corner is as steep there but keeps bending.
 */
function hookAt(path: readonly At[], end: number, stop: number, dir: 1 | -1, along: 0 | 1): boolean {
  const e = path[end] as At;
  const across = other(along);
  for (let i = end + dir; (stop - i) * dir >= 0; i += dir) {
    const p = path[i] as At;
    if (Math.abs(p[along] - e[along]) > HOOK_ALONG) return false;
    if (Math.abs(p[across] - e[across]) >= SAME_LINE) return levelPast(path, end, dir === 1 ? -1 : 1, along);
  }
  return false;
}

/**
 * Whether the corner at `b` is only a shake or a drift: `a` to `c` is one line that goes on the same way, with no
 * step in it and no hook at an end. A hook is a step so near an end that the fitted line takes it for slope and the
 * averages do not see it.
 */
function noCorner(path: readonly At[], a: number, b: number, c: number): boolean {
  const line = fit(path.slice(a, c + 1));
  if (!line || line.off >= SAME_LINE) return false;
  const along = line.along;
  if (hookAt(path, a, c, 1, along) || hookAt(path, c, a, -1, along)) return false;
  const [first, middle, last] = [a, b, c].map((i) => (path[i] as At)[along]) as [number, number, number];
  // A line turned back on itself keeps its turn, or dragging back would not shorten it.
  if (middle < Math.min(first, last) - BEND || middle > Math.max(first, last) + BEND) return false;
  for (let k = a + 1; k < c - 1; k += 1) if (stepsAt(path, a, k, c, along)) return false;
  return true;
}

/**
 * The unsnapped median of a leg across the way it runs, by length of line: a hand resting in one place leaves many
 * points on it and counts no more than one passing by.
 */
function medianLine(points: readonly At[], along: 0 | 1): number {
  const stretches = new Map<number, { sum: number; n: number }>();
  for (const point of points) {
    const key = Math.floor(point[along] / STRETCH);
    const stretch = stretches.get(key) ?? { sum: 0, n: 0 };
    stretches.set(key, { sum: stretch.sum + point[other(along)], n: stretch.n + 1 });
  }
  const values = [...stretches.values()].map(({ sum, n }) => sum / n).sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? (values[mid] as number) : ((values[mid - 1] as number) + (values[mid] as number)) / 2;
}

function legsOf(path: readonly At[]): Leg[] {
  const at = corners(path);
  for (let dropped = true; dropped; ) {
    dropped = false;
    for (let i = 1; i < at.length - 1; i += 1) {
      if (!noCorner(path, at[i - 1] as number, at[i] as number, at[i + 1] as number)) continue;
      at.splice(i, 1);
      i -= 1;
      dropped = true;
    }
  }
  return at.slice(1).map((to, i) => {
    const from = at[i] as number;
    const points = path.slice(from, to + 1);
    const along = fit(points)?.along ?? null;
    return { from, to, along, line: along === null ? 0 : medianLine(points, along) };
  });
}

/**
 * Neighbouring legs that are one line, split by a shake or turned back on itself, get that line from all their
 * points; then every line is put on its square's centre.
 */
function shareLines(path: readonly At[], legs: Leg[]): Leg[][] {
  const groups: Leg[][] = [];
  let previous: Leg | undefined;
  for (const leg of legs) {
    const group = groups[groups.length - 1];
    if (group && previous && leg.along !== null && previous.along === leg.along && Math.abs(previous.line - leg.line) < SAME_LINE) group.push(leg);
    else groups.push([leg]);
    previous = leg;
  }
  for (const group of groups) {
    const first = group[0] as Leg;
    if (first.along === null) continue;
    const line = centre(medianLine(path.slice(first.from, (group[group.length - 1] as Leg).to + 1), first.along));
    for (const leg of group) leg.line = line;
  }
  return groups;
}

/** An end drawn from or to standing track keeps that square's row or column, so the join is not moved. */
function holdEnds(path: readonly At[], groups: Leg[][], held: (point: At) => boolean): { start: boolean; end: boolean } {
  const ends = [
    { point: path[0] as At, group: groups[0] as Leg[] },
    { point: path[path.length - 1] as At, group: groups[groups.length - 1] as Leg[] },
  ];
  const [start, end] = ends.map(({ point }) => held(point)) as [boolean, boolean];
  const wanted = new Map<Leg[], Set<number>>();
  ends.forEach(({ point, group }, i) => {
    const along = (group[0] as Leg).along;
    if (along === null || ![start, end][i]) return;
    wanted.set(group, (wanted.get(group) ?? new Set()).add(centre(point[other(along)])));
  });
  for (const [group, lines] of wanted) {
    for (const leg of group) {
      if (lines.size > 1) leg.along = null;
      else leg.line = [...lines][0] as number;
    }
  }
  return { start, end };
}

/** Whether the leg's line lies on standing track at a place where the pointer went by beside that track, not over it. */
function mergesOnto(path: readonly At[], leg: Leg, held: (point: At) => boolean): boolean {
  if (leg.along === null) return false;
  const across = other(leg.along);
  for (let i = leg.from; i < leg.to; i += 1) {
    const a = path[i] as At;
    const b = path[i + 1] as At;
    // A fast hand leaves its points squares apart: look at every bit of the way between them.
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STRETCH));
    for (let k = 0; k <= steps; k += 1) {
      const point: At = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      if (Math.abs(point[across] - leg.line) > 0.5 + EDGE_MARGIN && !held(point) && held(onLine(point, leg))) return true;
    }
  }
  return false;
}

/** A line drawn beside standing track is not pulled onto it: such a line is read as drawn. */
function keepBeside(path: readonly At[], groups: Leg[][], held: (point: At) => boolean): void {
  for (const group of groups) {
    if (group.some((leg) => mergesOnto(path, leg, held))) for (const leg of group) leg.along = null;
  }
}

const onLine = (point: At, leg: Leg): At => (leg.along === 0 ? [point[0], leg.line] : [leg.line, point[1]]);
/** Where a row and a column cross. */
const crossing = (a: Leg, b: Leg): At => (a.along === 0 ? [b.line, a.line] : [a.line, b.line]);
const meet = (a: Leg | undefined, b: Leg | undefined): boolean => !!a && !!b && a.along !== null && b.along !== null && a.along !== b.along;

/** A bit left over where a shake split a corner: between a row and a column, and never far from both. */
function isScrap(path: readonly At[], before: Leg | undefined, leg: Leg, after: Leg | undefined): boolean {
  if (leg.along !== null || !meet(before, after)) return false;
  return path.slice(leg.from, leg.to + 1).every((point) => [before as Leg, after as Leg].some((side) => Math.abs(point[other(side.along as 0 | 1)] - side.line) < SAME_LINE));
}

/**
 * The path redrawn: each straight leg on its line, its corners where the lines cross, every other leg as drawn.
 * `open` leaves the two ends where they were drawn; `closed`, when they are near enough, brings them round into a loop.
 */
function tidied(path: readonly At[], held: (point: At) => boolean): { open: At[]; closed: At[] | null } {
  const all = legsOf(path);
  const groups = shareLines(path, all);
  const ends = holdEnds(path, groups, held);
  keepBeside(path, groups, held);
  const legs = all.filter((leg, i) => !isScrap(path, all[i - 1], leg, all[i + 1]));
  const first = legs[0] as Leg;
  const last = legs[legs.length - 1] as Leg;
  const start = path[0] as At;
  const finish = path[path.length - 1] as At;
  const open = drawn(path, legs);
  // A loop's start is a corner or the middle of a side like any other. An end on standing track is never moved for it.
  if (first !== last && !ends.start && !ends.end && Math.hypot(finish[0] - start[0], finish[1] - start[1]) <= MAX_DRIFT) {
    if (meet(last, first)) return { open, closed: drawn(path, legs, crossing(last, first)) };
    else if (first.along !== null && last.along === first.along) {
      const axis = first.along;
      const sameWay = Math.sign((path[first.to] as At)[axis] - start[axis]) === Math.sign(finish[axis] - (path[last.from] as At)[axis]);
      if (sameWay && Math.abs(first.line - last.line) < CLOSING_LINE) return { open, closed: drawn(path, [...legs.slice(0, -1), { ...last, line: first.line }]) };
    }
  }
  return { open, closed: null };
}

/** The points of the legs on their lines; with `loop`, the first leg starts and the last ends there. */
function drawn(path: readonly At[], legs: readonly Leg[], loop?: At): At[] {
  const out: At[] = [];
  legs.forEach((leg, i) => {
    const before = legs[i - 1];
    const after = legs[i + 1];
    const along = leg.along;
    if (along === null) {
      // A corner shared with a straight leg is that leg's to place.
      const from = before && before.along !== null ? leg.from + 1 : leg.from;
      const to = after && after.along !== null ? leg.to - 1 : leg.to;
      for (let j = from; j <= to; j += 1) out.push(path[j] as At);
      return;
    }
    const begin = meet(before, leg) ? crossing(before as Leg, leg) : !before && loop ? loop : onLine(path[leg.from] as At, leg);
    const end = meet(leg, after) ? crossing(leg, after as Leg) : !after && loop ? loop : onLine(path[leg.to] as At, leg);
    const low = Math.min(begin[along], end[along]);
    const high = Math.max(begin[along], end[along]);
    out.push(begin);
    for (let j = leg.from + 1; j < leg.to; j += 1) {
      const point = path[j] as At;
      const run = Math.max(low, Math.min(high, point[along]));
      out.push(onLine(along === 0 ? [run, point[1]] : [point[0], run], leg));
    }
    out.push(end);
  });
  return out;
}

/** The squares a path passes over, read one point at a time. */
function walk(points: readonly Point2[], board: Layout['board']): Cell[] {
  let cells: readonly Cell[] = [];
  for (const point of points) {
    const cell = strokeCellAt(point, cells[cells.length - 1], board);
    if (cell) cells = extendStroke(cells, cell);
  }
  return [...cells];
}

/**
 * The squares of the stroke the pointer drew through `points` (board points, in order; those off the table are
 * skipped). `held` says where standing track is. `steadied` is true when the reading differs from the plain
 * square-by-square one. The whole path is read every time: feed it the points, never the squares it gave.
 */
export function handCells(points: readonly Point2[], board: Layout['board'], held: (cell: Cell) => boolean): { cells: readonly Cell[]; steadied: boolean } {
  const onTable = points.filter((point) => cellAt(point, board));
  const plain = walk(onTable, board);
  if (onTable.length < 2) return { cells: plain, steadied: false };
  const path = onTable.map((p): At => [p.x / CELL_SIZE, p.z / CELL_SIZE]);
  const heldAt = ([x, z]: At): boolean => held({ col: Math.floor(x), row: Math.floor(z) });
  const { open, closed } = tidied(path, heldAt);
  const read = (way: readonly At[]): Cell[] => walk(way.map(([x, z]) => ({ x: x * CELL_SIZE, z: z * CELL_SIZE })), board);
  let cells = read(open);
  if (closed) {
    // Closing the loop may not take the line onto standing track it was never drawn over: the kind rules judge that.
    const passed = new Set(cells.map((c) => `${c.col},${c.row}`));
    const looped = read(closed);
    if (!looped.some((c) => held(c) && !passed.has(`${c.col},${c.row}`))) cells = looped;
  }
  const steadied = cells.length !== plain.length || cells.some((c, i) => c.col !== plain[i]?.col || c.row !== plain[i]?.row);
  return { cells, steadied };
}
