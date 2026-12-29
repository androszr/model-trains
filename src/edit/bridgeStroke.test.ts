import { describe, expect, it } from 'vitest';
import type { Cell } from '../track/geometry';
import { endLevels } from '../track/grade';
import { bridgesOf, roadBridgeDeckIds } from '../track/bridges';
import { bridgeEight, makeLayout, must, roadOverRoad } from '../track/testLayouts';
import type { Layout, RoadPiece, TrackPiece } from '../track/types';
import { bridgeRuns, bridgeStroke, deckSquares } from './bridgeStroke';
import { canLeaveEditing, checkLayout, type Layer } from './edit';
import { extendStroke, paintStroke } from './paint';
import { bridgeShortNote } from './slope';

const stroke = (cells: Cell[]): readonly Cell[] => cells.reduce<readonly Cell[]>((so, c) => extendStroke(so, c), []);
const column = (col: number, from: number, to: number): Cell[] => {
  const step = Math.sign(to - from);
  return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => ({ col, row: from + i * step }));
};
const rowOf = (row: number, from: number, to: number): Cell[] => {
  const step = Math.sign(to - from);
  return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => ({ col: from + i * step, row }));
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

/** The figure-of-eight without its upper line: row 11's ground line and the loose curves at (11, 0) and (11, 22). */
const eightGap = (): Layout => {
  const eight = bridgeEight();
  return { ...eight, pieces: eight.pieces.filter((p) => !p.id.startsWith('b8-up-')) };
};
/** The road eight without its upper road. */
const roadGap = (): Layout => {
  const eight = roadOverRoad();
  return { ...eight, road: (eight.road ?? []).filter((p) => !p.id.startsWith('rr-up-')) };
};

const at = (layout: Layout, cell: Cell, layer: Layer = 'track'): (TrackPiece | RoadPiece)[] =>
  (layer === 'road' ? (layout.road ?? []) : layout.pieces).filter((p) => p.col === cell.col && p.row === cell.row);

const flatStraight = (id: string, col: number, row: number, rotation: 0 | 1 = 0): TrackPiece => ({ id, kind: 'straight', col, row, rotation });

describe('bridgeStroke on a track line', () => {
  it('a long stroke across the line builds the bridge at the heights of the figure-of-eight', () => {
    const start = eightGap();
    const result = bridgeStroke(start, stroke(column(11, 1, 21)), 'track');
    expect(result.refused).toEqual([]);
    expect(result.note).toBeNull();
    const reference = bridgeEight();
    for (let row = 1; row <= 21; row += 1) {
      const made = must(at(result.layout, { col: 11, row }).find((p) => p.rotation === 1));
      expect(endLevels(made)).toEqual(endLevels(must(reference.pieces.find((p) => p.id === `b8-up-${row}`))));
    }
    const check = checkLayout(result.layout);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    expect(bridgesOf(result.layout)).toHaveLength(1);
  });

  it('dragged the other way it gives the same levels', () => {
    const start = eightGap();
    const down = bridgeStroke(start, stroke(column(11, 1, 21)), 'track').layout;
    const up = bridgeStroke(start, stroke(column(11, 21, 1)), 'track').layout;
    const levels = (l: Layout): string[] => l.pieces.filter((p) => p.col === 11 && p.rotation === 1).map((p) => `${p.row}:${endLevels(p).slice().sort().join()}`).sort();
    expect(levels(up)).toEqual(levels(down));
    expect(levels(up)).toHaveLength(21);
  });

  it('a stroke too short refuses the crossing square and lays the rest flat', () => {
    const start = eightGap();
    const result = bridgeStroke(start, stroke(column(11, 5, 17)), 'track');
    expect(result.refused).toEqual([{ col: 11, row: 11 }]);
    expect(result.note).toBe(bridgeShortNote(10));
    expect(at(result.layout, { col: 11, row: 11 }).map((p) => p.id)).toEqual(['b8-low-11']);
    const others = result.layout.pieces.filter((p) => p.col === 11 && p.rotation === 1);
    expect(others).toHaveLength(12);
    expect(others.every((p) => endLevels(p).every((n) => n === 0))).toBe(true);
  });

  it('eight squares before the line is too short', () => {
    const result = bridgeStroke(eightGap(), stroke(column(11, 3, 21)), 'track');
    expect(result.refused).toEqual([{ col: 11, row: 11 }]);
    expect(result.note).toBe(bridgeShortNote(10));
  });

  it('a stroke that starts on an existing flat straight lifts it as the first ramp square', () => {
    const start = { ...eightGap(), pieces: [...eightGap().pieces, flatStraight('loose', 11, 1, 1)] };
    const result = bridgeStroke(start, stroke(column(11, 1, 21)), 'track');
    expect(result.refused).toEqual([]);
    const first = must(result.layout.pieces.find((p) => p.id === 'loose'));
    expect(endLevels(first)).not.toEqual([0, 0]);
    expect(checkLayout(result.layout).issues).toEqual([]);
  });

  it('a stroke onto two squares around a crossing square with no room leaves the start object', () => {
    const base = eightGap();
    const start = { ...base, pieces: [...base.pieces, flatStraight('x-10', 11, 10, 1), flatStraight('x-12', 11, 12, 1)] };
    const result = bridgeStroke(start, stroke(column(11, 10, 12)), 'track');
    expect(result.refused).toEqual([{ col: 11, row: 11 }]);
    expect(result.layout).toBe(start);
  });

  it('a run across two parallel lines rises to 10 over both and needs 10 squares beyond each', () => {
    const lines = [15, 16].flatMap((row) => Array.from({ length: 21 }, (_, i) => flatStraight(`p${row}-${i}`, i + 1, row)));
    const start = makeLayout(lines, 23, 40);
    const long = bridgeStroke(start, stroke(column(11, 5, 26)), 'track');
    expect(long.refused).toEqual([]);
    const decks = long.layout.pieces.filter((p) => p.col === 11 && p.rotation === 1 && (p.row === 15 || p.row === 16));
    expect(decks.map((p) => endLevels(p))).toEqual([[10, 10], [10, 10]]);
    const short = bridgeStroke(start, stroke(column(11, 5, 25)), 'track');
    expect(short.refused).toEqual([{ col: 11, row: 15 }, { col: 11, row: 16 }]);
  });

  it('is deterministic and does not mutate a frozen start', () => {
    const start = deepFreeze(eightGap());
    const cells = stroke(column(11, 1, 21));
    const a = bridgeStroke(start, cells, 'track');
    const b = bridgeStroke(start, cells, 'track');
    expect(a).toEqual(b);
  });

  it('reads the deck square and the run of the long stroke', () => {
    const start = eightGap();
    const cells = stroke(column(11, 1, 21));
    const painted = paintStroke(start, cells, 'track').layout;
    const decks = deckSquares(start, painted, 'track');
    expect(decks.map((d) => d.cell)).toEqual([{ col: 11, row: 11 }]);
    expect(decks[0]?.axis).toBe('col');
    const runs = bridgeRuns(start, painted, cells, 'track');
    expect(runs).toHaveLength(1);
    expect(runs[0]?.cells).toHaveLength(21);
    expect(runs[0]?.axis).toBe('col');
    expect(runs[0]?.decks).toEqual([{ col: 11, row: 11 }]);
  });
});

