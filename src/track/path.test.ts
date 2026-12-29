import { describe, expect, it } from 'vitest';
import { CELL_SIZE } from './constants';
import { traceLoops } from './connectivity';
import { pieceLength, portPoint } from './geometry';
import { besidePath, buildLoopPath, buildRunPath, type TrackPath } from './path';
import { portsOf } from './pieces';
import { sampleLayout } from '../layouts/sample';
import { stationAlong } from './mainRoute';
import { stationsOf } from './stations';
import { circle, makeLayout, must, oval, passingLoop } from './testLayouts';
import type { Layout, Point2, TrackPiece } from './types';

const dist = (a: Point2, b: Point2): number => Math.hypot(a.x - b.x, a.z - b.z);

function pathOf(layout: Layout): TrackPath {
  const path = buildLoopPath(layout);
  if (!path) throw new Error('expected a loop');
  return path;
}

function expectSamePose(path: TrackPath, a: number, b: number): void {
  const p = path.poseAt(a);
  const q = path.poseAt(b);
  expect(dist(p.point, q.point)).toBeLessThan(1e-9);
  expect(p.tangent.x).toBeCloseTo(q.tangent.x, 9);
  expect(p.tangent.z).toBeCloseTo(q.tangent.z, 9);
}

const layouts: [string, Layout][] = [
  ['circle', makeLayout(circle(0, 0))],
  ['oval of 2', makeLayout(oval(0, 0, 2), 6, 4)],
  ['oval of 3, offset', makeLayout(oval(1, 1, 3), 8, 4)],
];

const pieceById = (layout: Layout, id: string): TrackPiece => {
  const found = layout.pieces.find((p) => p.id === id);
  if (!found) throw new Error(`no piece ${id}`);
  return found;
};

