import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { formatIssues } from './issues';
import { circle, makeLayout, openLine, passingLoop, roadOverTrack, terminusLine, twoLoops, WEST_RUN, westHill, westLoop, yJunctionLayout } from './testLayouts';
import type { Hill, IssueCode, Layout, RoadPiece, Station, TrackPiece } from './types';
import { validateLayout } from './validate';

const codes = (layout: Layout): IssueCode[] => validateLayout(layout).map((issue) => issue.code);
const road = (id: string, kind: RoadPiece['kind'], col: number, row: number, rotation: RoadPiece['rotation']): RoadPiece => ({
  id,
  kind,
  col,
  row,
  rotation,
});
/** A west–east straight loop on a 4 × 3 board: curves at the corners, straights on (1,0) (2,0) (1,2) (2,2), rotation 0. */
const oval = (): TrackPiece[] => [
  { id: 'nw', kind: 'curve', col: 0, row: 0, rotation: 1 },
  { id: 'n1', kind: 'straight', col: 1, row: 0, rotation: 0 },
  { id: 'n2', kind: 'straight', col: 2, row: 0, rotation: 0 },
  { id: 'ne', kind: 'curve', col: 3, row: 0, rotation: 2 },
  { id: 'e', kind: 'straight', col: 3, row: 1, rotation: 1 },
  { id: 'se', kind: 'curve', col: 3, row: 2, rotation: 3 },
  { id: 's2', kind: 'straight', col: 2, row: 2, rotation: 0 },
  { id: 's1', kind: 'straight', col: 1, row: 2, rotation: 0 },
  { id: 'sw', kind: 'curve', col: 0, row: 2, rotation: 0 },
  { id: 'w', kind: 'straight', col: 0, row: 1, rotation: 1 },
];

/**
 * A closed loop `width` × `height` from the north-west corner: curves at the
 * corners, straights `n-<col>` along row 0, `s-<col>` along the bottom row and
 * `w-<row>`/`e-<row>` down the sides.
 */
function ring(width: number, height: number): TrackPiece[] {
  const last = width - 1;
  const bottom = height - 1;
  const pieces: TrackPiece[] = [
    { id: 'c-nw', kind: 'curve', col: 0, row: 0, rotation: 1 },
    { id: 'c-ne', kind: 'curve', col: last, row: 0, rotation: 2 },
    { id: 'c-se', kind: 'curve', col: last, row: bottom, rotation: 3 },
    { id: 'c-sw', kind: 'curve', col: 0, row: bottom, rotation: 0 },
  ];
  for (let col = 1; col < last; col += 1) {
    pieces.push({ id: `n-${col}`, kind: 'straight', col, row: 0, rotation: 0 });
    pieces.push({ id: `s-${col}`, kind: 'straight', col, row: bottom, rotation: 0 });
  }
  for (let row = 1; row < bottom; row += 1) {
    pieces.push({ id: `w-${row}`, kind: 'straight', col: 0, row, rotation: 1 });
    pieces.push({ id: `e-${row}`, kind: 'straight', col: last, row, rotation: 1 });
  }
  return pieces;
}

const station = (pieceIds: string[], side: Station['side'], id = 'st'): Station => ({ id, kind: 'station', name: 'Test', pieceIds, side });
const stationCodes = (layout: Layout): IssueCode[] => codes(layout).filter((c) => c.startsWith('station-'));

