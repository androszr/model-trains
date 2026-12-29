import { describe, expect, it } from 'vitest';
import { deadEnds } from '../track/connectivity';
import { type Cell, cellCenter } from '../track/geometry';
import { makeLayout } from '../track/testLayouts';
import type { Layout, Point2 } from '../track/types';
import { handCells } from './handLine';
import { previewKindStroke } from './kindPreview';
import { extendStroke, strokeCellAt } from './paint';

const SEED = 20261226;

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

const table = (): Layout => makeLayout([], 40, 24);
const free = (): boolean => false;
const at = (x: number, z: number): Point2 => ({ x, z });
const centre = (col: number, row: number): Point2 => cellCenter(col, row);

/** Points a few to the square along the corners given, each shaken by up to `shake` of a square. */
function sweep(corners: readonly Point2[], shake = 0, random: () => number = () => 0.5): Point2[] {
  const jitter = (): number => (random() - 0.5) * 2 * shake;
  const points: Point2[] = [corners[0] as Point2];
  for (let i = 1; i < corners.length; i += 1) {
    const a = corners[i - 1] as Point2;
    const b = corners[i] as Point2;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 4));
    for (let k = 1; k <= steps; k += 1) points.push(at(a.x + ((b.x - a.x) * k) / steps + jitter(), a.z + ((b.z - a.z) * k) / steps + jitter()));
  }
  return points;
}

/** An unshaken loop with true quarter-circle corners of radius `r`, drawn from the middle of its top side. */
function roundedLoop(r: number, w: number, h: number, left: number, top: number, per = 4): Point2[] {
  const points: Point2[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) * per));
    for (let k = 0; k < n; k += 1) points.push(at(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n));
  };
  const arc = (x: number, z: number, from: number): void => {
    const n = Math.ceil(((r * Math.PI) / 2) * per);
    for (let k = 0; k < n; k += 1) {
      const angle = from + ((Math.PI / 2) * k) / n;
      points.push(at(x + r * Math.cos(angle), z + r * Math.sin(angle)));
    }
  };
  const [right, bottom, middle] = [left + w, top + h, left + w / 2];
  line(middle, top, right - r, top);
  arc(right - r, top + r, -Math.PI / 2);
  line(right, top + r, right, bottom - r);
  arc(right - r, bottom - r, 0);
  line(right - r, bottom, left + r, bottom);
  arc(left + r, bottom - r, Math.PI / 2);
  line(left, bottom - r, left, top + r);
  arc(left + r, top + r, Math.PI);
  line(left + r, top, middle, top);
  points.push(at(middle, top));
  return points;
}

/** The reading the game had before: one square at a time. */
function plain(points: readonly Point2[]): readonly Cell[] {
  let cells: readonly Cell[] = [];
  for (const point of points) {
    const cell = strokeCellAt(point, cells[cells.length - 1], table().board);
    if (cell) cells = extendStroke(cells, cell);
  }
  return cells;
}

const read = (points: readonly Point2[], held: (cell: Cell) => boolean = free): readonly Cell[] => handCells(points, table().board, held).cells;
const rows = (cells: readonly Cell[]): number[] => [...new Set(cells.map((c) => c.row))];

function shapeOf(cells: readonly Cell[]): { curves: number; loose: number } {
  const layout = previewKindStroke(table(), cells, 'track').result.layout;
  return { curves: layout.pieces.filter((p) => p.kind === 'curve').length, loose: deadEnds(layout).length };
}