describe('buildLoopPath', () => {
  it('is as long as its pieces add up to', () => {
    expect(pathOf(makeLayout(circle(0, 0))).length).toBeCloseTo(Math.PI, 12);
    expect(pathOf(makeLayout(oval(0, 0, 2), 6, 4)).length).toBeCloseTo(4 + Math.PI, 12);
    for (const [, layout] of layouts) {
      const sum = layout.pieces.reduce((n, p) => n + pieceLength(p), 0);
      expect(pathOf(layout).length).toBeCloseTo(sum, 12);
    }
  });

  it('visits every piece once, in travel order', () => {
    for (const [, layout] of layouts) {
      const path = pathOf(layout);
      expect(path.pieceIds).toEqual(traceLoops(layout)[0]);
      expect(new Set(path.pieceIds)).toEqual(new Set(layout.pieces.map((p) => p.id)));
      expect(path.pieceIds).toHaveLength(layout.pieces.length);
      expect(path.starts).toHaveLength(layout.pieces.length);
      expect(path.starts[0]).toBe(0);
    }
  });

  it('starts where the walk starts, at the first piece’s entry port, turning to leave south', () => {
    const layout = makeLayout(circle(0, 0));
    const first = layout.pieces[0] as TrackPiece;
    const path = pathOf(layout);
    const pose = path.poseAt(0);
    const entry = portPoint(first.col, first.row, portsOf(first)[0]);
    expect(entry).toEqual({ x: 1, z: 0.5 });
    expect(pose.point.x).toBeCloseTo(entry.x, 9);
    expect(pose.point.z).toBeCloseTo(entry.z, 9);
    // c-nw is entered through its E port, heading west, and leaves through
    // its S port, heading south.
    expect(pose.tangent.x).toBeLessThan(-0.99);
    expect(path.poseAt(pieceLength(first) - 1e-9).tangent.z).toBeGreaterThan(0.99);
  });

  it('puts each piece’s midpoint inside that piece’s cell', () => {
    for (const [, layout] of layouts) {
      const path = pathOf(layout);
      path.pieceIds.forEach((id, i) => {
        const p = pieceById(layout, id);
        const { point } = path.poseAt((path.starts[i] ?? NaN) + pieceLength(p) / 2);
        expect(point.x).toBeGreaterThan(p.col * CELL_SIZE);
        expect(point.x).toBeLessThan((p.col + 1) * CELL_SIZE);
        expect(point.z).toBeGreaterThan(p.row * CELL_SIZE);
        expect(point.z).toBeLessThan((p.row + 1) * CELL_SIZE);
      });
    }
  });

  it('leaves no gap or kink at any joint', () => {
    const eps = 1e-6;
    for (const [, layout] of layouts) {
      const path = pathOf(layout);
      for (const s of [...path.starts, path.length]) {
        const before = path.poseAt(s - eps);
        const after = path.poseAt(s + eps);
        expect(dist(before.point, after.point)).toBeLessThanOrEqual(2 * eps + 1e-9);
        expect(before.tangent.x * after.tangent.x + before.tangent.z * after.tangent.z).toBeGreaterThanOrEqual(1 - 1e-6);
      }
    }
  });

  it('never jumps when walked in tiny steps', () => {
    const path = pathOf(makeLayout(oval(1, 1, 3), 8, 4));
    const steps = Math.ceil(path.length / 0.01);
    let previous = path.poseAt(0).point;
    for (let i = 1; i < steps; i += 1) {
      const point = path.poseAt(i * 0.01).point;
      const gap = dist(previous, point);
      expect(gap).toBeGreaterThan(0.0099);
      expect(gap).toBeLessThanOrEqual(0.01 + 1e-9);
      previous = point;
    }
  });

  it('keeps the heading matched to the direction of travel everywhere', () => {
    for (const [, layout] of layouts) {
      const path = pathOf(layout);
      for (let d = 0; d < path.length; d += 0.037) {
        const { tangent, heading } = path.poseAt(d);
        expect(Math.hypot(tangent.x, tangent.z)).toBeCloseTo(1, 9);
        expect(Math.cos(heading)).toBeCloseTo(tangent.x, 9);
        expect(-Math.sin(heading)).toBeCloseTo(tangent.z, 9);
      }
    }
  });

  it('heads east along the bottom straight and west along the reversed top straight', () => {
    const layout = makeLayout(oval(0, 0, 2), 6, 4);
    const path = pathOf(layout);
    const middleOf = (id: string): number => {
      const i = path.pieceIds.indexOf(id);
      expect(i).toBeGreaterThanOrEqual(0);
      return (path.starts[i] ?? NaN) + pieceLength(pieceById(layout, id)) / 2;
    };
    // Bottom row, entered through its W port.
    const bottom = path.poseAt(middleOf('o-bottom-1'));
    expect(bottom.tangent.x).toBeCloseTo(1, 9);
    expect(bottom.tangent.z).toBeCloseTo(0, 9);
    expect(bottom.heading).toBeCloseTo(0, 9);
    // Top row, entered through its E port: the reversed case.
    const top = path.poseAt(middleOf('o-top-1'));
    expect(top.tangent.x).toBeCloseTo(-1, 9);
    expect(top.tangent.z).toBeCloseTo(0, 9);
    expect(Math.abs(top.heading)).toBeCloseTo(Math.PI, 9);
  });

  it('sweeps the heading through a quarter turn across one corner', () => {
    const layout = makeLayout(oval(0, 0, 2), 6, 4);
    const path = pathOf(layout);
    for (const id of ['o-nw', 'o-sw', 'o-se', 'o-ne']) {
      const i = path.pieceIds.indexOf(id);
      const start = path.starts[i] ?? NaN;
      const a = path.poseAt(start + 1e-9).tangent;
      const b = path.poseAt(start + pieceLength(pieceById(layout, id)) - 1e-9).tangent;
      // In and out directions are perpendicular: the heading turns by π/2.
      const turn = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z);
      expect(Math.abs(turn)).toBeCloseTo(Math.PI / 2, 6);
      const ha = path.poseAt(start + 1e-9).heading;
      const hb = path.poseAt(start + pieceLength(pieceById(layout, id)) - 1e-9).heading;
      expect(Math.abs(Math.cos(hb - ha))).toBeLessThan(1e-6);
    }
  });

  it('wraps past a full lap and below zero', () => {
    for (const [, layout] of layouts) {
      const path = pathOf(layout);
      expectSamePose(path, path.length + 0.3, 0.3);
      expectSamePose(path, -0.3, path.length - 0.3);
      expectSamePose(path, path.length, 0);
      expectSamePose(path, 3 * path.length + 0.3, 0.3);
    }
  });

  it('treats a distance that is not finite as the start', () => {
    const path = pathOf(makeLayout(circle(0, 0)));
    expectSamePose(path, Number.NaN, 0);
    expectSamePose(path, Number.POSITIVE_INFINITY, 0);
  });

  it('has no path when there is no loop', () => {
    const run = makeLayout(
      [0, 1, 2].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 0, rotation: 0 as const })),
    );
    expect(buildLoopPath(run)).toBeNull();
    expect(buildLoopPath(makeLayout([]))).toBeNull();
  });

  it('follows the first loop when there are two separate circles', () => {
    const path = pathOf(makeLayout([...circle(0, 0, 'a'), ...circle(2, 2, 'b')]));
    expect(path.pieceIds[0]).toBe('a-nw');
    expect(path.pieceIds.every((id) => id.startsWith('a-'))).toBe(true);
    expect(path.length).toBeCloseTo(Math.PI, 12);
  });
});