describe('validateLayout', () => {
  it('returns nothing for an empty but sound layout', () => {
    expect(validateLayout(makeLayout([]))).toEqual([]);
  });

  it('returns nothing for a closed circle with scenery beside it', () => {
    expect(validateLayout(makeLayout(circle(0, 0), 4, 4, [{ id: 't', kind: 'tree', col: 3, row: 3 }]))).toEqual([]);
  });

  it('reports a board that is not a positive whole size', () => {
    expect(codes(makeLayout([], 0, 4))).toEqual(['board-size']);
    expect(codes(makeLayout([], 2.5, 4))).toEqual(['board-size']);
  });

  it('reports a duplicate id, across pieces and scenery', () => {
    const issues = validateLayout(makeLayout(circle(0, 0), 4, 4, [{ id: 'c-nw', kind: 'tree', col: 3, row: 3 }]));
    expect(issues).toEqual([expect.objectContaining({ code: 'duplicate-id', id: 'c-nw' })]);
  });

  it('reports an unknown piece kind and an unknown scenery kind', () => {
    const layout = makeLayout([{ id: 'x', kind: 'turntable' as never, col: 0, row: 0, rotation: 0 }], 4, 4, [
      { id: 'y', kind: 'castle' as never, col: 3, row: 3 },
    ]);
    expect(codes(layout)).toEqual(['unknown-kind', 'unknown-kind']);
  });

  it('reports a rotation outside 0–3', () => {
    const pieces = circle(0, 0).map((p, i): TrackPiece => (i === 0 ? { ...p, rotation: 5 as never } : p));
    expect(codes(makeLayout(pieces))).toContain('bad-rotation');
  });

  it('reports a piece off the board', () => {
    const issues = validateLayout(makeLayout(circle(3, 0)));
    expect(issues.filter((i) => i.code === 'out-of-bounds').map((i) => i.id).sort()).toEqual(['c-ne', 'c-se']);
  });

  it('rejects a fractional coordinate', () => {
    const pieces = circle(0, 0).map((p, i): TrackPiece => (i === 0 ? { ...p, col: 0.5 } : p));
    expect(validateLayout(makeLayout(pieces))).toContainEqual(expect.objectContaining({ code: 'out-of-bounds', id: 'c-nw' }));
    const scenery = [{ id: 't', kind: 'tree' as const, col: 3, row: 1.25 }];
    expect(codes(makeLayout([], 4, 4, scenery))).toEqual(['scenery-out-of-bounds']);
  });

  it('reports two pieces on one square', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'extra', kind: 'curve', col: 1, row: 1, rotation: 3 }]);
    expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'overlap', id: 'extra' })]);
  });

  it('allows a loose end leading to an empty square or off the board', () => {
    const layout = makeLayout([{ id: 's', kind: 'straight', col: 0, row: 0, rotation: 0 }]);
    expect(validateLayout(layout)).toEqual([]);
  });

  it('accepts an open line, a Y with a dead-end branch, two loops joined by points and three curves of a circle', () => {
    expect(validateLayout(openLine())).toEqual([]);
    expect(validateLayout(yJunctionLayout())).toEqual([]);
    expect(validateLayout(makeLayout(twoLoops(), 10, 5))).toEqual([]);
    expect(validateLayout(makeLayout(circle(0, 0).slice(1)))).toEqual([]);
  });

  it('refuses two separate circles, lighting the later group as not joined', () => {
    const issues = validateLayout(makeLayout([...circle(0, 0, 'a'), ...circle(5, 0, 'b')], 8, 4));
    expect(issues.every((i) => i.code === 'stray-piece')).toBe(true);
    expect(issues.map((i) => i.id).sort()).toEqual(['b-ne', 'b-nw', 'b-se', 'b-sw']);
    expect(issues[0]?.message).toContain('is not joined to the rest of the track');
  });

  it('still reports two straights side by side but perpendicular', () => {
    const layout = makeLayout([
      { id: 'a', kind: 'straight', col: 1, row: 1, rotation: 0 },
      { id: 'b', kind: 'straight', col: 2, row: 1, rotation: 1 },
    ]);
    const issues = validateLayout(layout);
    expect(issues.some((i) => i.code === 'dangling-port' && i.id === 'a' && i.message.includes('does not connect back'))).toBe(true);
  });

  it('reports scenery off the board and scenery on the track', () => {
    const layout = makeLayout(circle(0, 0), 4, 4, [
      { id: 'far', kind: 'tree', col: 9, row: 0 },
      { id: 'on', kind: 'building', col: 1, row: 1 },
    ]);
    expect(validateLayout(layout)).toEqual([
      expect.objectContaining({ code: 'scenery-out-of-bounds', id: 'far' }),
      expect.objectContaining({ code: 'scenery-on-track', id: 'on' }),
    ]);
  });

  it('reports every fault, not just the first', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'c-nw', kind: 'curve', col: 0, row: 0, rotation: 1 }]);
    const found = codes(layout);
    expect(found).toContain('duplicate-id');
    expect(found).toContain('overlap');
  });

  it('does not throw on a layout with zero pieces or a malformed shape', () => {
    expect(() => validateLayout(makeLayout([], 1, 1))).not.toThrow();
    const broken = { version: 1, name: 'x', board: null, pieces: 'nope', scenery: undefined } as unknown as Layout;
    expect(() => validateLayout(broken)).not.toThrow();
    expect(codes(broken)).toEqual(['board-size']);
  });

  describe('roads', () => {
    it('reads a layout without a road key as having no road', () => {
      const layout = makeLayout(oval(), 4, 3);
      expect('road' in layout).toBe(false);
      expect(validateLayout(layout)).toEqual([]);
    });

    it('accepts a straight road crossing a straight track at right angles', () => {
      expect(validateLayout(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 1, 2, 1)]))).toEqual([]);
      expect(validateLayout(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 2, 0, 3)]))).toEqual([]);
    });

    it('accepts a road that crosses the loop twice and leaves the board at both ends', () => {
      const through = [road('r-0', 'straight', 1, 0, 1), road('r-1', 'straight', 1, 1, 1), road('r-2', 'straight', 1, 2, 1)];
      expect(validateLayout(makeLayout(oval(), 4, 3, [], undefined, through))).toEqual([]);
    });

    it('rejects a road running along a straight track', () => {
      const issues = validateLayout(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 1, 2, 0)]));
      expect(issues).toEqual([expect.objectContaining({ code: 'road-on-track', id: 'r' })]);
      expect(issues[0]?.message).toContain('at right angles');
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 1, 2, 2)]))).toEqual(['road-on-track']);
    });

    it('rejects a tee on a straight track and sidewalks on the crossing', () => {
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'tee', 1, 2, 1)]))).toEqual(['road-on-track']);
      const walked = makeLayout(oval(), 4, 3, [], undefined, [{ ...road('r', 'straight', 1, 2, 1), sidewalks: true }]);
      const issues = validateLayout(walked);
      expect(issues).toEqual([expect.objectContaining({ code: 'road-on-track', id: 'r' })]);
      expect(issues[0]?.message).toContain('no sidewalks');
    });

    it('rejects a straight road on a curve of track', () => {
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 0, 0, 1)]))).toEqual(['road-on-track']);
    });

    it('rejects a road curve on a straight track', () => {
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('r', 'curve', 1, 2, 1)]))).toEqual(['road-on-track']);
    });

    it('reports two road pieces on one square, naming the second', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [road('a', 'straight', 1, 1, 0), road('b', 'curve', 1, 1, 2)]);
      expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'road-overlap', id: 'b' })]);
    });

    it('reports a road piece off the board or not on a whole square', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [road('off', 'straight', 4, 0, 0), road('half', 'straight', 1.5, 0, 0)]);
      expect(validateLayout(layout)).toEqual([
        expect.objectContaining({ code: 'road-out-of-bounds', id: 'off' }),
        expect.objectContaining({ code: 'road-out-of-bounds', id: 'half' }),
      ]);
    });

    it('refuses a car park on the track, accepts one off a stem, refuses one turned away, and keeps trees off it', () => {
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('p', 'car-park', 1, 2, 0)]))).toEqual(['road-on-track']);
      const stem = [road('n', 'straight', 1, 0, 1), road('t', 'tee', 1, 1, 3), road('s', 'straight', 1, 2, 1)];
      expect(validateLayout(makeLayout([], 4, 4, [], undefined, [...stem, road('p', 'car-park', 2, 1, 0)]))).toEqual([]);
      expect(validateLayout(makeLayout([], 4, 4, [], undefined, [...stem, road('p', 'car-park', 2, 1, 1)]))).toEqual([
        expect.objectContaining({ code: 'road-disconnected', id: 'p' }),
      ]);
      const treed = makeLayout([], 4, 4, [{ id: 'tr', kind: 'tree', col: 2, row: 1 }], undefined, [...stem, road('p', 'car-park', 2, 1, 0)]);
      expect(validateLayout(treed)).toEqual([expect.objectContaining({ code: 'scenery-on-road', id: 'tr' })]);
    });

    it('accepts a car-park annex beside its car park and refuses one that is not joined, on the track or under a tree', () => {
      const stem = [road('n', 'straight', 1, 0, 1), road('t', 'tee', 1, 1, 3), road('s', 'straight', 1, 2, 1)];
      const park = road('p', 'car-park', 2, 1, 0);
      const disconnected = (extra: ReturnType<typeof road>[], id: string) =>
        expect(validateLayout(makeLayout([], 5, 4, [], undefined, [...stem, ...extra]))).toEqual([expect.objectContaining({ code: 'road-disconnected', id })]);
      expect(validateLayout(makeLayout([], 5, 4, [], undefined, [...stem, park, road('x', 'car-park-annex', 2, 0, 0)]))).toEqual([]);
      disconnected([road('x', 'car-park-annex', 3, 0, 0)], 'x');
      disconnected([park, road('x', 'car-park-annex', 3, 1, 0)], 'x');
      disconnected([park, road('x', 'car-park-annex', 2, 0, 1)], 'x');
      // Alone it is also a gap in the road; the point is that the track refuses it.
      expect(codes(makeLayout(oval(), 4, 3, [], undefined, [road('x', 'car-park-annex', 1, 2, 0)]))).toContain('road-on-track');
      const treed = makeLayout([], 5, 4, [{ id: 'tr', kind: 'tree', col: 2, row: 0 }], undefined, [...stem, park, road('x', 'car-park-annex', 2, 0, 0)]);
      expect(validateLayout(treed)).toEqual([expect.objectContaining({ code: 'scenery-on-road', id: 'tr' })]);
    });

    it('reports a tree standing on the road', () => {
      const layout = makeLayout([], 4, 4, [{ id: 't', kind: 'tree', col: 2, row: 2 }], undefined, [road('r', 'straight', 2, 2, 1)]);
      expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'scenery-on-road', id: 't' })]);
    });

    it('shares the id namespace with the track', () => {
      const layout = makeLayout(oval(), 4, 3, [], undefined, [road('n1', 'straight', 1, 1, 0)]);
      expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'duplicate-id', id: 'n1' })]);
    });

    it('reports a road piece of unknown kind or a bad rotation', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [
        road('k', 'roundabout' as never, 0, 0, 0),
        road('t', 'straight', 2, 2, 7 as never),
      ]);
      expect(validateLayout(layout)).toEqual([
        expect.objectContaining({ code: 'unknown-kind', id: 'k' }),
        expect.objectContaining({ code: 'bad-rotation', id: 't' }),
      ]);
      expect(validateLayout(layout)[0]?.message).toContain('Road piece');
    });

    it('does not throw on a road that is not an array or holds junk', () => {
      const broken = { ...makeLayout([]), road: 'nope' } as unknown as Layout;
      expect(validateLayout(broken)).toEqual([]);
      const junk = { ...makeLayout([]), road: [null, 3] } as unknown as Layout;
      expect(() => validateLayout(junk)).not.toThrow();
    });

    it('accepts a tee joined on three sides, a tee with an open stem, and a side road off a tee', () => {
      // Tee at (1,1): through N–S (rotation 3: S, N), stem E.
      const tee = { ...road('t', 'tee', 1, 1, 3) };
      const joined = makeLayout([], 4, 4, [], undefined, [
        road('n', 'straight', 1, 0, 1),
        tee,
        road('s', 'straight', 1, 2, 1),
        road('side-1', 'straight', 2, 1, 0),
        road('side-2', 'straight', 3, 1, 0),
      ]);
      expect(validateLayout(joined)).toEqual([]);
      const open = makeLayout([], 4, 4, [], undefined, [road('n', 'straight', 1, 0, 1), tee, road('s', 'straight', 1, 2, 1)]);
      expect(validateLayout(open)).toEqual([]);
    });

    it('still reports a piece beyond a gap past a tee', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [
        road('n', 'straight', 1, 0, 1),
        road('t', 'tee', 1, 1, 3),
        road('s', 'straight', 1, 2, 1),
        road('far', 'straight', 3, 1, 0),
      ]);
      expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'road-disconnected', id: 'far' })]);
    });

    it('tolerates a missing or junk sidewalks mark', () => {
      const plain = makeLayout(oval(), 4, 3, [], undefined, [road('r', 'straight', 1, 2, 1)]);
      expect(validateLayout(plain)).toEqual([]);
      const junk = makeLayout(oval(), 4, 3, [], undefined, [{ ...road('r', 'straight', 1, 2, 1), sidewalks: 'yes' as never }]);
      expect(validateLayout(junk)).toEqual([]);
    });

    it('reports each road piece beyond a gap, and nothing for the whole road', () => {
      const gapped = makeLayout([], 4, 4, [], undefined, [
        road('r-0', 'straight', 1, 0, 1),
        road('r-1', 'straight', 1, 1, 1),
        road('r-3', 'straight', 1, 3, 1),
      ]);
      expect(validateLayout(gapped)).toEqual([expect.objectContaining({ code: 'road-disconnected', id: 'r-3' })]);
      expect(validateLayout(gapped)[0]?.message).toContain('cut off');
      const whole = makeLayout([], 4, 4, [], undefined, [
        road('r-0', 'straight', 1, 0, 1),
        road('r-1', 'straight', 1, 1, 1),
        road('r-2', 'straight', 1, 2, 1),
        road('r-3', 'straight', 1, 3, 1),
      ]);
      expect(validateLayout(whole)).toEqual([]);
    });

    it('reports the whole second stretch of two separate stretches, in array order', () => {
      const layout = makeLayout([], 4, 4, [], undefined, [
        road('a-0', 'straight', 0, 0, 0),
        road('a-1', 'straight', 1, 0, 0),
        road('b-0', 'straight', 0, 3, 0),
        road('b-1', 'straight', 1, 3, 0),
        road('b-2', 'straight', 2, 3, 0),
      ]);
      expect(codes(layout)).toEqual(['road-disconnected', 'road-disconnected', 'road-disconnected']);
      expect(validateLayout(layout).map((issue) => issue.id)).toEqual(['b-0', 'b-1', 'b-2']);
    });

    it('reports a ring of road beside an open road, but not a ring on its own', () => {
      const beside = makeLayout([], 4, 4, [], undefined, [...circle(2, 2, 'rr'), road('s-0', 'straight', 0, 0, 0)]);
      expect(validateLayout(beside).map((issue) => issue.id).sort()).toEqual(['rr-ne', 'rr-nw', 'rr-se', 'rr-sw']);
      expect(codes(beside)).toEqual(['road-disconnected', 'road-disconnected', 'road-disconnected', 'road-disconnected']);
      expect(validateLayout(makeLayout([], 4, 4, [], undefined, circle(2, 2, 'rr')))).toEqual([]);
    });

    it('accepts a single lone piece and reports the second of two lone pieces', () => {
      expect(validateLayout(makeLayout([], 4, 4, [], undefined, [road('one', 'straight', 0, 0, 0)]))).toEqual([]);
      const two = makeLayout([], 4, 4, [], undefined, [road('one', 'straight', 0, 0, 0), road('two', 'straight', 3, 3, 1)]);
      expect(validateLayout(two)).toEqual([expect.objectContaining({ code: 'road-disconnected', id: 'two' })]);
    });

    it('does not report a piece twice for one mistake', () => {
      const run = [road('r-0', 'straight', 1, 0, 1), road('r-1', 'straight', 1, 1, 1)];
      const build = (extra: RoadPiece): Layout => makeLayout([], 4, 4, [], undefined, [...run, extra]);
      const dup = codes(build(road('dup', 'straight', 1, 1, 1)));
      expect(dup).toEqual(['road-overlap']);
      expect(dup).not.toContain('road-disconnected');
      const off = codes(build(road('off', 'straight', 3, 5, 1)));
      expect(off).toEqual(['road-out-of-bounds']);
      expect(off).not.toContain('road-disconnected');
      const bent = codes(build(road('bent', 'straight', 3, 3, 7 as never)));
      expect(bent).toEqual(['bad-rotation']);
      expect(bent).not.toContain('road-disconnected');
    });

    it('reports only the off-board or unreadable piece when it comes first in the array', () => {
      const run = [road('r-0', 'straight', 1, 0, 1), road('r-1', 'straight', 1, 1, 1), road('r-2', 'straight', 1, 2, 1)];
      const offFirst = makeLayout([], 4, 4, [], undefined, [road('off', 'straight', 3, 5, 1), ...run]);
      expect(codes(offFirst)).toEqual(['road-out-of-bounds']);
      const bentFirst = makeLayout([], 4, 4, [], undefined, [road('bent', 'straight', 1, 3, 7 as never), ...run]);
      expect(codes(bentFirst)).toEqual(['bad-rotation']);
      const strayed: Layout = { ...sampleLayout, road: [road('off', 'straight', 99, 99, 1), ...(sampleLayout.road ?? [])] };
      expect(codes(strayed)).toEqual(['road-out-of-bounds']);
    });

    const swap = (change: Partial<RoadPiece>): Layout => ({
      ...sampleLayout,
      road: sampleLayout.road?.map((p) => (p.id === 'r-south-10' ? { ...p, ...change } : p)),
    });

    it('blames only the unreadable piece when it sits in the middle of the road', () => {
      expect(codes(swap({ rotation: 7 as never }))).toEqual(['bad-rotation']);
      expect(codes(swap({ kind: 'bogus' as never }))).toEqual(['unknown-kind']);
    });

    it('blames only the misplaced piece when it sits in the middle of the road', () => {
      expect(codes(swap({ col: 10.5 }))).toEqual(['road-out-of-bounds']);
      expect(codes(swap({ col: NaN }))).toEqual(['road-out-of-bounds']);
      expect(codes(swap({ row: 999 }))).toEqual(['road-out-of-bounds']);
      expect(codes(swap({ col: 10.5, rotation: 7 as never }))).toEqual(['bad-rotation', 'road-out-of-bounds']);
      expect(validateLayout(swap({ row: 999 }))).toEqual([expect.objectContaining({ code: 'road-out-of-bounds', id: 'r-south-10' })]);
      expect(formatIssues(validateLayout(swap({ col: 10.5 }))).startsWith('The track layout has 1 problem')).toBe(true);
      const run = makeLayout([], 4, 4, [], undefined, [
        road('r-0', 'straight', 1, 0, 1),
        road('r-1', 'straight', 1, 1, 1),
        road('r-2', 'straight', 1.5, 2, 1),
        road('r-3', 'straight', 1, 3, 1),
      ]);
      expect(codes(run)).toEqual(['road-out-of-bounds']);
      const bridged = roadOverTrack();
      const moved: Layout = { ...bridged, road: bridged.road?.map((p) => (p.id === 'rot-5' ? { ...p, col: 11.5 } : p)) };
      const movedCodes = codes(moved);
      expect(movedCodes.filter((code) => code === 'road-out-of-bounds')).toHaveLength(1);
      expect(movedCodes).not.toContain('road-disconnected');
      expect(validateLayout(bridged)).toEqual([]);
    });

    it("(success criterion) names the sample road's pieces beyond a removed piece, and nothing when it is whole", () => {
      const gapped: Layout = { ...sampleLayout, road: sampleLayout.road?.filter((p) => p.id !== 'r-south-10') };
      expect(validateLayout(gapped)).toEqual(
        [
          'r-south-11',
          'r-south-12',
          'r-south-13',
          'r-corner-south',
          ...Array.from({ length: 25 }, (_, i) => `r-west-${24 - i}`),
        ].map((id) => expect.objectContaining({ code: 'road-disconnected', id })),
      );
      const text = formatIssues(validateLayout(gapped));
      expect(text.startsWith('The track layout has 29 problems')).toBe(true);
      expect(text).toContain('"r-west-0"');
      expect(validateLayout(sampleLayout)).toEqual([]);
    });
  });

  describe('stations', () => {
    it('accepts a sound station beside a straight run', () => {
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'S')]))).toEqual([]);
    });

    it('reports a road joined up across a platform, once per square, and nothing else', () => {
      const layout = makeLayout(
        ring(4, 3),
        4,
        4,
        [],
        [station(['n-1', 'n-2'], 'S')],
        [road('ra', 'straight', 1, 1, 0), road('rb', 'straight', 2, 1, 0)],
      );
      const issues = validateLayout(layout);
      expect(issues).toEqual([
        expect.objectContaining({ code: 'road-on-platform', id: 'ra' }),
        expect.objectContaining({ code: 'road-on-platform', id: 'rb' }),
      ]);
      expect(issues[0]?.message).toContain('"st"');
      expect(issues[0]?.message).toContain('column 1, row 1');
      expect(issues[1]?.message).toContain('column 2, row 1');
    });

    it('reports a single road piece on a platform square once', () => {
      const layout = makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'S')], [road('ra', 'straight', 1, 1, 0)]);
      expect(validateLayout(layout)).toEqual([expect.objectContaining({ code: 'road-on-platform', id: 'ra' })]);
    });

    it('accepts a road beside the platform', () => {
      const layout = makeLayout(
        ring(5, 4),
        5,
        5,
        [],
        [station(['n-1', 'n-2'], 'S')],
        [road('ra', 'straight', 1, 2, 0), road('rb', 'straight', 2, 2, 0)],
      );
      expect(validateLayout(layout)).toEqual([]);
    });

    it('(success criterion) names the shipped platform square under a stray road piece, and the shipped layout stays clean', () => {
      const probe: Layout = { ...sampleLayout, road: [...(sampleLayout.road ?? []), road('probe', 'straight', 17, 7, 0)] };
      const issues = validateLayout(probe);
      expect(issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['road-disconnected', 'road-on-platform']));
      const onPlatform = issues.filter((issue) => issue.code === 'road-on-platform');
      expect(onPlatform).toEqual([expect.objectContaining({ id: 'probe' })]);
      expect(onPlatform[0]?.message).toContain('"station-1"');
      expect(onPlatform[0]?.message).toContain('column 17, row 7');
      expect(validateLayout(sampleLayout)).toEqual([]);
    });

    it('accepts a layout with no structures key at all', () => {
      const layout = makeLayout(ring(4, 3), 4, 4);
      expect('structures' in layout).toBe(false);
      expect(validateLayout(layout)).toEqual([]);
    });

    it('reports a station naming a missing piece', () => {
      const issues = validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'nope'], 'S')]));
      expect(issues).toEqual([expect.objectContaining({ code: 'station-piece', id: 'st' })]);
      expect(issues[0]?.message).toContain('"nope"');
    });

    it('reports a station naming a curve', () => {
      expect(codes(makeLayout(ring(4, 3), 4, 4, [], [station(['c-nw', 'n-1'], 'S')]))).toEqual(['station-piece']);
    });

    it('reports a run with a gap in it', () => {
      expect(codes(makeLayout(ring(5, 3), 5, 4, [], [station(['n-1', 'n-3'], 'S')]))).toEqual(['station-run']);
    });

    it('reports a platform side that runs along the track', () => {
      const issues = validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'E')]));
      expect(issues).toEqual([expect.objectContaining({ code: 'station-run', id: 'st' })]);
      expect(issues[0]?.message).toContain('along the track');
    });

    it('reports a platform square off the board', () => {
      expect(stationCodes(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'N')]))).toEqual([
        'station-out-of-bounds',
        'station-out-of-bounds',
      ]);
    });

    it('reports a platform square on the track', () => {
      expect(stationCodes(makeLayout(ring(4, 2), 4, 4, [], [station(['n-1', 'n-2'], 'S')]))).toEqual([
        'station-on-track',
        'station-on-track',
      ]);
    });

    it('reports a tree standing on a platform square', () => {
      const issues = validateLayout(
        makeLayout(ring(4, 3), 4, 4, [{ id: 't', kind: 'tree', col: 1, row: 1 }], [station(['n-1', 'n-2'], 'S')]),
      );
      expect(issues).toEqual([expect.objectContaining({ code: 'station-on-scenery', id: 'st' })]);
      expect(issues[0]?.message).toContain('"t"');
      expect(issues[0]?.message).toContain('column 1, row 1');
    });

    it('reports a building standing on a platform square', () => {
      const issues = validateLayout(
        makeLayout(ring(4, 3), 4, 4, [{ id: 'b', kind: 'building', col: 2, row: 1 }], [station(['n-1', 'n-2'], 'S')]),
      );
      expect(issues).toEqual([expect.objectContaining({ code: 'station-on-scenery', id: 'st' })]);
      expect(issues[0]?.message).toContain('building "b"');
      expect(issues[0]?.message).toContain('column 2, row 1');
    });

    it('reports a station with no side or a misspelt side', () => {
      const noSide = { ...station(['n-1', 'n-2'], 'S') } as Station;
      delete (noSide as Partial<Station>).side;
      const badSide = { ...station(['n-1', 'n-2'], 'S'), side: 'up' as never };
      for (const broken of [noSide, badSide]) {
        const issues = validateLayout(makeLayout(ring(4, 3), 4, 4, [], [broken]));
        expect(issues).toEqual([expect.objectContaining({ code: 'station-run', id: 'st' })]);
        expect(issues[0]?.message).toContain('no valid platform side');
        expect(issues[0]?.message).toContain('N, E, S or W');
        expect(issues[0]?.message).not.toContain('along the track');
      }
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [badSide]))[0]?.message).toContain('"up"');
    });

    it('reports an unknown structure kind', () => {
      const kiosk = { ...station(['n-1'], 'S', 'k'), kind: 'kiosk' as never };
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [kiosk]))).toEqual([
        expect.objectContaining({ code: 'unknown-kind', id: 'k' }),
      ]);
    });

    it('reports a station id that clashes with a piece id', () => {
      expect(validateLayout(makeLayout(ring(4, 3), 4, 4, [], [station(['n-1', 'n-2'], 'S', 'n-1')]))).toEqual([
        expect.objectContaining({ code: 'duplicate-id', id: 'n-1' }),
      ]);
    });

    it('does not throw on a malformed structure', () => {
      const broken = { ...makeLayout(ring(4, 3)), structures: [null, { kind: 'station', pieceIds: 'x', side: 7 }] } as unknown as Layout;
      expect(() => validateLayout(broken)).not.toThrow();
    });

    it('turns the sample layout into the page message when a tree stands on its platform, and back when it is moved off', () => {
      const moved: Layout = {
        ...sampleLayout,
        scenery: sampleLayout.scenery.map((item) => (item.id === 'tree-1' ? { ...item, col: 16, row: 7 } : item)),
      };
      expect(formatIssues(validateLayout(moved))).toBe(
        'The track layout has 1 problem and cannot be shown:\n' +
          '- Station "station-1" has its platform on tree "tree-1" at column 16, row 7.',
      );
      expect(validateLayout(sampleLayout)).toEqual([]);
      expect(formatIssues(validateLayout(sampleLayout))).toBe('');
    });
  });
});