describe('handCells', () => {
  it('reads 200 slanted, shaken rectangles as four straight sides', () => {
    const random = generator(SEED);
    const spread = (most: number): number => (random() - 0.5) * 2 * most;
    const bad: string[] = [];
    let wiggled = 0;
    for (let n = 0; n < 200; n += 1) {
      const w = 8 + Math.floor(random() * 23);
      const h = 8 + Math.floor(random() * 9);
      const left = 4 + random() * (40 - 8 - w);
      const top = 1.5 + random() * (24 - 3 - h);
      const slantL = spread(2);
      const slantR = spread(2);
      const slantT = spread(0.3);
      const slantB = spread(0.3);
      const a = at(left, top);
      const b = at(left + w, top + slantT);
      const c = at(left + w + slantR, top + slantT + h);
      const d = at(left + slantL, top + slantT + h + slantB);
      const points = sweep([a, b, c, d, a], 0.25, random);
      const read1 = shapeOf(read(points));
      if (read1.curves !== 4 || read1.loose !== 0) bad.push(`${n}: ${JSON.stringify({ a, b, c, d, ...read1 })}`);
      const raw = shapeOf(plain(points));
      if (raw.curves !== 4 || raw.loose !== 0) wiggled += 1;
    }
    expect(bad).toEqual([]);
    expect(wiggled).toBeGreaterThan(100);
  }, 30_000); // heavy sums: past the 5 s default on a busy machine, though never a wrong answer

  it('reads a line drifting over a row boundary as one row', () => {
    const points = sweep([at(3.5, 5.6), at(20.5, 6.4)]);
    expect(rows(plain(points))).toHaveLength(2);
    const { cells, steadied } = handCells(points, table().board, free);
    expect(rows(cells)).toHaveLength(1);
    expect(cells).toHaveLength(18);
    expect(steadied).toBe(true);
  });

  it.each([3, 6, 10, 12, 16])('keeps both rows of a one-square step at column %i', (col) => {
    const points = sweep([centre(1, 5), centre(col, 5), centre(col, 6), centre(18, 6)]);
    const { cells, steadied } = handCells(points, table().board, free);
    expect(rows(cells)).toEqual([5, 6]);
    expect(cells).toEqual(plain(points));
    expect(steadied).toBe(false);
  });

  // The hardest step to see: at the very middle it stands under half a square off the chord of the whole line.
  it('keeps both rows of a step at the very middle of a line', () => {
    const points = sweep([centre(2, 5), centre(10, 5), centre(10, 6), centre(18, 6)]);
    expect(read(points)).toEqual(plain(points));
  });

  // The drift before the hook tilts the fitted line towards it, and it is too near the end for the averages to see.
  it.each(['start', 'end'])('keeps a one-square hook at the %s of a drifting line', (end) => {
    const hooked = [at(2.5, 5.1), at(6.5, 5.5), at(6.5, 6.3)];
    const points = sweep(end === 'end' ? hooked : [...hooked].reverse());
    expect(rows(read(points)).sort()).toEqual([5, 6]);
    expect(read(points)).toEqual(plain(points));
  });

  // A leg often ends on the arc, where the path is as steep as at a step; it goes on turning, so it is no hook.
  it.each([
    [1.5, 7, 7, 2.01, 1.01],
    [1.5, 7, 9.4, 2.6, 1.6],
    [2, 7, 8.2, 2.6, 1.6],
    [2, 10, 7, 2.01, 1.01],
  ])('reads a smooth loop with corners of radius %s (%s by %s) with no kink', (r, w, h, left, top) => {
    expect(shapeOf(read(roundedLoop(r, w, h, left, top)))).toEqual({ curves: 4, loose: 0 });
  });

  // Begun on an arc, a leg ends where only the path past it tells the bend from a step.
  it('reads a smooth loop begun partway round a corner with no kink', () => {
    const loop = roundedLoop(2, 7, 7, 2.01, 1.01, 8).slice(0, -1);
    const points = [...loop.slice(102), ...loop.slice(0, 103)];
    expect(shapeOf(read(points))).toEqual({ curves: 4, loose: 0 });
  });

  // Straight, just under `MAX_SLOPE`; and bowed, so the reading finds a corner in it and has to take it out again.
  it.each([
    ['straight', [at(3.5, 4.4), at(11.5, 6.7)]],
    ['bowed', [at(3.5, 4.4), at(9, 4.6), at(15.5, 6.4)]],
  ])('still reads a %s drift as one row', (_name, corners) => {
    const points = sweep(corners);
    expect(rows(plain(points)).length).toBeGreaterThan(1);
    expect(rows(read(points))).toHaveLength(1);
  });

  it('leaves a one-square jog that comes back for the kind rules', () => {
    const points = sweep([centre(2, 5), centre(8, 5), centre(8, 4), centre(10, 4), centre(10, 5), centre(18, 5)]);
    expect(read(points)).toEqual(plain(points));
    expect(rows(read(points))).toEqual([5, 4]);
  });

  it('leaves a staircase diagonal as drawn', () => {
    const corners = [centre(2, 2)];
    for (let i = 0; i < 6; i += 1) corners.push(centre(3 + i, 2 + i), centre(3 + i, 3 + i));
    const points = sweep(corners);
    expect(read(points)).toEqual(plain(points));
  });

  it('shortens a line dragged back along itself, drifting or not', () => {
    const cells = read(sweep([at(3.5, 5.8), at(20.5, 6.2), at(12.5, 6.1)]));
    expect(rows(cells)).toHaveLength(1);
    expect(cells[0]?.col).toBe(3);
    expect(cells[cells.length - 1]?.col).toBe(12);
    expect(cells).toHaveLength(10);
  });

  it('still reaches standing track on the next row at either end', () => {
    const points = sweep([at(3.5, 5.6), at(20.5, 6.2)]);
    const held = (col: number, row: number) => (cell: Cell): boolean => cell.col === col && cell.row === row;
    expect(rows(read(points))).toEqual([5]);
    expect(rows(read(points, held(20, 6)))).toEqual([6]);
    expect(rows(read(points, held(3, 5)))).toEqual([5]);
    const both = read(points, (cell) => cell.col === 3 || cell.col === 20);
    expect(both).toEqual(plain(points));
  });

  it('shortens a line dragged back a little to one side, over a square edge', () => {
    const cells = read(sweep([at(3.5, 5.9), at(20.5, 5.9), at(12.5, 6.2)]));
    expect(rows(cells)).toHaveLength(1);
    expect(cells).toHaveLength(10);
  });

  it('never moves a join to standing track to close a loop', () => {
    const standing = new Set(['5,5', '6,5', '7,5', '8,5', '9,5', '10,5', '8,7', '8,8', '8,9']);
    const points = sweep([at(10.5, 5.5), at(18.5, 5.5), at(18.5, 3.5), at(8.5, 3.5), at(8.5, 7.5)]);
    const cells = read(points, (c) => standing.has(`${c.col},${c.row}`));
    expect(cells).toEqual(plain(points));
    expect(cells[0]).toEqual({ col: 10, row: 5 });
    expect(cells[cells.length - 1]).toEqual({ col: 8, row: 7 });
  });

  it('does not close a loop across standing track', () => {
    const corners = [centre(6, 4), centre(14, 4), centre(14, 12), centre(6, 12), centre(6, 7)];
    const points = sweep(corners);
    for (const standing of [
      (c: Cell) => c.row === 6 && c.col >= 2 && c.col <= 8,
      (c: Cell) => c.col === 6 && c.row === 6,
    ]) {
      const cells = read(points, standing);
      expect(cells).toEqual(plain(points));
      expect(cells[cells.length - 1]).toEqual({ col: 6, row: 7 });
    }
    // With nothing in the way the same stroke does close.
    expect(read(points).at(-1)).toEqual({ col: 6, row: 4 });
    // And the same turned on its side, against a line on column 5.
    const turned = sweep([centre(4, 5), centre(4, 13), centre(12, 13), centre(12, 5), centre(7, 5)]);
    expect(read(turned, (c) => c.col === 5 && c.row >= 2 && c.row <= 8)).toEqual(plain(turned));
  });

  it('does not pull a line drawn beside standing track onto it', () => {
    const standing = (c: Cell): boolean => c.row === 6 && c.col >= 3 && c.col <= 8;
    const ends = [at(3.5, 5.55), at(20.5, 6.6)];
    for (const points of [sweep(ends), ends]) {
      // On empty grass the same line is one row, the one the standing track is on.
      expect(rows(read(points))).toEqual([6]);
      const cells = read(points, standing);
      expect(cells).toEqual(plain(points));
      expect(cells.some(standing)).toBe(false);
    }
    // And the same turned on its side.
    const turned = sweep([at(5.55, 3.5), at(6.6, 20.5)]);
    expect(read(turned, (c) => c.col === 6 && c.row >= 3 && c.row <= 8)).toEqual(plain(turned));
  });

  it('still reads a drifting line as straight where it crosses standing track', () => {
    const points = sweep([at(3.5, 5.55), at(20.5, 6.6)]);
    expect(rows(read(points, (c) => c.col === 6 || c.col === 7))).toEqual([6]);
  });

  it('reads a drifting line the same after the hand rests at its end', () => {
    const points = sweep([at(3.5, 5.2), at(20.5, 6.2)]);
    expect(rows(read(points))).toEqual([5]);
    const random = generator(SEED);
    for (let i = 0; i < 60; i += 1) points.push(at(20.5 + (random() - 0.5) * 0.3, 6.2 + (random() - 0.5) * 0.3));
    expect(rows(read(points))).toEqual([5]);
  });

  it('does not throw on fewer than three points or points off the table', () => {
    expect(read([])).toEqual([]);
    expect(read([centre(2, 2)])).toEqual([{ col: 2, row: 2 }]);
    expect(read([centre(2, 2), centre(3, 2)])).toEqual([{ col: 2, row: 2 }, { col: 3, row: 2 }]);
    expect(read([at(-4, -4), at(99, 99)])).toEqual([]);
    expect(read([at(-4, 2), centre(2, 2), at(99, 2), centre(9, 2)])).toHaveLength(8);
  });
});
