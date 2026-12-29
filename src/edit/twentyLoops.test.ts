/**
 * The twenty shaky loops: rings, ovals, rectangles, laps run past their start and loops drawn in two strokes, each
 * drawn as a jittery pointer with one-square wobbles from a seeded generator, then a figure of eight and a scribble.
 */
import { describe, expect, it } from 'vitest';
import { cellCenter, type Cell } from '../track/geometry';
import { headingStep } from '../track/pieces';
import { createRoute, routeStart } from '../track/route';
import { makeLayout } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Heading, Layout } from '../track/types';
import { deadEnds } from '../track/connectivity';
import { canLeaveEditing, checkLayout } from './edit';
import { handCells } from './handLine';
import { previewKindStroke } from './kindPreview';
import { loopCount } from './loopCheck';
import { paintStroke } from './paint';
import { NODE_24_DRAWINGS } from './twentyLoops.fixed';

const SEED = 20261224;

/** mulberry32: a small seeded generator, so a failure can be drawn again. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher-Yates: one draw for each swap. A sort with a random comparator draws as often as the engine's own sort
 * compares, so the same seed drew other loops on another version of Node.
 */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

type Side = { heading: Heading; length: number };
/** A loop as its sides in order, starting partway along the first. */
type Shape = { sides: Side[]; col: number; row: number };

const side = (heading: Heading, length: number): Side => ({ heading, length });
const corner = (a: Heading, b: Heading, steps: number): Side[] => Array.from({ length: steps }, () => [side(a, 1), side(b, 1)]).flat();

/** A `w` by `h` rectangle with staircased corners of `c` steps (0: square corners). */
function rounded(w: number, h: number, c: number): Side[] {
  return [
    side('E', w), ...corner('S', 'E', c),
    side('S', h), ...corner('W', 'S', c),
    side('W', w), ...corner('N', 'W', c),
    side('N', h), ...corner('E', 'N', c),
  ];
}

/** The loop begun in the middle of its top side, standing in the middle of the 16 x 10 table. */
function shape(w: number, h: number, c: number): Shape {
  const [top, ...rest] = rounded(w, h, c) as [Side, ...Side[]];
  const half = Math.floor(w / 2);
  const col = Math.floor((16 - (w + 2 * c)) / 2) + c;
  const row = Math.floor((10 - (h + 2 * c)) / 2);
  return { sides: [side('E', top.length - half), ...rest, side('E', half)], col: col + half, row };
}

const movesOf = (sides: readonly Side[]): Heading[] => sides.flatMap((s) => Array.from({ length: s.length }, () => s.heading));

function cellsOf(start: Cell, moves: readonly Heading[]): Cell[] {
  const cells = [start];
  let at = start;
  for (const move of moves) {
    const { dcol, drow } = headingStep(move);
    at = { col: at.col + dcol, row: at.row + drow };
    cells.push(at);
  }
  return cells;
}

const OUTWARD: Record<Heading, Heading> = { E: 'N', S: 'E', W: 'S', N: 'W' };
const BACK: Record<Heading, Heading> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/**
 * One to three wobbles put into the long straight runs of `moves`: out one square, `k` along, back again, at least
 * two squares from the run's ends (its corners, or the ends of the stroke).
 */
function wobble(moves: readonly Heading[], random: () => number): Heading[] {
  const runs: { from: number; length: number }[] = [];
  for (let i = 0; i < moves.length; ) {
    let j = i;
    while (moves[j] === moves[i]) j += 1;
    if (j - i >= 5) runs.push({ from: i, length: j - i });
    i = j;
  }
  expect(runs.length, 'no side long enough for a wobble').toBeGreaterThan(0);
  const wanted = 1 + Math.floor(random() * 3);
  const jogs: { at: number; k: number }[] = [];
  for (const run of shuffled(runs, random).slice(0, wanted)) {
    const k = 1 + Math.floor(random() * Math.min(3, run.length - 4));
    jogs.push({ at: run.from + 2 + Math.floor(random() * (run.length - 3 - k)), k });
  }
  const out = [...moves];
  for (const { at, k } of jogs.sort((a, b) => b.at - a.at)) {
    const d = out[at] as Heading;
    const s = OUTWARD[d];
    out.splice(at, k, s, ...Array.from({ length: k }, () => d), BACK[s]);
  }
  return out;
}