describe('buildLoopPath through turnouts', () => {
  const layout = makeLayout(passingLoop(), 4, 6);

  it('lists only the main route and is as long as it, not counting the siding', () => {
    const path = pathOf(layout);
    expect(path.pieceIds).toEqual(traceLoops(layout)[0]);
    expect(path.pieceIds).toHaveLength(16);
    expect(path.pieceIds.some((id) => id.startsWith('pl-p-'))).toBe(false);
    expect(path.length).toBeCloseTo(2 * 2 + 8 + Math.PI, 12);
  });

  it('passes each turnout on the straight through leg', () => {
    const path = pathOf(layout);
    for (const id of ['pl-t-n', 'pl-t-s']) {
      const turnout = pieceById(layout, id);
      const start = path.starts[path.pieceIds.indexOf(id)] ?? NaN;
      for (const f of [0.1, 0.5, 0.9]) {
        const { point, tangent } = path.poseAt(start + f * CELL_SIZE);
        // Travel runs north up the east column: x stays on the cell's centre line.
        expect(point.x).toBeCloseTo(turnout.col + 0.5, 9);
        expect(tangent.z).toBeCloseTo(-1, 9);
      }
    }
  });
});

describe('besidePath', () => {
  const path = pathOf(sampleLayout);
  const station = stationsOf(sampleLayout)[0];
  const span = station ? stationAlong(sampleLayout, station) : undefined;
  if (!span) throw new Error('expected the sample station to have a span');
  const d = span.start + 0.5;

  it('at offset 0 is the centreline pose', () => {
    const pose = path.poseAt(0);
    const at = besidePath(path, 0, 'S', 0);
    expect(at.x).toBeCloseTo(pose.point.x, 12);
    expect(at.z).toBeCloseTo(pose.point.z, 12);
    expect(at.heading).toBe(pose.heading);
  });

  it('adds the offset to z on the south side of a west-east straight', () => {
    const pose = path.poseAt(d);
    const at = besidePath(path, d, 'S', 0.42);
    expect(at.x).toBeCloseTo(pose.point.x, 12);
    expect(at.z - pose.point.z).toBeCloseTo(0.42, 12);
    expect(at.heading).toBe(pose.heading);
  });

  it('subtracts the offset from z on the north side', () => {
    const pose = path.poseAt(d);
    const at = besidePath(path, d, 'N', 0.42);
    expect(at.x).toBeCloseTo(pose.point.x, 12);
    expect(pose.point.z - at.z).toBeCloseTo(0.42, 12);
  });

  it('wraps a distance past the lap the way poseAt does', () => {
    const a = besidePath(path, d + path.length, 'S', 0.3);
    const b = besidePath(path, d, 'S', 0.3);
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.z).toBeCloseTo(b.z, 9);
    expect(a.heading).toBeCloseTo(b.heading, 9);
  });
});

describe('buildRunPath', () => {
  const row = (ids: string[], row = 1): TrackPiece[] =>
    ids.map((id, i) => ({ id, kind: 'straight' as const, col: i, row, rotation: 0 as const }));

  it('is an open path whose length is the pieces added up', () => {
    const run = must(buildRunPath(row(['a', 'b', 'c'])));
    expect(run.length).toBe(3);
    expect(run.pieceIds).toEqual(['a', 'b', 'c']);
    expect(run.starts).toEqual([0, 1, 2]);
    const pose = run.poseAt(0.5);
    expect(pose.point.x).toBeCloseTo(0.5, 9);
    expect(pose.point.z).toBeCloseTo(1.5, 9);
    expect(pose.tangent.x).toBeCloseTo(1, 9);
  });

  it('clamps at both ends instead of wrapping', () => {
    const run = must(buildRunPath(row(['a', 'b', 'c'])));
    expect(run.poseAt(4).point.x).toBeCloseTo(3, 9);
    expect(run.poseAt(-2).point.x).toBeCloseTo(0, 9);
    expect(run.poseAt(Number.NaN).point.x).toBeCloseTo(0, 9);
  });

  it('runs the other way when the pieces are given in the other order', () => {
    const run = must(buildRunPath([...row(['a', 'b', 'c'])].reverse()));
    const pose = run.poseAt(0.5);
    expect(pose.point.x).toBeCloseTo(2.5, 9);
    expect(pose.tangent.x).toBeCloseTo(-1, 9);
  });

  it('takes one piece through its first port, and nothing as no path', () => {
    const one = must(buildRunPath(row(['a'])));
    expect(one.length).toBe(1);
    expect(one.poseAt(0).point.x).toBeCloseTo(0, 9);
    expect(buildRunPath([])).toBeNull();
  });

  it('takes one piece through the given entry edge, its first port when that edge is not one of its ports', () => {
    const east = must(buildRunPath(row(['a']), 'E'));
    expect(east.poseAt(0).point.x).toBeCloseTo(1, 9);
    expect(east.poseAt(0.5).tangent.x).toBeCloseTo(-1, 9);
    expect(must(buildRunPath(row(['a']), 'N')).poseAt(0).point.x).toBeCloseTo(0, 9);
  });

  it('is null for two pieces that are not joined', () => {
    const apart: TrackPiece[] = [
      { id: 'a', kind: 'straight', col: 0, row: 1, rotation: 0 },
      { id: 'b', kind: 'straight', col: 2, row: 1, rotation: 0 },
    ];
    expect(buildRunPath(apart)).toBeNull();
  });
});
