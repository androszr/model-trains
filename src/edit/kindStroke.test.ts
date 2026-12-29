import { describe, expect, it } from 'vitest';
import type { Cell } from '../track/geometry';
import { makeLayout } from '../track/testLayouts';
import type { Heading, Layout, Rotation, TrackPiece } from '../track/types';
import { headingStep } from '../track/pieces';
import { joinEnds, kindStroke, straighten, trimOvershoot } from './kindStroke';
import { paintStroke, stepHeading } from './paint';

const walk = (col: number, row: number, moves: string): Cell[] => {
  const cells = [{ col, row }];
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    cells.push({ col, row });
  }
  return cells;
};
const moves = (cells: readonly Cell[]): string => cells.slice(1).map((c, i) => stepHeading(cells[i] as Cell, c)).join('');
const table = (pieces: TrackPiece[] = []): Layout => makeLayout(pieces, 16, 12);
const straight = (n: number, col: number, row: number, rotation: Rotation = 0): TrackPiece => ({ id: `s-${n}`, kind: 'straight', col, row, rotation });

describe('straighten', () => {
  it.each([1, 2, 3])('takes out a wobble %i squares long, either side', (k) => {
    for (const [out, back] of [['N', 'S'], ['S', 'N']] as const) {
      const cells = walk(1, 5, `EE${out}${'E'.repeat(k)}${back}EE`);
      const found = straighten(cells, table(), false);
      expect(found.straightened).toBe(1);
      expect(moves(found.cells)).toBe('E'.repeat(4 + k));
    }
  });

  it.each([
    ['a wobble four squares long', 'EENEEEESEE'],
    ['a detour two squares deep', 'EENNESSEE'],
    ['a corner', 'EEESSS'],
    ['a staircase', 'ENENENE'],
  ])('leaves %s alone', (_name, way) => {
    const cells = walk(1, 8, way);
    expect(straighten(cells, table(), false)).toEqual({ cells, straightened: 0 });
  });

  it('keeps a wobble that goes round track already there, or would run onto it', () => {
    const cells = walk(1, 5, 'EENEESEE');
    expect(straighten(cells, table([straight(1, 4, 4)]), false).straightened).toBe(0);
    expect(straighten(cells, table([straight(1, 4, 5)]), false).straightened).toBe(0);
  });

  it('keeps a detour round the hill', () => {
    const hill = { id: 'h', footprint: { col: 4, row: 5, cols: 3, rows: 3 }, height: 1, tunnel: { pieceIds: [] } };
    const start = { ...table(), hill } as unknown as Layout;
    const cells = walk(1, 5, 'EENEEESEE');
    expect(straighten(cells, start, false)).toEqual({ cells, straightened: 0 });
  });

  it('keeps a detour round a road running along the row', () => {
    const start: Layout = { ...table(), road: [4, 5].map((col, i) => ({ id: `r-${i}`, kind: 'straight' as const, col, row: 5, rotation: 0 as const })) };
    const cells = walk(1, 5, 'EENEEESEE');
    expect(straighten(cells, start, false)).toEqual({ cells, straightened: 0 });
  });

  it('keeps a detour round an earlier part of the same line', () => {
    const cells = walk(4, 5, 'SSWWNNENEESEEE');
    expect(straighten(cells, table(), false)).toEqual({ cells, straightened: 0 });
    expect(paintStroke(table(), kindStroke(table(), cells).cells, 'track').refused).toEqual([]);
  });

  it('keeps a detour round the end of a platform', () => {
    const cells = walk(1, 5, 'EENEESEE');
    const start = table([4, 5, 6].map((col) => straight(col, col, 6)));
    start.structures = [{ id: 'station-1', kind: 'station', name: 'A', pieceIds: ['s-4', 's-5', 's-6'], side: 'N' }];
    expect(straighten(cells, start, false)).toEqual({ cells, straightened: 0 });
  });

  it('matches across the seam of a closed stroke', () => {
    // A rectangle begun in the middle of a wobble on its top side.
    const loop = walk(3, 2, 'EEENESEEESSSSWWWWWWWWWNNNNEE');
    const turned = [...loop.slice(4), ...loop.slice(1, 5)];
    const found = straighten(turned, table(), true);
    expect(found.straightened).toBe(1);
    expect(found.cells[0]).toEqual(found.cells[found.cells.length - 1]);
    expect(found.cells.every((c) => c.row >= 2)).toBe(true);
  });
});

