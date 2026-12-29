/**
 * Building road bridges with the editor's pure functions, in the order the app calls them: a road Paint stroke
 * across a line (or across itself), one Slope drag on the Road layer to bridge height, the checker, and the drive
 * on the result. The railway passing the check and the cars then driving over the deck is the success criterion.
 */
import { describe, expect, it } from 'vitest';
import { levelCrossings } from '../track/crossings';
import type { Cell } from '../track/geometry';
import { endLevels, withEndLevels } from '../track/grade';
import { headingStep } from '../track/pieces';
import { buildRoadPath } from '../track/roadPath';
import { forecourtCells } from '../track/stations';
import { makeLayout, must, oval, roadOverRoad, roadOverTrack } from '../track/testLayouts';
import type { Heading, Layout, RoadPiece, TrackPiece } from '../track/types';
import { canLeaveEditing, checkLayout } from './edit';
import {
  eraseStroke,
  extendStroke,
  paintStroke,
  RAISED_ROAD_PIECE_NOTE,
  ROAD_ON_RAIL_NOTE,
  STREET_CROSS_NOTE,
  TRACK_ON_RAISED_ROAD_NOTE,
} from './paint';
import { bridgeShortNote, ROAD_UNDER_BRIDGE_NOTE, slopeRun, slopeSpan, UNDER_BRIDGE_NOTE } from './slope';

function walk(start: Cell, moves: string): Cell[] {
  const cells: Cell[] = [start];
  let { col, row } = start;
  for (const move of moves) {
    const { dcol, drow } = headingStep(move as Heading);
    col += dcol;
    row += drow;
    cells.push({ col, row });
  }
  return cells;
}

/** The stroke built the way the app builds it: one pointer square at a time through `extendStroke`. */
function drag(points: Cell[]): readonly Cell[] {
  let stroke: readonly Cell[] = [];
  for (const point of points) stroke = extendStroke(stroke, point);
  return stroke;
}

/** The Slope drag as the app runs it on the Road layer. */
function slope(layout: Layout, from: Cell, to: Cell, mode: 'raise' | 'lower') {
  const { cells, axis } = slopeSpan(layout, from, to, 'road');
  return slopeRun(layout, cells, axis, mode, 'road');
}

const withoutRoad = (layout: Layout): Layout => ({ ...layout, road: undefined });
const heightsAt = (layout: Layout, col: number): [number, number][] =>
  (layout.road ?? []).filter((p) => p.col === col && p.kind === 'straight').sort((a, b) => a.row - b.row).map((p) => endLevels(p));
const flatRoad = (layout: Layout): Layout => ({ ...layout, road: (layout.road ?? []).map((p) => withEndLevels(p, 0, 0)) });

describe('building a road bridge over the railway', () => {
  it('Paint across the line then one Raise drag on Road gives the bridge, passes the check and is no crossing', () => {
    const start = withoutRoad(roadOverTrack());
    const painted = paintStroke(start, drag(walk({ col: 11, row: 0 }, 'S'.repeat(21))), 'road');
    expect(painted.refused).toEqual([]);
    expect(painted.layout.road).toHaveLength(22);
    expect(levelCrossings(painted.layout)).toHaveLength(2);
    expect(checkLayout(painted.layout).issues).toEqual([]);

    const raised = slope(painted.layout, { col: 11, row: 0 }, { col: 11, row: 21 }, 'raise');
    expect(raised.refused).toEqual([]);
    expect(raised.note).toBeNull();
    expect(heightsAt(raised.layout, 11)).toEqual(heightsAt(roadOverTrack(), 11));
    const check = checkLayout(raised.layout);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    expect(levelCrossings(raised.layout)).toEqual([]);
    const path = must(buildRoadPath(raised.layout));
    const deck = path.pieceIds.findIndex((id) => raised.layout.road?.find((p) => p.id === id)?.row === 10);
    expect(path.poseAt((path.starts[deck] as number) + 0.5).y ?? NaN).toBeCloseTo(0.5, 9);
  });

  it('a Raise drag too short is refused on the crossing squares with the ramp sentence, and one Lower drag flattens a built bridge', () => {
    const flat = flatRoad(roadOverTrack());
    const short = slope(flat, { col: 11, row: 3 }, { col: 11, row: 18 }, 'raise');
    expect(short.layout).toBe(flat);
    expect(short.refused).toEqual([{ col: 11, row: 10 }, { col: 11, row: 11 }]);
    expect(short.note).toBe(bridgeShortNote(10, 'track'));

    const built = roadOverTrack();
    const lowered = slope(built, { col: 11, row: 0 }, { col: 11, row: 21 }, 'lower');
    expect(lowered.refused).toEqual([]);
    for (const [a, b] of heightsAt(lowered.layout, 11)) expect([a, b]).toEqual([0, 0]);
    expect(checkLayout(lowered.layout).issues).toEqual([]);
  });

  it('a track Paint stroke under the deck lays the line again, but not under a sloping road', () => {
    const base = roadOverTrack();
    const lifted = eraseStroke(base, [{ col: 11, row: 10 }], 'track').layout;
    expect(lifted.pieces.some((p) => p.id === 'rt-top-11')).toBe(false);
    const again = paintStroke(lifted, walk({ col: 10, row: 10 }, 'EE'), 'track');
    expect(again.refused).toEqual([]);
    expect(again.layout.pieces.some((p) => p.col === 11 && p.row === 10 && p.kind === 'straight')).toBe(true);

    const sloped: Layout = { ...lifted, road: (lifted.road ?? []).map((p) => (p.id === 'rot-10' ? withEndLevels(p, 10, 11) : p)) };
    const refused = paintStroke(sloped, walk({ col: 10, row: 10 }, 'EE'), 'track');
    expect(refused.refused).toContainEqual({ col: 11, row: 10 });
    expect(refused.note).toBe(TRACK_ON_RAISED_ROAD_NOTE);
  });
});