describe('validateLayout, hill', () => {
  const withHill = (hill: Partial<Hill> = {}, scenery: Layout['scenery'] = []): Layout => ({
    ...makeLayout(westLoop(), 6, 11, scenery),
    hill: westHill(hill),
  });
  const hillCodes = (layout: Layout): IssueCode[] => codes(layout).filter((c) => c !== 'dangling-port');

  it('accepts a sound hill over a straight run', () => {
    expect(validateLayout(withHill())).toEqual([]);
  });

  it('refuses a hill narrower than three squares across its tunnel', () => {
    const narrow = withHill({ footprint: { col: 1, row: 5, cols: 1, rows: 4 } });
    const issues = validateLayout(narrow).filter((issue) => issue.code === 'hill-footprint');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'hill-footprint', id: 'hill' });
    expect(issues[0]?.message).toContain('at least 3 squares wide');
    expect(issues[0]?.message).toContain('it is 1');
    expect(codes(narrow)).not.toContain('tunnel-span');
  });

  it('accepts a hill five squares wide across its tunnel', () => {
    const shifted = westLoop().map((p) => ({ ...p, col: p.col + 1 }));
    const board = makeLayout(shifted, 8, 11);
    expect(validateLayout(board)).toEqual([]);
    const wide: Layout = { ...board, hill: { ...westHill(), footprint: { col: 0, row: 5, cols: 5, rows: 4 } } };
    expect(validateLayout(wide)).toEqual([]);
  });

  it('accepts a layout whose hill key is missing altogether', () => {
    const layout: Partial<Layout> = { ...withHill() };
    delete layout.hill;
    expect('hill' in layout).toBe(false);
    expect(validateLayout(layout as Layout)).toEqual([]);
  });

  it('refuses a footprint off the table', () => {
    expect(codes(withHill({ footprint: { col: -1, row: 5, cols: 3, rows: 4 } }))).toContain('hill-footprint');
    const issues = validateLayout(withHill({ footprint: { col: 0, row: 8, cols: 3, rows: 4 } }));
    expect(issues).toContainEqual(expect.objectContaining({ code: 'hill-footprint', id: 'hill' }));
    expect(issues.find((i) => i.code === 'hill-footprint')?.message).toContain('sticks out past the edge');
  });

  it('refuses a hill too low or too tall', () => {
    expect(codes(withHill({ height: 0.3 }))).toEqual(['hill-height']);
    expect(codes(withHill({ height: 5 }))).toEqual(['hill-height']);
    expect(codes(withHill({ height: Number.NaN }))).toEqual(['hill-height']);
  });

  it('refuses a tunnel with an unknown piece, a gap or a curve in it', () => {
    expect(codes(withHill({ tunnel: { pieceIds: ['w-5', 'w-6', 'w-7', 'nowhere'] } }))).toContain('tunnel-span');
    expect(codes(withHill({ tunnel: { pieceIds: ['w-5', 'w-6', 'w-8'] } }))).toContain('tunnel-span');
    const curved = validateLayout(withHill({ tunnel: { pieceIds: [...WEST_RUN, 'sw'] } }));
    expect(curved.map((i) => i.code)).toContain('tunnel-span');
    expect(curved.find((i) => i.code === 'tunnel-span')?.message).toContain('one unbroken run of straight track');
  });

  it('refuses a tunnel that leaves the hill or runs off its middle', () => {
    // Three rows long: w-8 is outside it.
    expect(codes(withHill({ footprint: { col: 0, row: 5, cols: 3, rows: 3 }, tunnel: { pieceIds: WEST_RUN } }))).toContain('tunnel-span');
    // Shifted east one column: the run is on its west edge, not its middle.
    const shifted = validateLayout(withHill({ footprint: { col: 1, row: 5, cols: 3, rows: 4 } }));
    expect(shifted.some((i) => i.code === 'tunnel-span' && i.message.includes('middle'))).toBe(true);
  });

  it('refuses a hill longer than its tunnel', () => {
    const issues = validateLayout(withHill({ footprint: { col: 0, row: 5, cols: 3, rows: 5 } }));
    expect(issues.some((i) => i.code === 'tunnel-span' && i.message.includes('start and end where its tunnel does'))).toBe(true);
    // Row 9 carries the south-west curve, now buried.
    expect(issues).toContainEqual(expect.objectContaining({ code: 'tunnel-span', id: 'sw' }));
  });

  it('refuses a straight buried under the hill that is not in the tunnel', () => {
    const issues = validateLayout(withHill({ tunnel: { pieceIds: ['w-5', 'w-6', 'w-7'] } }));
    const buried = issues.filter((i) => i.code === 'tunnel-span' && i.message.includes('buried'));
    expect(buried).toEqual([expect.objectContaining({ id: 'w-8' })]);
  });

  it('refuses a tree under the hill', () => {
    const issues = validateLayout(withHill({}, [{ id: 'oak', kind: 'tree', col: 0, row: 6 }]));
    expect(issues).toEqual([expect.objectContaining({ code: 'scenery-under-hill', id: 'oak' })]);
  });

  it('refuses a road or a station platform under the hill', () => {
    const roadUnder: Layout = { ...withHill(), road: [road('lane', 'straight', 0, 6, 1)] };
    expect(validateLayout(roadUnder)).toEqual([expect.objectContaining({ code: 'road-under-hill', id: 'lane' })]);
    // A platform west of w-6 and w-7 stands on footprint squares (0, 6) and (0, 7).
    const stationUnder: Layout = { ...withHill(), structures: [station(['w-6', 'w-7'], 'W', 'halt')] };
    const issues = validateLayout(stationUnder).filter((i) => i.code === 'station-under-hill');
    expect(issues).toEqual([expect.objectContaining({ id: 'halt' }), expect.objectContaining({ id: 'halt' })]);
    // The same platform beside track outside the hill is fine.
    const beside: Layout = { ...withHill(), structures: [station(['e-6', 'e-7'], 'W', 'halt')] };
    expect(validateLayout(beside)).toEqual([]);
  });

  it('reports a hill whose id is already a piece id', () => {
    expect(validateLayout(withHill({ id: 'w-5' }))).toEqual([expect.objectContaining({ code: 'duplicate-id', id: 'w-5' })]);
  });

  it('does not throw on a malformed hill and reports its footprint', () => {
    for (const bad of ['nope', null, {}, 7]) {
      const layout = { ...makeLayout(westLoop(), 6, 11), hill: bad } as unknown as Layout;
      expect(() => validateLayout(layout)).not.toThrow();
      expect(hillCodes(layout)).toContain('hill-footprint');
    }
    const noIds = { ...makeLayout(westLoop(), 6, 11), hill: { ...westHill(), tunnel: { pieceIds: [1, 2] } } } as unknown as Layout;
    expect(codes(noIds)).toEqual(['tunnel-span']);
  });
});