describe('bridgeStroke on a road', () => {
  it('a road stroke across a road builds a deck at 5', () => {
    const start = roadGap();
    const result = bridgeStroke(start, stroke(column(6, 1, 11)), 'road');
    expect(result.refused).toEqual([]);
    const deck = must(at(result.layout, { col: 6, row: 6 }, 'road').find((p) => p.rotation === 1));
    expect(endLevels(deck)).toEqual([5, 5]);
    expect(endLevels(must(at(result.layout, { col: 6, row: 5 }, 'road').find((p) => p.rotation === 1)))).toEqual([4, 5]);
    expect(endLevels(must(at(result.layout, { col: 6, row: 7 }, 'road').find((p) => p.rotation === 1)))).toEqual([5, 4]);
    expect(checkLayout(result.layout).issues).toEqual([]);
    expect(roadBridgeDeckIds(result.layout).size).toBe(1);
  });

  it('a short road stroke refuses the crossing square', () => {
    const result = bridgeStroke(roadGap(), stroke(column(6, 3, 9)), 'road');
    expect(result.refused).toEqual([{ col: 6, row: 6 }]);
    expect(result.note).toBe(bridgeShortNote(5, 'road'));
  });
});

describe('bridgeStroke leaves everything else as paintStroke made it', () => {
  it('track across a ground road is a level crossing', () => {
    const start = makeLayout([], 15, 8, [], undefined, [0, 1, 2, 3, 4, 5, 6, 7].map((i): RoadPiece => ({ id: `ro-${i}`, kind: 'straight', col: 7, row: i, rotation: 1 })));
    const cells = stroke(rowOf(3, 5, 9));
    expect(bridgeStroke(start, cells, 'track')).toEqual(paintStroke(start, cells, 'track'));
  });

  it('a road across a plain straight of track is a level crossing', () => {
    const start = makeLayout(Array.from({ length: 11 }, (_, i) => flatStraight(`t-${i}`, i + 1, 5)), 13, 10);
    const cells = stroke(column(6, 3, 8));
    expect(bridgeStroke(start, cells, 'road')).toEqual(paintStroke(start, cells, 'road'));
  });

  it('a stroke crossing itself stays the flat pair', () => {
    const start = makeLayout([], 23, 23);
    const run = (a: Cell, b: Cell): Cell[] => (a.col === b.col ? column(a.col, a.row, b.row) : rowOf(a.row, a.col, b.col));
    const cells = stroke([...run({ col: 1, row: 11 }, { col: 22, row: 11 }), ...run({ col: 22, row: 12 }, { col: 22, row: 22 }), ...run({ col: 21, row: 22 }, { col: 11, row: 22 }), ...run({ col: 11, row: 21 }, { col: 11, row: 0 }), ...run({ col: 10, row: 0 }, { col: 0, row: 0 }), ...run({ col: 0, row: 1 }, { col: 0, row: 11 }), { col: 1, row: 11 }]);
    expect(bridgeStroke(start, cells, 'track')).toEqual(paintStroke(start, cells, 'track'));
  });

  it('a stroke along an existing deck returns the start object', () => {
    const start = bridgeEight();
    const result = bridgeStroke(start, stroke(column(11, 8, 14)), 'track');
    expect(result.layout).toBe(start);
  });

  it('a stroke crossing no line is paintStroke, and the start object when it changes nothing', () => {
    const start = makeLayout([], 10, 10);
    const cells = stroke(rowOf(2, 1, 5));
    expect(bridgeStroke(start, cells, 'track')).toEqual(paintStroke(start, cells, 'track'));
    const laid = paintStroke(start, cells, 'track').layout;
    expect(bridgeStroke(laid, cells, 'track').layout).toBe(laid);
  });
});
