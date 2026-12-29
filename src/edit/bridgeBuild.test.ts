/**
 * The success criterion in code: a bridge built with the editor's own pure functions in the order the app calls
 * them (`paintStroke`, `slopeSpan` and `slopeRun` through `previewSlope`, `checkLayout`, `canLeaveEditing`), then
 * driven over and under.
 */
import { describe, expect, it } from 'vitest';
import { bridgesOf } from '../track/bridges';
import type { Cell } from '../track/geometry';
import { endLevels, withEndLevels } from '../track/grade';
import { createRoute, ROUTE_LOOKAHEAD } from '../track/route';
import { bridgeEight, makeLayout, must, trackOverRoad } from '../track/testLayouts';
import { defaultSettings } from '../track/turnouts';
import type { Layout } from '../track/types';
import { canLeaveEditing, checkLayout } from './edit';
import { paintStroke } from './paint';
import { bridgeShortNote, previewSlope, UNDER_BRIDGE_NOTE } from './slope';

const run = (fromCol: number, fromRow: number, toCol: number, toRow: number): Cell[] => {
  const cells: Cell[] = [];
  const dc = Math.sign(toCol - fromCol);
  const dr = Math.sign(toRow - fromRow);
  for (let c = fromCol, r = fromRow; ; c += dc, r += dr) {
    cells.push({ col: c, row: r });
    if (c === toCol && r === toRow) return cells;
  }
};

/** The figure-of-eight as one stroke: east along row 11, round the south-east, up column 11 across row 11, round the north-west and home. */
const eightStroke = (): Cell[] => [
  ...run(1, 11, 22, 11),
  ...run(22, 12, 22, 22),
  ...run(21, 22, 11, 22),
  ...run(11, 21, 11, 0),
  ...run(10, 0, 0, 0),
  ...run(0, 1, 0, 11),
  { col: 1, row: 11 },
];

const flatEight = (): Layout => {
  const base = bridgeEight();
  return { ...base, pieces: base.pieces.map((p) => (p.id.startsWith('b8-up-') ? withEndLevels(p, 0, 0) : p)) };
};

const levels = (layout: Layout, prefix: string): [number, number][] => layout.pieces.filter((p) => p.id.startsWith(prefix)).map((p) => endLevels(p));

describe('building a bridge from nothing with Paint and one Slope drag', () => {
  it('paints the eight, finds two lines at one height, raises one in one drag and runs over and under', () => {
    const board = makeLayout([], 23, 23);
    const painted = paintStroke(board, eightStroke(), 'track');
    expect(painted.refused).toEqual([]);
    expect(painted.note).toBeNull();
    expect(painted.layout.pieces).toHaveLength(88);
    expect(painted.layout.pieces.filter((p) => p.col === 11 && p.row === 11)).toHaveLength(2);

    const before = checkLayout(painted.layout);
    expect(before.issues.map((i) => i.code)).toEqual(['bridge']);
    expect(before.issues[0]?.message).toContain('same height');
    expect(canLeaveEditing(before)).toBe(false);

    const raised = previewSlope(painted.layout, { col: 11, row: 1 }, { col: 11, row: 21 }, 'raise');
    expect(raised.result.refused).toEqual([]);
    const after = raised.result.layout;
    const column = after.pieces.filter((p) => p.col === 11 && p.row >= 1 && p.row <= 21 && p.rotation % 2 === 1).sort((a, b) => a.row - b.row);
    expect(column).toHaveLength(21);
    expect(endLevels(must(column[10]))).toEqual([10, 10]);
    for (let i = 0; i < 10; i += 1) expect(endLevels(must(column[i]))).toEqual([i, i + 1]);
    for (let i = 11; i < 21; i += 1) expect(endLevels(must(column[i]))).toEqual([21 - i, 20 - i]);
    expect(must(column[10]).rise).toBeUndefined();

    const check = checkLayout(after);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    expect(bridgesOf(after)).toHaveLength(1);

    const settings = defaultSettings(after);
    const route = must(createRoute(after, settings, { margin: ROUTE_LOOKAHEAD }));
    const squares = new Map<string, Set<number>>();
    let distance = 0;
    for (let i = 0; i < 4000; i += 1) {
      const moved = route.advance(distance, 0.05, settings, 1, 1);
      distance = moved.distance;
      const pose = route.poseAt(distance);
      if (Math.floor(pose.point.x) === 11 && Math.floor(pose.point.z) === 11) {
        const key = route.pieceAt(distance);
        squares.set(key, (squares.get(key) ?? new Set()).add(Math.round((pose.y ?? 0) * 1000)));
      }
    }
    // On the bridge square the route takes two different pieces: one 0.5 up, one on the ground.
    const heights = [...squares.values()].map((set) => [...set]);
    expect(squares.size).toBe(2);
    expect(heights.flat().sort((a, b) => a - b)).toEqual([0, 500]);
  });
});

describe('Slope on a bridge that is already there', () => {
  it('leaves a Paint stroke along the deck alone, then raises, lowers and flattens it in one drag each', () => {
    const flat = flatEight();
    const along = paintStroke(flat, run(11, 10, 11, 12), 'track');
    expect(along.layout).toBe(flat);
    expect(along.refused).toEqual([]);

    const up = previewSlope(flat, { col: 11, row: 1 }, { col: 11, row: 21 }, 'raise').result;
    expect(up.refused).toEqual([]);
    expect(levels(up.layout, 'b8-up-')).toEqual(levels(bridgeEight(), 'b8-up-'));
    expect(checkLayout(up.layout).issues).toEqual([]);

    const down = previewSlope(up.layout, { col: 11, row: 1 }, { col: 11, row: 21 }, 'lower').result;
    expect(down.refused).toEqual([]);
    for (const ends of levels(down.layout, 'b8-up-')) expect(ends).toEqual([0, 0]);
  });

  it('refuses a stretch too short to reach bridge height, lights the crossing square and changes nothing', () => {
    const flat = flatEight();
    const preview = previewSlope(flat, { col: 11, row: 5 }, { col: 11, row: 17 }, 'raise');
    expect(preview.result.refused).toEqual([{ col: 11, row: 11 }]);
    expect(preview.result.note).toBe(bridgeShortNote(10));
    expect(preview.result.layout).toBe(flat);
  });

  it('refuses to raise the line under a bridge', () => {
    const eight = bridgeEight();
    const preview = previewSlope(eight, { col: 1, row: 11 }, { col: 21, row: 11 }, 'raise');
    expect(preview.result.refused).toEqual([{ col: 11, row: 11 }]);
    expect(preview.result.note).toBe(UNDER_BRIDGE_NOTE);
    expect(preview.result.layout).toBe(eight);
  });

  it('lifts a track line over a road to five steps in one drag', () => {
    const base = trackOverRoad();
    const flat: Layout = { ...base, pieces: base.pieces.map((p) => (p.id.startsWith('o-top-') ? withEndLevels(p, 0, 0) : p)) };
    const preview = previewSlope(flat, { col: 1, row: 0 }, { col: 13, row: 0 }, 'raise');
    expect(preview.result.refused).toEqual([]);
    const deck = must(preview.result.layout.pieces.find((p) => p.id === 'o-top-7'));
    expect(endLevels(deck)).toEqual([5, 5]);
    expect(canLeaveEditing(checkLayout(preview.result.layout))).toBe(true);
  });
});