describe('turnouts', () => {
  const passing = (edit: (pieces: TrackPiece[]) => TrackPiece[] = (p) => p): Layout => makeLayout(edit(passingLoop()), 4, 6);
  const swap = (id: string, change: Partial<TrackPiece>) => (pieces: TrackPiece[]) =>
    pieces.map((p) => (p.id === id ? { ...p, ...change } : p));

  it('accepts a passing loop', () => {
    expect(validateLayout(passing())).toEqual([]);
  });

  it('accepts a lone turnout: its ends are dead ends', () => {
    const lone = makeLayout([{ id: 'x', kind: 'turnout-left', col: 1, row: 1, rotation: 0 }], 3, 3);
    expect(validateLayout(lone)).toEqual([]);
  });

  it('no longer judges a branch joining another turnout on its main side', () => {
    const codesOf = validateLayout(passing(swap('pl-t-s', { kind: 'turnout-right', rotation: 2 }))).map((i) => i.code);
    expect(codesOf).not.toContain('stray-piece');
  });

  it('allows a siding whose two turnouts face the same way', () => {
    // The south turnout turned round: toe N like the north one, branch still W into the siding.
    const issues = validateLayout(passing(swap('pl-t-s', { kind: 'turnout-right', rotation: 1 })));
    expect(issues.map((i) => i.code)).not.toContain('stray-piece');
    expect(issues.every((i) => i.code === 'dangling-port')).toBe(true);
  });

  it('accepts the sample passing loop and a passing loop entered from either end', () => {
    expect(validateLayout(sampleLayout)).toEqual([]);
    const mirrored = passing((pieces) => [...pieces].reverse());
    expect(validateLayout(mirrored)).toEqual([]);
  });

  it('allows a second turnout inside a branch', () => {
    expect(codes(passing(swap('pl-p-3', { kind: 'turnout-left', rotation: 1 })))).not.toContain('stray-piece');
  });

  it('allows a branch that comes back into its own turnout', () => {
    // Turnout-right at (1,1) rotation 1: toe N, through S, branch W. Its branch runs round three curves into its own toe.
    const ring = makeLayout(
      [
        { id: 't', kind: 'turnout-right', col: 1, row: 1, rotation: 1 },
        { id: 'a', kind: 'curve', col: 0, row: 1, rotation: 0 },
        { id: 'b', kind: 'curve', col: 0, row: 0, rotation: 1 },
        { id: 'c', kind: 'curve', col: 1, row: 0, rotation: 2 },
      ],
      3,
      3,
    );
    expect(validateLayout(ring)).toEqual([]);
  });

  it('refuses a detached circle of track beside a passing loop', () => {
    const layout = makeLayout([...passingLoop(), ...circle(5, 0, 'ring')], 8, 6);
    const strays = validateLayout(layout).filter((i) => i.code === 'stray-piece');
    expect(strays.map((i) => i.id).sort()).toEqual(['ring-ne', 'ring-nw', 'ring-se', 'ring-sw']);
    expect(strays[0]?.message).toContain('is not joined to the rest of the track');
  });

  it('reports a stray piece stacked on another square as an overlap only', () => {
    const layout = makeLayout([...circle(0, 0), { id: 'far', kind: 'straight', col: 3, row: 3, rotation: 0 }, { id: 'far2', kind: 'straight', col: 3, row: 3, rotation: 0 }], 4, 4);
    expect(validateLayout(layout).filter((i) => i.id === 'far2').map((i) => i.code)).toEqual(['overlap']);
  });

  it('leaves a dangling branch end as a dead end', () => {
    const issues = validateLayout(passing((pieces) => pieces.filter((p) => p.id !== 'pl-p-3')));
    expect(issues).toEqual([]);
  });

  it('refuses a turnout in the road, a station or a tunnel', () => {
    const inRoad = { ...passing(), road: [road('lane', 'turnout-left' as RoadPiece['kind'], 3, 3, 0)] };
    expect(validateLayout(inRoad)).toContainEqual(expect.objectContaining({ code: 'unknown-kind', id: 'lane' }));
    const inStation = makeLayout(passingLoop(), 4, 6, [], [station(['pl-t-n'], 'W')]);
    expect(codes(inStation)).toContain('station-piece');
    const inTunnel: Layout = {
      ...passing(),
      hill: { id: 'h', footprint: { col: 2, row: 1, cols: 3, rows: 4 }, height: 1, tunnel: { pieceIds: ['pl-t-n', 'pl-e-2'] } },
    };
    expect(codes(inTunnel)).toContain('tunnel-span');
  });

  it('reads a passing loop with numbered ids the same as one with named ids', () => {
    // A stored layout is not trusted to name its pieces with strings; the rest of the checker reads ids as text.
    const numbered = passingLoop().map((p, i) => ({ ...p, id: (i + 1) as unknown as string }));
    expect(validateLayout(makeLayout(numbered, 4, 6))).toEqual([]);
  });

  it('reports a piece stacked on a passing loop square as an overlap only', () => {
    const pieces = passingLoop();
    const extra = { ...(pieces[1] as TrackPiece), id: 'extra' };
    const issues = validateLayout(makeLayout([...pieces, extra], 4, 6)).filter((i) => i.id === 'extra');
    expect(issues.map((i) => i.code)).toEqual(['overlap']);
  });

  it('treats the sample losing a siding piece as two dead ends', () => {
    const broken: Layout = { ...sampleLayout, pieces: sampleLayout.pieces.filter((p) => p.id !== 'p-loop-4') };
    const issues = validateLayout(broken);
    const text = formatIssues(issues);
    // The siding's two halves are now just dead ends; the sample is still one joined network.
    expect(issues).toEqual([]);
    expect(text).toBe('');
  });

  it('shows a dangling piece when the sample turnout becomes a straight', () => {
    const plain: Layout = {
      ...sampleLayout,
      pieces: sampleLayout.pieces.map((p) => (p.id === 't-east-n' ? { ...p, kind: 'straight' as const } : p)),
    };
    expect(validateLayout(plain)).toContainEqual(expect.objectContaining({ code: 'dangling-port', id: 'p-loop-ne' }));
  });
});