describe('building a road bridge over another road', () => {
  /** `roadOverRoad()` with its upper road laid flat on the ground: the two roads cross at the same height. */
  const flatEight = (): Layout => {
    const base = roadOverRoad();
    return { ...base, road: (base.road ?? []).map((p) => (p.id.startsWith('rr-up-') ? withEndLevels(p, 0, 0) : p)) };
  };

  it('Paint a figure-of-eight across itself, then Raise from (6, 1) to (6, 11) lifts the deck to 5 and the check passes', () => {
    const start = makeLayout(oval(0, 14, 11), 13, 16);
    const ring = 'E'.repeat(11) + 'S'.repeat(6) + 'W'.repeat(6) + 'N'.repeat(12) + 'W'.repeat(6) + 'S'.repeat(6) + 'E';
    const painted = paintStroke(start, drag(walk({ col: 1, row: 6 }, ring)), 'road');
    expect(painted.refused).toEqual([]);
    expect(painted.layout.road).toHaveLength(48);
    expect((painted.layout.road ?? []).filter((p) => p.col === 6 && p.row === 6)).toHaveLength(2);
    const issues = checkLayout(painted.layout).issues;
    expect(issues.map((i) => i.code)).toEqual(['bridge']);

    const raised = slope(painted.layout, { col: 6, row: 1 }, { col: 6, row: 11 }, 'raise');
    expect(raised.refused).toEqual([]);
    const deck = must((raised.layout.road ?? []).find((p) => p.col === 6 && p.row === 6 && p.rotation === 1));
    expect(endLevels(deck)).toEqual([5, 5]);
    const check = checkLayout(raised.layout);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
  });

  it('Paint along a bridge square changes nothing, across a joined road lays a second straight, and the refusals say why', () => {
    const base = flatEight();
    const same = paintStroke(base, drag(walk({ col: 6, row: 5 }, 'SS')), 'road');
    expect(same.layout).toBe(base);
    expect(same.refused).toEqual([]);

    const crossed = paintStroke(base, drag(walk({ col: 3, row: 5 }, 'SS')), 'road');
    expect(crossed.refused).toEqual([]);
    expect((crossed.layout.road ?? []).filter((p) => p.col === 3 && p.row === 6).map((p) => p.rotation)).toEqual([0, 1]);

    const onRail = paintStroke(flatRoad(roadOverTrack()), drag(walk({ col: 10, row: 10 }, 'EE')), 'road');
    expect(onRail.refused).toContainEqual({ col: 11, row: 10 });
    expect(onRail.note).toBe(ROAD_ON_RAIL_NOTE);

    const platform: TrackPiece[] = [2, 3, 4].map((col) => ({ id: `p${col}`, kind: 'straight', col, row: 0, rotation: 0 }));
    const station = { id: 'st', kind: 'station' as const, name: 'S', pieceIds: ['p2', 'p3', 'p4'], side: 'S' as const };
    const probe = makeLayout(platform, 8, 5, [], [station]);
    const street = must(forecourtCells(probe, station)[0]);
    const streetRoad: RoadPiece[] = Array.from({ length: 6 }, (_, i) => ({ id: `st-${i}`, kind: 'straight', col: street.col - 2 + i, row: street.row, rotation: 0 }));
    const streetLayout = makeLayout(platform, 8, 5, [], [station], streetRoad);
    const cross = paintStroke(streetLayout, drag(walk({ col: street.col, row: street.row + 1 }, 'NN')), 'road');
    expect(cross.refused).toContainEqual(street);
    expect(cross.note).toBe(STREET_CROSS_NOTE);

    const slopedRoad = withEndLevels(must(streetRoad[2]), 1, 2);
    const hump = makeLayout([], 8, 6, [], undefined, [0, 1, 2, 3, 4].map((i) => (i === 2 ? { ...slopedRoad, row: 3, col: 3 } : { id: `h-${i}`, kind: 'straight' as const, col: i + 1, row: 3, rotation: 0 as const })));
    const over = paintStroke(hump, drag(walk({ col: 3, row: 2 }, 'SS')), 'road');
    expect(over.refused).toContainEqual({ col: 3, row: 3 });
    expect(over.note).toBe(RAISED_ROAD_PIECE_NOTE);
  });

  it('a Raise drag along the road under a deck, or along the line under a road deck, is refused', () => {
    const eight = roadOverRoad();
    const under = slope(eight, { col: 3, row: 6 }, { col: 9, row: 6 }, 'raise');
    expect(under.layout).toBe(eight);
    expect(under.note).toBe(ROAD_UNDER_BRIDGE_NOTE);
    expect(under.refused).toEqual([{ col: 6, row: 6 }]);

    const over = roadOverTrack();
    const { cells, axis } = slopeSpan(over, { col: 9, row: 10 }, { col: 13, row: 10 }, 'track');
    const line = slopeRun(over, cells, axis, 'raise', 'track');
    expect(line.layout).toBe(over);
    expect(line.note).toBe(UNDER_BRIDGE_NOTE);
  });
});