describe('trimOvershoot', () => {
  it('cuts a lap that runs past its start', () => {
    const cells = walk(3, 2, 'EEESSSWWWWNNNEEE');
    const found = trimOvershoot(cells, table());
    expect(found[0]).toEqual(found[found.length - 1]);
    expect(found).toHaveLength(15);
  });

  it('leaves a figure of eight and a plain line as they are', () => {
    const eight = walk(4, 4, 'EEESSSWWWNNNWWWNNNEEESSS');
    expect(trimOvershoot(eight, table())).toBe(eight);
    const line = walk(1, 1, 'EEEEEE');
    expect(trimOvershoot(line, table())).toBe(line);
  });

  it('keeps the lead of a line drawn on from a loose end, so it stays joined', () => {
    const start = table([straight(1, 3, 6), straight(2, 4, 6)]);
    const cells = walk(4, 6, 'EEEEEENNNNWWWWSSSSSS');
    expect(trimOvershoot(cells, start)).toBe(cells);
    const found = kindStroke(start, cells).cells;
    expect(found).toContainEqual({ col: 5, row: 6 });
    const built = paintStroke(start, found, 'track').layout;
    expect(built.pieces.some((p) => p.col === 5 && p.row === 6)).toBe(true);
  });

  it('still trims a ring begun beside a loose end when only its tail is cut', () => {
    const start = table([1, 2, 3, 4].map((col) => straight(col, col, 6)));
    const cells = walk(5, 6, 'EEEEENNNNWWWWWSSSSEEE');
    const found = kindStroke(start, cells);
    expect(found.cells).toEqual(cells.slice(0, -3));
    expect(found.cells[0]).toEqual(found.cells[found.cells.length - 1]);
    expect(found.joined).toBe(0);
  });

  it.each([
    ['next to a loose end', 5],
    ['on track', 4],
  ])('does not cut a lead that starts %s', (_name, col) => {
    const start = table([straight(1, 3, 6), straight(2, 4, 6)]);
    const cells = walk(col, 6, `${'E'.repeat(10 - col)}NNNNWWWWSSSSSS`);
    expect(trimOvershoot(cells, start)).toBe(cells);
  });
});

describe('joinEnds', () => {
  const loop = (short: number): Cell[] => walk(5, 2, 'EEESSSWWWWWWNNNEEE'.slice(0, 18 - short));

  it('closes a gap of two squares on its own start', () => {
    const found = joinEnds(loop(3), table());
    expect(found.joined).toBe(3);
    expect(found.cells[found.cells.length - 1]).toEqual(found.cells[0]);
  });

  it('leaves a gap four squares away', () => {
    const cells = loop(4);
    expect(joinEnds(cells, table())).toEqual({ cells, joined: 0 });
  });

  it('will not close a stroke of seven squares on itself', () => {
    const cells = walk(2, 2, 'EESSWW');
    expect(joinEnds(cells, table())).toEqual({ cells, joined: 0 });
  });

  it('joins a loose end of another line, at either end of the stroke', () => {
    const start = table([straight(1, 1, 3), straight(2, 2, 3)]);
    const toward = walk(9, 3, 'WWWW');
    expect(joinEnds(toward, start).cells.at(-1)).toEqual({ col: 2, row: 3 });
    const away = walk(5, 3, 'EEEE');
    expect(joinEnds(away, start).cells[0]).toEqual({ col: 2, row: 3 });
  });

  it('leaves an end that already stands on track', () => {
    const cells = walk(2, 3, 'EEEE');
    expect(joinEnds(cells, table([straight(1, 2, 3)])).joined).toBe(0);
  });

  it('does not bend on a road, but goes straight across one', () => {
    const road = (col: number, rows: number[]) => rows.map((row) => ({ id: `r-${row}`, kind: 'straight' as const, col, row, rotation: 1 as const }));
    const line = [straight(1, 1, 3), straight(2, 2, 3), straight(3, 3, 3)];
    const cells = walk(9, 4, 'WWWW');
    const bend = joinEnds(cells, { ...table(line), road: road(3, [4, 5]) });
    expect(moves(bend.cells)).toBe('WWWWNWW');
    const across = joinEnds(cells, { ...table(line), road: road(4, [2, 3, 4, 5]) });
    expect(across.joined).toBe(3);
  });

  it('does not turn a loose end that stands on a road', () => {
    const start: Layout = { ...table([straight(1, 1, 3), straight(2, 2, 3)]), road: [{ id: 'r-1', kind: 'straight', col: 2, row: 3, rotation: 1 }] };
    const cells = walk(2, 9, 'NNNN');
    expect(joinEnds(cells, start)).toEqual({ cells, joined: 0 });
  });

  it('goes round a platform', () => {
    const start = table([straight(1, 4, 3), straight(2, 5, 3), straight(3, 6, 3), straight(6, 7, 3), straight(7, 8, 3), straight(4, 8, 4), straight(5, 9, 4)]);
    start.structures = [{ id: 'station-1', kind: 'station', name: 'A', pieceIds: ['s-1', 's-2', 's-3'], side: 'S' }];
    const found = joinEnds(walk(6, 9, 'NNNN'), start);
    expect(found.joined).toBe(3);
    expect(found.cells).not.toContainEqual({ col: 6, row: 4 });
  });

  it('never routes back the way the line came', () => {
    const start = table([straight(1, 6, 3)]);
    // Drawn eastward past the piece's row, ending just beyond it: the only way back reverses.
    const cells = walk(3, 3, 'NEEEESE');
    const found = joinEnds(cells, start);
    for (let i = 1; i + 1 < found.cells.length; i++) expect(found.cells[i + 1]).not.toEqual(found.cells[i - 1]);
  });
});

describe('kindStroke', () => {
  it('returns the input for under four squares', () => {
    const cells = walk(1, 1, 'EE');
    expect(kindStroke(table(), cells).cells).toBe(cells);
  });

  it('tidies a wobbly loop let go short', () => {
    const cells = walk(3, 2, 'EENEESEESSSSWWWWWWWNN');
    const found = kindStroke(table(), cells);
    expect(found.straightened).toBe(1);
    expect(found.joined).toBe(3);
    expect(found.cells[0]).toEqual(found.cells[found.cells.length - 1]);
    expect(found.cells.every((c) => c.row >= 2)).toBe(true);
  });
});