/** The squares a pointer shaking by `shake` squares draws along `path`, read as the page reads them. */
function pointer(path: readonly Cell[], board: Layout['board'], random: () => number, shake = 0.5): readonly Cell[] {
  const jitter = (): number => (random() - 0.5) * shake;
  const points = [cellCenter((path[0] as Cell).col, (path[0] as Cell).row)];
  for (let i = 1; i < path.length; i += 1) {
    const from = cellCenter((path[i - 1] as Cell).col, (path[i - 1] as Cell).row);
    const to = cellCenter((path[i] as Cell).col, (path[i] as Cell).row);
    for (let k = 1; k <= 4; k += 1) {
      const wob = i === path.length - 1 && k === 4 ? 0 : 1;
      const point = { x: from.x + ((to.x - from.x) * k) / 4 + wob * jitter(), z: from.z + ((to.z - from.z) * k) / 4 + wob * jitter() };
      points.push(point);
    }
  }
  return handCells(points, board, () => false).cells;
}

const table = (cols = 16, rows = 10): Layout => makeLayout([], cols, rows);
const drawn = (layout: Layout, cells: readonly Cell[]): Layout => previewKindStroke(layout, cells, 'track').result.layout;
const track = (layout: Layout): string[] =>
  layout.pieces.map((p) => `${p.col},${p.row} ${p.kind} ${p.kind === 'straight' ? p.rotation % 2 : p.rotation}`).sort();

function expectClosed(layout: Layout, start: Cell, moves: readonly Heading[]): void {
  const ideal = paintStroke(table(), cellsOf(start, moves), 'track').layout;
  expect(track(layout)).toEqual(track(ideal));
  expect(deadEnds(layout)).toEqual([]);
  expect(loopCount(layout)).toBe(1);
  expect(canLeaveEditing(checkLayout(layout))).toBe(true);
}

const RINGS: [number, number, number][] = [[5, 5, 1], [6, 6, 1], [5, 6, 1], [6, 5, 1], [5, 4, 2]];
const OVALS: [number, number, number][] = [[8, 4, 1], [10, 4, 1], [9, 5, 1], [8, 4, 2], [11, 5, 1]];
const RECTANGLES: [number, number, number][] = [[8, 5, 0], [12, 6, 0], [6, 7, 0], [10, 4, 0]];
const PAST: [number, number, number][] = [[8, 5, 0], [9, 6, 0], [10, 4, 1]];
const TWICE: [number, number, number][] = [[10, 6, 0], [12, 5, 0], [9, 7, 0]];

const SINGLES = [
  ...RINGS.map((s, i) => ({ name: `ring ${i + 1}`, s, past: 0 })),
  ...OVALS.map((s, i) => ({ name: `oval ${i + 1}`, s, past: 0 })),
  ...RECTANGLES.map((s, i) => ({ name: `rectangle ${i + 1}`, s, past: 0 })),
  ...PAST.map((s, i) => ({ name: `past its start ${i + 1}`, s, past: i + 1 })),
];

/** One loop drawn in one stroke: wobbled, then let go up to two squares short or run up to three past its start. */
function drawSingle(s: [number, number, number], past: number, random: () => number, shake?: number): { layout: Layout; start: Cell; moves: Heading[] } {
  const { sides, col, row } = shape(...s);
  const moves = movesOf(sides);
  const start = { col, row };
  const short = past > 0 ? 0 : Math.floor(random() * 3);
  const way = past > 0 ? [...moves, ...moves.slice(0, past)] : moves.slice(0, moves.length - short);
  const cells = pointer(cellsOf(start, wobble(way, random)), table().board, random, shake);
  return { layout: drawn(table(), cells), start, moves };
}

