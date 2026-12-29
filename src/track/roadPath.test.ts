import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { roadRoute } from './connectivity';
import { pieceLength } from './geometry';
import { buildRoadPath, type RoadPath } from './roadPath';
import { withEndLevels } from './grade';
import { makeLayout, roadHumpLayout } from './testLayouts';
import type { Layout, Point2, RoadPiece, TrackPiece } from './types';

const dist = (a: Point2, b: Point2): number => Math.hypot(a.x - b.x, a.z - b.z);

function sample(): RoadPath {
  const path = buildRoadPath(sampleLayout);
  if (!path) throw new Error('expected a road');
  return path;
}

const roadPieces = (): RoadPiece[] => sampleLayout.road ?? [];
/** The shape a car drives on a sample road piece: the sample route takes its tee straight through. */
const driven = (piece: RoadPiece): TrackPiece => ({ ...piece, kind: piece.kind === 'tee' ? 'straight' : piece.kind }) as TrackPiece;

describe('buildRoadPath', () => {
  it('is as long as its pieces add up to', () => {
    const route = roadRoute(sampleLayout);
    const expected = route.reduce((sum, id) => sum + pieceLength(driven(roadPieces().find((p) => p.id === id) as RoadPiece)), 0);
    expect(sample().length).toBeCloseTo(expected, 12);
  });

  it('lists the route in driving order', () => {
    expect(sample().pieceIds).toEqual(roadRoute(sampleLayout));
  });

  it('starts at the north edge of the board facing south', () => {
    const pose = sample().poseAt(0);
    expect(pose.point.x).toBeCloseTo(15.5, 9);
    expect(pose.point.z).toBeCloseTo(0, 9);
    expect(pose.tangent.x).toBeCloseTo(0, 9);
    expect(pose.tangent.z).toBeCloseTo(1, 9);
    expect(pose.heading).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('drives straight through the T-junction and leaves the village street as a branch', () => {
    const ids = sample().pieceIds;
    expect(ids).toContain('r-junction');
    expect(ids).not.toContain('r-town-18');
    expect(ids.indexOf('r-south-5')).toBe(ids.indexOf('r-junction') + 1);
  });

  it('ends at the west edge facing west', () => {
    const path = sample();
    const pose = path.poseAt(path.length);
    expect(pose.point.x).toBeCloseTo(0, 9);
    expect(pose.point.z).toBeCloseTo(19.5, 9);
    expect(pose.tangent.x).toBeCloseTo(-1, 9);
    expect(pose.tangent.z).toBeCloseTo(0, 9);
  });

  it('puts each piece midpoint inside that piece cell', () => {
    const path = sample();
    path.pieceIds.forEach((id, i) => {
      const piece = driven(roadPieces().find((p) => p.id === id) as RoadPiece);
      const mid = path.poseAt((path.starts[i] as number) + pieceLength(piece) / 2).point;
      expect(Math.floor(mid.x)).toBe(piece.col);
      expect(Math.floor(mid.z)).toBe(piece.row);
    });
  });

  it('has no gap or kink at any joint', () => {
    const path = sample();
    for (const start of path.starts.slice(1)) {
      const a = path.poseAt(start - 1e-3);
      const b = path.poseAt(start + 1e-3);
      expect(dist(a.point, b.point)).toBeLessThan(2.2e-3);
    }
  });

  it('shifts a lane to the left of travel', () => {
    const path = sample();
    for (const d of [0.5, 3.2, 9, 16]) {
      const base = path.poseAt(d);
      const shifted = path.poseAt(d, 0.125);
      expect(dist(base.point, shifted.point)).toBeCloseTo(0.125, 9);
      const left = { x: base.tangent.z, z: -base.tangent.x };
      expect(left.x * (shifted.point.x - base.point.x) + left.z * (shifted.point.z - base.point.z)).toBeGreaterThan(0);
    }
  });

  it('carries straight on past either end', () => {
    const path = sample();
    const start = path.poseAt(0);
    const before = path.poseAt(-0.5);
    expect(before.point.x).toBeCloseTo(start.point.x - 0.5 * start.tangent.x, 9);
    expect(before.point.z).toBeCloseTo(start.point.z - 0.5 * start.tangent.z, 9);
    const end = path.poseAt(path.length);
    const after = path.poseAt(path.length + 0.5);
    expect(after.point.x).toBeCloseTo(end.point.x + 0.5 * end.tangent.x, 9);
    expect(after.point.z).toBeCloseTo(end.point.z + 0.5 * end.tangent.z, 9);
  });

  it('reads a non-finite distance as 0', () => {
    const path = sample();
    expect(path.poseAt(Number.NaN)).toEqual(path.poseAt(0));
    expect(path.poseAt(Number.POSITIVE_INFINITY)).toEqual(path.poseAt(0));
  });

  it('is null without a road', () => {
    expect(buildRoadPath({ ...sampleLayout, road: [] })).toBeNull();
    const bare: Layout = { ...sampleLayout };
    delete bare.road;
    expect(buildRoadPath(bare)).toBeNull();
  });

  it('turns a quarter when a tee is entered by its stem', () => {
    // A tee at rotation 0 runs through W–E with its stem to the S; come up the stem from the south.
    const layout: Layout = {
      ...makeLayout([]),
      road: [
        { id: 'stem', kind: 'straight', col: 1, row: 1, rotation: 1 },
        { id: 'tee', kind: 'tee', col: 1, row: 0, rotation: 0 },
      ],
    };
    const path = buildRoadPath(layout);
    expect(path).not.toBeNull();
    if (!path) return;
    expect(path.length).toBeCloseTo(1 + Math.PI / 4, 12);
    const turn = Math.abs(path.poseAt(path.length).heading - path.poseAt(0.5).heading);
    expect(turn).toBeCloseTo(Math.PI / 2, 6);
  });

  it('turns a quarter across a straight into a curve', () => {
    const layout: Layout = {
      ...makeLayout([]),
      road: [
        { id: 'a', kind: 'straight', col: 0, row: 0, rotation: 0 },
        { id: 'b', kind: 'curve', col: 1, row: 0, rotation: 3 },
      ],
    };
    const path = buildRoadPath(layout);
    expect(path).not.toBeNull();
    if (!path) return;
    expect(path.length).toBeCloseTo(1 + Math.PI / 4, 12);
    const first = path.poseAt(0.5);
    const last = path.poseAt(path.length);
    const turn = Math.abs(last.heading - first.heading);
    expect(turn).toBeCloseTo(Math.PI / 2, 6);
  });
});

describe('buildRoadPath, a drive ending in a car park', () => {
  it('drives on into the car park and poses inside it', () => {
    const road: RoadPiece[] = [
      { id: 'a', kind: 'straight', col: 0, row: 1, rotation: 0 },
      { id: 'p', kind: 'car-park', col: 1, row: 1, rotation: 0 },
    ];
    const path = buildRoadPath(makeLayout([], 4, 4, [], undefined, road));
    if (!path) throw new Error('expected a drive');
    expect(path.pieceIds).toEqual(['a', 'p']);
    expect(path.length).toBeCloseTo(2, 9);
    const pose = path.poseAt(1.5);
    expect(pose.point.x).toBeGreaterThan(1);
    expect(pose.point.x).toBeLessThan(2);
    expect(pose.point.z).toBeCloseTo(1.5, 9);
  });

  it('never drives into an annex standing beside the car park', () => {
    const road: RoadPiece[] = [
      { id: 'a', kind: 'straight', col: 0, row: 1, rotation: 0 },
      { id: 'p', kind: 'car-park', col: 1, row: 1, rotation: 0 },
      { id: 'x', kind: 'car-park-annex', col: 1, row: 0, rotation: 0 },
    ];
    const path = buildRoadPath(makeLayout([], 4, 4, [], undefined, road));
    if (!path) throw new Error('expected a drive');
    expect(path.pieceIds).toEqual(['a', 'p']);
    expect(path.length).toBeCloseTo(2, 9);
  });
});

describe('road heights on the drive', () => {
  const atMiddle = (path: RoadPath, id: string, lane = 0) => {
    const i = path.pieceIds.indexOf(id);
    const start = path.starts[i] as number;
    const next = path.starts[i + 1] ?? path.length;
    return path.poseAt((start + next) / 2, lane);
  };
  const hump = (): RoadPath => {
    const path = buildRoadPath(roadHumpLayout());
    if (!path) throw new Error('expected a road');
    return path;
  };

  it('rides at 0 off the hump, at the level top on it, and halfway on a ramp', () => {
    const path = hump();
    expect(atMiddle(path, 'rh-0').y).toBe(0);
    expect(atMiddle(path, 'rh-9').y).toBe(0);
    expect(atMiddle(path, 'rh-4').y).toBeCloseTo(0.05, 12);
    expect(atMiddle(path, 'rh-5').y).toBeCloseTo(0.05, 12);
    expect(atMiddle(path, 'rh-3').y).toBeCloseTo(0.025, 12);
  });

  it('tilts atan(0.05) on the ramps with the sign of the change of height along the drive, and not at all elsewhere', () => {
    const path = hump();
    expect(atMiddle(path, 'rh-3').pitch).toBeCloseTo(Math.atan(0.05), 12);
    expect(atMiddle(path, 'rh-6').pitch).toBeCloseTo(-Math.atan(0.05), 12);
    for (const id of ['rh-0', 'rh-4', 'rh-5', 'rh-9']) expect(atMiddle(path, id).pitch).toBe(0);
  });

  it('does not change height with the lane', () => {
    const path = hump();
    expect(atMiddle(path, 'rh-4', 0.1).y).toBe(atMiddle(path, 'rh-4', -0.1).y);
    expect(atMiddle(path, 'rh-3', 0.1).pitch).toBe(atMiddle(path, 'rh-3').pitch);
  });

  it('climbs and descends the reversed west leg of the shipped map and never reports -0', () => {
    const ends: Record<string, [number, number]> = { 'r-west-10': [0, 1], 'r-west-11': [1, 1], 'r-west-12': [1, 1], 'r-west-13': [1, 1], 'r-west-14': [1, 1], 'r-west-15': [1, 0] };
    const layout: Layout = {
      ...sampleLayout,
      road: (sampleLayout.road ?? []).map((p) => (ends[p.id] ? withEndLevels(p, (ends[p.id] as [number, number])[0], (ends[p.id] as [number, number])[1]) : p)),
    };
    const path = buildRoadPath(layout);
    if (!path) throw new Error('expected a road');
    expect(atMiddle(path, 'r-west-15').pitch).toBeGreaterThan(0);
    expect(atMiddle(path, 'r-west-10').pitch).toBeLessThan(0);
    expect(atMiddle(path, 'r-west-12').y).toBeCloseTo(0.05, 12);
    for (const id of ['r-west-20', 'r-west-5', 'r-north-0']) {
      const pose = atMiddle(path, id);
      expect(Object.is(pose.y, 0)).toBe(true);
      expect(Object.is(pose.pitch, 0)).toBe(true);
    }
  });
});