describe('station-overlap', () => {
  const run = (prefix: string, row: number, count = 4): TrackPiece[] =>
    Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i}`, kind: 'straight' as const, col: i + 1, row, rotation: 0 as const }));
  const st = (id: string, ids: string[], side: Station['side']): Station => ({ id, kind: 'station', name: id, pieceIds: ids, side });

  it('reports a second station naming a piece the first already serves, once, with the second id', () => {
    const layout = makeLayout(run('a', 1), 8, 4, [], [st('one', ['a-0', 'a-1'], 'S'), st('two', ['a-1', 'a-2'], 'N')]);
    const overlaps = validateLayout(layout).filter((i) => i.code === 'station-overlap');
    expect(overlaps.filter((i) => i.message.includes('track piece'))).toEqual([
      expect.objectContaining({ code: 'station-overlap', id: 'two', message: 'Station "two" shares track piece "a-1" with station "one".' }),
    ]);
  });

  it('reports two platforms on one square (parallel tracks two rows apart, sides facing)', () => {
    const layout = makeLayout([...run('a', 1), ...run('b', 3)], 8, 5, [], [st('one', ['a-0', 'a-1'], 'S'), st('two', ['b-0', 'b-1'], 'N')]);
    const overlaps = validateLayout(layout).filter((i) => i.code === 'station-overlap');
    expect(overlaps).toHaveLength(2);
    expect(overlaps[0]).toEqual(expect.objectContaining({ id: 'two' }));
    expect(overlaps[0]?.message).toContain('platform of station "one"');
  });

  it('is silent for the shipped layout, the terminus line and two stations on separate stretches', () => {
    expect(codes(sampleLayout)).not.toContain('station-overlap');
    expect(codes(terminusLine())).not.toContain('station-overlap');
    const apart = makeLayout(run('a', 1, 6), 8, 4, [], [st('one', ['a-0', 'a-1'], 'S'), st('two', ['a-3', 'a-4'], 'S')]);
    expect(codes(apart)).not.toContain('station-overlap');
  });
});

describe('street furniture', () => {
  const house = { id: 'h', kind: 'building' as const, col: 2, row: 1 };
  const rd: RoadPiece = { id: 'rd', kind: 'straight', col: 1, row: 1, rotation: 1, sidewalks: true };
  const furnished = (items: unknown[], scenery: Layout['scenery'] = [house], roads: RoadPiece[] = [rd]): Layout =>
    ({ ...makeLayout(oval(), 4, 3, scenery, undefined, roads), furniture: items }) as Layout;
  const fence = (id: string, col: number, row: number, side: string = 'N') => ({ id, kind: 'fence', col, row, side });
  const lamp = (id: string, col: number, row: number, side: string = 'W') => ({ id, kind: 'lamp', col, row, side });

  it('accepts a fence on a house and a lamp on a pavement', () => {
    expect(codes(furnished([fence('f', 2, 1, 'N'), lamp('l', 1, 1, 'W')]))).toEqual([]);
  });

  it('refuses a fence on empty grass', () => {
    expect(codes(furnished([fence('f', 2, 2)]))).toEqual(['fence-off-plot']);
  });

  it('refuses a fence on a tree', () => {
    const tree = { id: 't', kind: 'tree' as const, col: 2, row: 1 };
    expect(codes(furnished([fence('f', 2, 1)], [tree]))).toEqual(['fence-off-plot']);
  });

  it('refuses a lamp on grass', () => {
    expect(codes(furnished([lamp('l', 2, 2)]))).toEqual(['lamp-off-pavement']);
  });

  it('refuses a lamp on a straight with no pavement', () => {
    expect(codes(furnished([lamp('l', 1, 1)], [house], [{ ...rd, sidewalks: undefined }]))).toEqual(['lamp-off-pavement']);
  });

  it("refuses a lamp on a road square's open end", () => {
    expect(codes(furnished([lamp('l', 1, 1, 'N')]))).toEqual(['lamp-off-pavement']);
  });

  it('refuses a lamp on a curve', () => {
    expect(codes(furnished([lamp('l', 1, 1)], [house], [{ ...rd, kind: 'curve' }]))).toEqual(['lamp-off-pavement']);
  });

  it('refuses a lamp on a car park, with its own words', () => {
    const park: RoadPiece = { id: 'rd', kind: 'car-park', col: 1, row: 1, rotation: 0, sidewalks: true };
    const found = validateLayout(furnished([lamp('l', 1, 1, 'E')], [house], [park]));
    expect(found.map((issue) => issue.code)).toEqual(['lamp-off-pavement']);
    expect(found[0]?.message).toContain('car park');
  });

  it('refuses two details on one spot, once', () => {
    expect(codes(furnished([lamp('l1', 1, 1), lamp('l2', 1, 1)]))).toEqual(['furniture-overlap']);
  });

  it('refuses a side that is not a heading', () => {
    expect(codes(furnished([fence('f', 2, 1, 'X')]))).toEqual(['furniture-out-of-bounds']);
  });

  it('refuses a fence off the board', () => {
    expect(codes(furnished([fence('f', 9, 9)]))).toEqual(['furniture-out-of-bounds']);
  });

  it('refuses an unknown kind', () => {
    expect(codes(furnished([{ id: 'b', kind: 'bench', col: 2, row: 1, side: 'N' }]))).toEqual(['unknown-kind']);
  });

  it('refuses a fence that shares the house id', () => {
    expect(codes(furnished([fence('h', 2, 1)]))).toEqual(['duplicate-id']);
  });

  it('reads a list that is not a list as none', () => {
    expect(codes({ ...furnished([]), furniture: 'nope' as unknown as Layout['furniture'] })).toEqual([]);
  });

  it('a layout without the key is judged exactly as before', () => {
    const bare = makeLayout(oval(), 4, 3);
    expect(validateLayout(bare)).toEqual(validateLayout({ ...bare, furniture: [] }));
  });
});