describe('twenty shaky loops', () => {
  console.log(`twenty loops SEED ${SEED}`);
  const random = generator(SEED);
  it.each(SINGLES)('$name closes', ({ s, past }) => {
    const { layout, start, moves } = drawSingle(s, past, random);
    expectClosed(layout, start, moves);
  });

  it.each(TWICE.map((s, i) => ({ name: `two strokes ${i + 1}`, s, i })))('$name closes', ({ s, i }) => {
    const { sides, col, row } = shape(...s);
    const moves = movesOf(sides);
    const path = cellsOf({ col, row }, moves);
    // The first stroke stops partway down the far side; the second starts and ends up to two squares off its ends.
    const split = movesOf(sides.slice(0, 2)).length + Math.floor((sides[2] as Side).length / 2);
    const [gapA, gapB] = [[0, 2], [1, 1], [2, 0]][i] as [number, number];
    const first = pointer(cellsOf({ col, row }, wobble(moves.slice(0, split), random)), table().board, random);
    const committed = drawn(table(), first);
    expect(deadEnds(committed)).toHaveLength(2);
    const second = pointer(path.slice(split + gapA, path.length - gapB), table().board, random);
    expectClosed(drawn(committed, second), { col, row }, moves);
  });

  /** Two square lobes crossing at `mid`, drawn from halfway along the first line. */
  const eight = (mid: Cell, arm: number): Cell[] => {
    const line = (heading: Heading, n: number): Heading[] => Array.from({ length: n }, () => heading);
    const moves = [...line('E', 2 * arm), ...line('N', arm), ...line('W', arm), ...line('S', 2 * arm), ...line('W', arm), ...line('N', arm)];
    const half = Math.floor(arm / 2);
    return cellsOf({ col: mid.col - half, row: mid.row }, [...moves.slice(arm - half), ...moves.slice(0, arm - half)]);
  };

  const runs = (layout: Layout): boolean => {
    const start = routeStart(layout);
    if (!start) return false;
    const route = createRoute(layout, defaultSettings(layout), { start });
    return !!route && route.advance(0, 1, defaultSettings(layout), 0, 0).moved > 0;
  };

  // A stroke crossing itself stays a flat pair (the bridge rule only lifts a line drawn across one already there),
  // so the bridged eight is drawn as one lobe first, then the rest across it.
  it('a figure of eight on a big table is bridged and can be driven', () => {
    const big = table(40, 24);
    const cells = eight({ col: 20, row: 12 }, 11);
    const top = cells.findIndex((c) => c.col === 20 && c.row === 1);
    const first = drawn(big, pointer(cells.slice(0, top + 1), big.board, random));
    const layout = drawn(first, pointer(cells.slice(top), big.board, random));
    expect(layout.pieces.some((p) => (p.level ?? 0) > 0)).toBe(true);
    expect(deadEnds(layout)).toEqual([]);
    expect(canLeaveEditing(checkLayout(layout))).toBe(true);
    expect(runs(layout)).toBe(true);
  });

  it('a figure of eight drawn in one go still lets the train move', () => {
    const big = table(40, 24);
    const layout = drawn(big, pointer(eight({ col: 20, row: 12 }, 11), big.board, random));
    expect(deadEnds(layout)).toEqual([]);
    expect(runs(layout)).toBe(true);
  });

  it('a figure of eight on the small table still lets the train move', () => {
    const layout = drawn(table(), pointer(eight({ col: 7, row: 4 }, 3), table().board, random));
    expect(layout.pieces.length).toBeGreaterThan(10);
    expect(runs(layout)).toBe(true);
  });

  it('a scribble still lets the train move', () => {
    const path: Cell[] = [{ col: 7, row: 4 }];
    while (path.length < 60) {
      const at = path[path.length - 1] as Cell;
      const { dcol, drow } = headingStep((['N', 'E', 'S', 'W'] as const)[Math.floor(random() * 4)] as Heading);
      const next = { col: at.col + dcol, row: at.row + drow };
      if (next.col >= 0 && next.row >= 0 && next.col < 16 && next.row < 10) path.push(next);
    }
    const layout = drawn(table(), pointer(path, table().board, random));
    expect(layout.pieces.length).toBeGreaterThan(5);
    expect(runs(layout)).toBe(true);
  });
});

describe('two drawings Node 24 drew', () => {
  it.each(NODE_24_DRAWINGS)('$name closes', ({ start, moves, points }) => {
    const cells = handCells(points.map(([x, z]) => ({ x, z })), table().board, () => false).cells;
    expectClosed(drawn(table(), cells), start, moves);
  });
});

/**
 * Every single-stroke shape drawn from `LOOP_SEEDS` seeds in a row, none left out: a misreading too rare for the
 * twenty above shows here. Measured on these 1700 loops: 19 misread (the shake itself blurring a one-square corner
 * step), 142 when a one-square hook at the end of a side was smoothed away; about 1.5 s here. The ceiling stays well
 * under twice the measured count: a much looser one would let that fault back unseen.
 */
const LOOP_SEEDS = 100;
const MOST_MISREAD = 30;
/** Drawn a few seeds to a test: on a busy Mac all of them in one test ran past its time limit. */
const SEEDS_A_TEST = 5;
const BLOCKS = Array.from({ length: LOOP_SEEDS / SEEDS_A_TEST }, (_, i) => i * SEEDS_A_TEST);

describe('many shaky loops', () => {
  const misread = (first: number, shake: number): number => {
    let count = 0;
    for (let n = first; n < first + SEEDS_A_TEST; n += 1) {
      const random = generator(SEED + n);
      for (const { s, past } of SINGLES) {
        const { layout, start, moves } = drawSingle(s, past, random, shake);
        try {
          expectClosed(layout, start, moves);
        } catch {
          count += 1;
        }
      }
    }
    return count;
  };

  it.each(BLOCKS)('reads every loop right when the pointer does not shake, from seed %i on', (first) => {
    expect(misread(first, 0)).toBe(0);
  });

  describe('when the pointer shakes', () => {
    const counts = new Map<number, number>();
    it.each(BLOCKS)('draws the loops from seed %i on', (first) => {
      counts.set(first, misread(first, 0.5));
    });

    it('misreads few of them', () => {
      expect(counts.size, 'run the whole file: this adds up the tests before it').toBe(BLOCKS.length);
      expect([...counts.values()].reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(MOST_MISREAD);
    });
  });
});
