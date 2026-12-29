import { describe, expect, it } from 'vitest';
import { must } from './testLayouts';
import { CAR_PARK_BAY_DEPTH, CAR_PARK_BAY_WIDTH, CAR_PARK_BAYS, CELL_SIZE, CURVE_RADIUS, CURVE_SEGMENTS, FENCE_END_MARGIN, FENCE_INSET, FENCE_POST_SPACING, ROAD_LINE_WIDTH, ROAD_WIDTH, SIDEWALK_WIDTH, SLEEPER_SPACING, TRACK_GAUGE, TREE_SCATTER } from './constants';
import {
  boardSize,
  bufferStopPlacement,
  embankmentSides,
  fenceLine,
  fencePosts,
  lampSpot,
  carParkBayCentres,
  carParkBays,
  centerlineLifts,
  cellAt,
  cellCenter,
  legsOf,
  offsetCenterline,
  pieceCenterline,
  pieceLength,
  pointAlongRoute,
  routeLength,
  platformFootprint,
  pointAlong,
  portalPlacements,
  portPoint,
  railLines,
  roadCenterline,
  roadEdges,
  roadEmbankmentSides,
  roadLifts,
  roadSurface,
  sidewalkStrips,
  teeLegs,
  scatterInCell,
  sideSign,
  sleeperPlacements,
  tunnelLiningLines,
} from './geometry';
import { divergingPort, headingStep, portsOf, carParkEntrance, carParkSides } from './pieces';
import { WEST_RUN, westLoop } from './testLayouts';
import type { Heading, Point2, Rotation, TrackPiece } from './types';

const EPS = 1e-9;
const ROTATIONS: Rotation[] = [0, 1, 2, 3];
const dist = (a: Point2, b: Point2): number => Math.hypot(a.x - b.x, a.z - b.z);
const piece = (kind: TrackPiece['kind'], rotation: Rotation, col = 2, row = 3): TrackPiece => ({ id: 'p', kind, col, row, rotation });

function expectPoint(actual: Point2 | undefined, expected: Point2): void {
  expect(actual).toBeDefined();
  expect(actual?.x).toBeCloseTo(expected.x, 9);
  expect(actual?.z).toBeCloseTo(expected.z, 9);
}

function polylineLength(points: Point2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += dist(points[i - 1] as Point2, points[i] as Point2);
  return total;
}

/** The arc centre of a curve: the corner of its cell shared by both port edges. */
function arcCentre(p: TrackPiece): Point2 {
  const [a, b] = portsOf(p).map((h) => portPoint(p.col, p.row, h)) as [Point2, Point2];
  const c = cellCenter(p.col, p.row);
  return { x: a.x + b.x - c.x, z: a.z + b.z - c.z };
}

const angleDiff = (a: number, b: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
};

describe('board space', () => {
  it('sizes the board from its cells', () => {
    expect(boardSize({ board: { cols: 8, rows: 6 } })).toEqual({ width: 8 * CELL_SIZE, depth: 6 * CELL_SIZE });
  });

  it('centres a cell half a cell in from its corner', () => {
    expect(cellCenter(0, 0)).toEqual({ x: 0.5, z: 0.5 });
    expect(cellCenter(3, 1)).toEqual({ x: 3.5, z: 1.5 });
  });

  it('puts each port on the midpoint of its edge, north being −z', () => {
    expect(portPoint(1, 1, 'N')).toEqual({ x: 1.5, z: 1 });
    expect(portPoint(1, 1, 'E')).toEqual({ x: 2, z: 1.5 });
    expect(portPoint(1, 1, 'S')).toEqual({ x: 1.5, z: 2 });
    expect(portPoint(1, 1, 'W')).toEqual({ x: 1, z: 1.5 });
  });
});

describe('pieceCenterline', () => {
  it('runs a straight between its two port points, one cell long', () => {
    for (const rotation of ROTATIONS) {
      const p = piece('straight', rotation);
      const line = pieceCenterline(p);
      const [from, to] = portsOf(p);
      expect(line).toHaveLength(2);
      expectPoint(line[0], portPoint(p.col, p.row, from));
      expectPoint(line[1], portPoint(p.col, p.row, to));
      expect(polylineLength(line)).toBeCloseTo(CELL_SIZE, 9);
      expect(pieceLength(p)).toBe(CELL_SIZE);
    }
  });

  it('puts a curve on a quarter circle about the shared corner, port to port, at every rotation', () => {
    for (const rotation of ROTATIONS) {
      const p = piece('curve', rotation);
      const line = pieceCenterline(p);
      const [from, to] = portsOf(p);
      const centre = arcCentre(p);
      expect(line).toHaveLength(CURVE_SEGMENTS + 1);
      for (const point of line) expect(Math.abs(dist(point, centre) - CURVE_RADIUS)).toBeLessThan(EPS);
      expectPoint(line[0], portPoint(p.col, p.row, from));
      expectPoint(line[line.length - 1], portPoint(p.col, p.row, to));
    }
  });
});

describe('pieceLength', () => {
  it('is π/4 cells for a curve and matches its polyline within 0.5%', () => {
    const p = piece('curve', 1);
    expect(pieceLength(p)).toBeCloseTo((Math.PI / 4) * CELL_SIZE, 12);
    const measured = polylineLength(pieceCenterline(p));
    expect(Math.abs(measured - pieceLength(p)) / pieceLength(p)).toBeLessThan(0.005);
  });
});

describe('railLines', () => {
  it('keeps every rail point half a gauge from its centreline point and the rails a gauge apart', () => {
    for (const kind of ['straight', 'curve'] as const) {
      for (const rotation of ROTATIONS) {
        const p = piece(kind, rotation);
        const centre = pieceCenterline(p);
        const [left, right] = railLines(p);
        expect(left).toHaveLength(centre.length);
        expect(right).toHaveLength(centre.length);
        centre.forEach((c, i) => {
          expect(Math.abs(dist(left[i] as Point2, c) - TRACK_GAUGE / 2)).toBeLessThan(EPS);
          expect(Math.abs(dist(right[i] as Point2, c) - TRACK_GAUGE / 2)).toBeLessThan(EPS);
          expect(Math.abs(dist(left[i] as Point2, right[i] as Point2) - TRACK_GAUGE)).toBeLessThan(EPS);
        });
      }
    }
  });

  it('makes a curve’s rails true arcs, one inside and one outside the centreline', () => {
    for (const rotation of ROTATIONS) {
      const p = piece('curve', rotation);
      const centre = arcCentre(p);
      const radii = railLines(p).map((rail) => rail.map((point) => dist(point, centre)));
      const sorted = radii.map((r) => r[0] ?? 0).sort((a, b) => a - b);
      expect(sorted[0]).toBeCloseTo(CURVE_RADIUS - TRACK_GAUGE / 2, 9);
      expect(sorted[1]).toBeCloseTo(CURVE_RADIUS + TRACK_GAUGE / 2, 9);
      for (const rail of radii) for (const r of rail) expect(r).toBeCloseTo(rail[0] ?? 0, 9);
    }
  });
});

describe('sleeperPlacements', () => {
  it('places Math.round(length / spacing) sleepers on each kind', () => {
    for (const kind of ['straight', 'curve'] as const) {
      const p = piece(kind, 0);
      expect(sleeperPlacements(p)).toHaveLength(Math.round(pieceLength(p) / SLEEPER_SPACING));
    }
  });

  it('keeps every sleeper inside its own cell', () => {
    for (const kind of ['straight', 'curve'] as const) {
      for (const rotation of ROTATIONS) {
        const p = piece(kind, rotation);
        for (const s of sleeperPlacements(p)) {
          expect(s.x).toBeGreaterThan(p.col * CELL_SIZE);
          expect(s.x).toBeLessThan((p.col + 1) * CELL_SIZE);
          expect(s.z).toBeGreaterThan(p.row * CELL_SIZE);
          expect(s.z).toBeLessThan((p.row + 1) * CELL_SIZE);
        }
      }
    }
  });

  it('lays a straight’s sleepers at one angle, across the track', () => {
    const sleepers = sleeperPlacements(piece('straight', 0));
    for (const s of sleepers) expect(s.angle).toBeCloseTo(sleepers[0]?.angle ?? NaN, 12);
    // Rotating +x by the angle about +y gives (cos a, −sin a): north–south, across a W–E track.
    const a = sleepers[0]?.angle ?? NaN;
    expect(Math.abs(Math.cos(a))).toBeLessThan(EPS);
    expect(Math.abs(Math.sin(a))).toBeCloseTo(1, 12);
  });

  it('sweeps a curve’s sleepers through a quarter turn', () => {
    for (const rotation of ROTATIONS) {
      const sleepers = sleeperPlacements(piece('curve', rotation));
      const n = sleepers.length;
      const sweep = angleDiff(sleepers[0]?.angle ?? NaN, sleepers[n - 1]?.angle ?? NaN);
      expect(Math.abs(sweep)).toBeCloseTo(((Math.PI / 2) * (n - 1)) / n, 9);
    }
  });

  it('insets the first and last sleepers from the piece ends', () => {
    for (const kind of ['straight', 'curve'] as const) {
      const p = piece(kind, 0);
      const sleepers = sleeperPlacements(p);
      const spacing = pieceLength(p) / sleepers.length;
      const [from, to] = portsOf(p);
      const first = sleepers[0] as Point2;
      const last = sleepers[sleepers.length - 1] as Point2;
      // A chord is never longer than its arc: allow the curve its small shortfall.
      expect(dist(first, portPoint(p.col, p.row, from))).toBeGreaterThan(spacing * 0.49);
      expect(dist(last, portPoint(p.col, p.row, to))).toBeGreaterThan(spacing * 0.49);
      expect(dist(first, portPoint(p.col, p.row, from))).toBeLessThan(spacing * 0.51);
    }
  });
});

describe('pointAlong', () => {
  it('runs from the first port to the second with a unit tangent, along the chord or round the arc', () => {
    for (const kind of ['straight', 'curve'] as const) {
      for (const rotation of ROTATIONS) {
        const p = piece(kind, rotation);
        const [from, to] = portsOf(p).map((h) => portPoint(p.col, p.row, h)) as [Point2, Point2];
        expectPoint(pointAlong(p, 0).point, from);
        expectPoint(pointAlong(p, 1).point, to);
        for (const t of [0, 0.25, 0.5, 1]) {
          const { point, tangent } = pointAlong(p, t);
          expect(Math.abs(Math.hypot(tangent.x, tangent.z) - 1)).toBeLessThan(EPS);
          if (kind === 'curve') {
            const centre = arcCentre(p);
            const radial = { x: point.x - centre.x, z: point.z - centre.z };
            expect(Math.abs(radial.x * tangent.x + radial.z * tangent.z)).toBeLessThan(EPS);
          } else {
            const chord = dist(from, to);
            expect(tangent.x).toBeCloseTo((to.x - from.x) / chord, 9);
            expect(tangent.z).toBeCloseTo((to.z - from.z) / chord, 9);
          }
        }
      }
    }
  });

  it('points a curve’s tangent from its first port towards its second', () => {
    for (const rotation of ROTATIONS) {
      const p = piece('curve', rotation);
      const a = pointAlong(p, 0.5);
      const b = pointAlong(p, 0.5 + 1e-6);
      const step = { x: b.point.x - a.point.x, z: b.point.z - a.point.z };
      expect(step.x * a.tangent.x + step.z * a.tangent.z).toBeGreaterThan(0);
    }
  });
});

describe('road geometry', () => {
  it('runs a north–south road straight from its N port point to its S port point', () => {
    const line = roadCenterline(piece('straight', 1, 17, 8));
    expect(line).toHaveLength(2);
    expectPoint(line[0], portPoint(17, 8, 'N'));
    expectPoint(line[1], portPoint(17, 8, 'S'));
  });

  it('gives a straight road two parallel edges the requested width apart', () => {
    for (const rotation of ROTATIONS) {
      const p = piece('straight', rotation);
      for (const width of [ROAD_WIDTH, 0.03]) {
        const [left, right] = width === ROAD_WIDTH ? roadEdges(p) : roadEdges(p, width);
        expect(left).toHaveLength(2);
        expect(right).toHaveLength(2);
        left.forEach((l, i) => {
          expect(Math.abs(dist(l, right[i] as Point2) - width)).toBeLessThan(EPS);
        });
        // Parallel: both edges run in the same direction.
        const [l0, l1] = left as [Point2, Point2];
        const [r0, r1] = right as [Point2, Point2];
        expect(l1.x - l0.x).toBeCloseTo(r1.x - r0.x, 9);
        expect(l1.z - l0.z).toBeCloseTo(r1.z - r0.z, 9);
      }
    }
  });

  it('scatters a point within TREE_SCATTER / 2 of the cell centre on each axis', () => {
    const centre = cellCenter(5, 7);
    expectPoint(scatterInCell(5, 7, 0.5, 0.5), centre);
    const half = (TREE_SCATTER / 2) * CELL_SIZE;
    expectPoint(scatterInCell(5, 7, 0, 0), { x: centre.x - half, z: centre.z - half });
    expectPoint(scatterInCell(5, 7, 1, 1), { x: centre.x + half, z: centre.z + half });
  });
});

describe('sideSign', () => {
  it('is +1 for the side left of travel and −1 for the right, on both axes', () => {
    // Rotation 0 runs W→E, so left is north; rotation 1 runs N→S, so left is east.
    expect(sideSign(piece('straight', 0), 'N')).toBe(1);
    expect(sideSign(piece('straight', 0), 'S')).toBe(-1);
    expect(sideSign(piece('straight', 1), 'E')).toBe(1);
    expect(sideSign(piece('straight', 1), 'W')).toBe(-1);
    // A reversed piece flips the sign, so the platform still lands on the named side.
    expect(sideSign(piece('straight', 2), 'S')).toBe(1);
    expect(sideSign(piece('straight', 3), 'W')).toBe(1);
  });
});

describe('platformFootprint', () => {
  it('lays a rectangle beside a W–E run on its south side', () => {
    const run = Array.from({ length: 8 }, (_, i) => piece('straight', 0, 8 + i, 1));
    const footprint = platformFootprint(run, 'S', 0.3, 1.4);
    expect(footprint.centre.x).toBeCloseTo(12, 9);
    expect(footprint.centre.z).toBeCloseTo(2.35, 9);
    expect(footprint.length).toBeCloseTo(8, 9);
    expect(footprint.width).toBeCloseTo(1.1, 9);
    expect(footprint.angle).toBeCloseTo(0, 9);
  });

  it('turns a box along a N–S run with its +z towards the platform side', () => {
    const run = [piece('straight', 1, 4, 2), piece('straight', 3, 4, 3)];
    const footprint = platformFootprint(run, 'E', 0.3, 1.4);
    expect(footprint.centre.x).toBeCloseTo(4.5 + 0.85, 9);
    expect(footprint.centre.z).toBeCloseTo(3, 9);
    expect(footprint.length).toBeCloseTo(2, 9);
    expect(footprint.angle).toBeCloseTo(Math.PI / 2, 9);
    // +z rotated by `angle` about +y is (sin, cos): east.
    expect(Math.sin(footprint.angle)).toBeCloseTo(1, 9);
  });
});

describe('portalPlacements', () => {
  const loop = westLoop();
  const span = WEST_RUN.map((id) => loop.find((p) => p.id === id) as TrackPiece);

  it('puts the mouths at the outer ports of a span in travel order, facing out', () => {
    expect(portalPlacements(span)).toEqual([
      { x: 1.5, z: 5, heading: 'N' },
      { x: 1.5, z: 9, heading: 'S' },
    ]);
  });

  it('swaps the two mouths for the same span reversed', () => {
    expect(portalPlacements([...span].reverse())).toEqual([
      { x: 1.5, z: 9, heading: 'S' },
      { x: 1.5, z: 5, heading: 'N' },
    ]);
  });

  it('gives a single straight its two ports in portsOf order', () => {
    expect(portalPlacements([piece('straight', 0, 2, 3)])).toEqual([
      { x: 2, z: 3.5, heading: 'W' },
      { x: 3, z: 3.5, heading: 'E' },
    ]);
  });
});

describe('tunnelLiningLines', () => {
  const loop = westLoop();
  const span = WEST_RUN.map((id) => loop.find((p) => p.id === id) as TrackPiece);

  it('runs the walls either side of the track from mouth to mouth, inset at both ends', () => {
    const [left, right] = tunnelLiningLines(span, 0.25, 0.08);
    // Travelling south (+z), left of travel is east (+x).
    expectPoint(left[0], { x: 1.75, z: 5.08 });
    expectPoint(left[1], { x: 1.75, z: 8.92 });
    expectPoint(right[0], { x: 1.25, z: 5.08 });
    expectPoint(right[1], { x: 1.25, z: 8.92 });
  });

  it('is the full span with no inset, and follows an east–west span too', () => {
    const [left] = tunnelLiningLines(span, 0.25, 0);
    expectPoint(left[0], { x: 1.75, z: 5 });
    expectPoint(left[1], { x: 1.75, z: 9 });
    const [ewLeft, ewRight] = tunnelLiningLines([piece('straight', 0, 2, 3)], 0.25, 0.1);
    expectPoint(ewLeft[0], { x: 2.1, z: 3.25 });
    expectPoint(ewRight[1], { x: 2.9, z: 3.75 });
  });

  it('puts the left wall on the same side as offsetCenterline does', () => {
    const [left] = tunnelLiningLines(span, 0.25, 0);
    const offset = offsetCenterline(span[0] as TrackPiece, 0.25);
    expect(left[0]?.x).toBeCloseTo(offset[0]?.x ?? Number.NaN, 9);
  });
});

describe('turnouts', () => {
  const cell = { col: 3, row: 2 };
  const kinds = ['turnout-left', 'turnout-right'] as const;
  const rotations = [0, 1, 2, 3] as const;
  const near = (a: { x: number; z: number }, b: { x: number; z: number }): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 1e-9;

  it('has one leg for a straight or curve and two for a turnout', () => {
    const straight = { kind: 'straight' as const, ...cell, rotation: 0 as const };
    expect(legsOf(straight)).toEqual([straight]);
    for (const kind of kinds) for (const rotation of rotations) expect(legsOf({ kind, ...cell, rotation })).toHaveLength(2);
  });

  it('shares the toe port point between both legs and ends the branch on its port', () => {
    for (const kind of kinds) {
      for (const rotation of rotations) {
        const turnout = { kind, ...cell, rotation };
        const [toe] = portsOf(turnout);
        const branch = divergingPort(turnout) as Heading;
        const toePoint = portPoint(cell.col, cell.row, toe);
        const [through, diverging] = legsOf(turnout);
        const ends = (leg: typeof turnout): [{ x: number; z: number }, { x: number; z: number }] => {
          const line = pieceCenterline(leg);
          return [line[0] as { x: number; z: number }, line[line.length - 1] as { x: number; z: number }];
        };
        const [t0, t1] = ends(through as typeof turnout);
        const [d0, d1] = ends(diverging as typeof turnout);
        expect([t0, t1].some((p) => near(p, toePoint))).toBe(true);
        expect([d0, d1].some((p) => near(p, toePoint))).toBe(true);
        expect([d0, d1].some((p) => near(p, portPoint(cell.col, cell.row, branch)))).toBe(true);
        // Rails of the branch end half a gauge either side of the branch port's point.
        const rails = railLines(diverging as typeof turnout);
        const branchPoint = portPoint(cell.col, cell.row, branch);
        for (const rail of rails) {
          const ends2 = [rail[0], rail[rail.length - 1]] as { x: number; z: number }[];
          const d = Math.min(...ends2.map((p) => Math.hypot(p.x - branchPoint.x, p.z - branchPoint.z)));
          expect(d).toBeCloseTo(TRACK_GAUGE / 2, 9);
        }
      }
    }
  });

  it('runs the main route straight through: pointAlong equals the straight in the same cell', () => {
    for (const kind of kinds) {
      for (const rotation of rotations) {
        const straight = { kind: 'straight' as const, ...cell, rotation };
        const turnout = { kind, ...cell, rotation };
        for (const t of [0, 0.25, 0.5, 1]) expect(pointAlong(turnout, t)).toEqual(pointAlong(straight, t));
        expect(pointAlong(turnout, 0.5).point).toEqual(cellCenter(cell.col, cell.row));
      }
    }
    expect(pieceLength({ kind: 'turnout-left' })).toBe(CELL_SIZE);
    expect(offsetCenterline({ kind: 'turnout-right', ...cell, rotation: 1 }, 0.1)).toHaveLength(2);
  });

  it('lays 14 sleepers inside its own square, the branch ones well clear of the toe', () => {
    for (const kind of kinds) {
      for (const rotation of rotations) {
        const turnout = { kind, ...cell, rotation };
        const sleepers = sleeperPlacements(turnout);
        expect(sleepers).toHaveLength(14);
        for (const s of sleepers) {
          expect(Math.abs(s.x - (cell.col + 0.5))).toBeLessThanOrEqual(0.5);
          expect(Math.abs(s.z - (cell.row + 0.5))).toBeLessThanOrEqual(0.5);
        }
        const toePoint = portPoint(cell.col, cell.row, portsOf(turnout)[0]);
        for (const s of sleepers.slice(10)) expect(Math.hypot(s.x - toePoint.x, s.z - toePoint.z)).toBeGreaterThanOrEqual(0.25);
      }
    }
  });
});

describe('road tee, surface and sidewalks', () => {
  const tee = (rotation: Rotation) => ({ kind: 'tee' as const, col: 2, row: 3, rotation });
  const inCell = (p: Point2, col = 2, row = 3): boolean =>
    p.x >= col - EPS && p.x <= col + 1 + EPS && p.z >= row - EPS && p.z <= row + 1 + EPS;
  const centre = cellCenter(2, 3);

  it('treats a tee as its through leg for the centre line and edges', () => {
    for (const rotation of ROTATIONS) {
      const straight = { kind: 'straight' as const, col: 2, row: 3, rotation };
      expect(roadCenterline(tee(rotation))).toEqual(roadCenterline(straight));
      expect(roadEdges(tee(rotation))).toEqual(roadEdges(straight));
      expect(teeLegs(tee(rotation)).through.kind).toBe('straight');
    }
  });

  it('gives a tee two surface strips inside the cell, the stem strip from the through kerb to the stem port', () => {
    for (const rotation of ROTATIONS) {
      const strips = roadSurface(tee(rotation));
      expect(strips).toHaveLength(2);
      for (const line of strips.flat(2)) expect(inCell(line)).toBe(true);
      const [left, right] = strips[1] as [Point2[], Point2[]];
      const mid = (a: Point2, b: Point2): Point2 => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      const near = mid(left[0] as Point2, right[0] as Point2);
      const far = mid(left[1] as Point2, right[1] as Point2);
      expect(dist(near, centre)).toBeCloseTo(ROAD_WIDTH / 2, 9);
      expect(far.x).toBeCloseTo(portPoint(2, 3, teeLegs(tee(rotation)).stem).x, 9);
      expect(far.z).toBeCloseTo(portPoint(2, 3, teeLegs(tee(rotation)).stem).z, 9);
    }
  });

  it('gives a straight road one surface strip equal to its edges', () => {
    const p = { kind: 'straight' as const, col: 2, row: 3, rotation: 1 as Rotation };
    expect(roadSurface(p)).toEqual([roadEdges(p)]);
  });

  it('gives a straight road two sidewalk strips, each as wide as a sidewalk and starting at the road edge', () => {
    for (const rotation of ROTATIONS) {
      const p = { kind: 'straight' as const, col: 2, row: 3, rotation };
      const strips = sidewalkStrips(p);
      expect(strips).toHaveLength(2);
      for (const [a, b] of strips) {
        expect(dist(a[0] as Point2, b[0] as Point2)).toBeCloseTo(SIDEWALK_WIDTH, 9);
        const middle = (line: Point2[]): Point2 => ({ x: ((line[0] as Point2).x + (line[1] as Point2).x) / 2, z: ((line[0] as Point2).z + (line[1] as Point2).z) / 2 });
        const nearer = Math.min(dist(middle(a), cellCenter(2, 3)), dist(middle(b), cellCenter(2, 3)));
        expect(nearer).toBeCloseTo(ROAD_WIDTH / 2, 9);
      }
    }
  });

  it('keeps a curve sidewalk strip radii positive', () => {
    for (const rotation of ROTATIONS) {
      const p = { kind: 'curve' as const, col: 2, row: 3, rotation };
      for (const [a, b] of sidewalkStrips(p)) {
        expect(a).toHaveLength(CURVE_SEGMENTS + 1);
        expect(b).toHaveLength(CURVE_SEGMENTS + 1);
      }
      const radii = sidewalkStrips(p).flatMap((strip) => strip.map((line) => dist(line[0] as Point2, offsetCenterline(p, 0)[0] as Point2)));
      expect(Math.min(...radii)).toBeGreaterThan(0);
      expect(CURVE_RADIUS - ROAD_WIDTH / 2 - SIDEWALK_WIDTH).toBeGreaterThan(0);
    }
  });

  it('gives a tee five sidewalk strips clear of both legs and inside the cell', () => {
    for (const rotation of ROTATIONS) {
      const strips = sidewalkStrips(tee(rotation));
      expect(strips).toHaveLength(5);
      const { stem } = teeLegs(tee(rotation));
      const stemPoint = portPoint(2, 3, stem);
      for (const point of strips.flat(2)) {
        expect(inCell(point)).toBe(true);
        // Clear of the through leg's line, and of the stem's line outside the through road's footprint.
        const through = roadCenterline(tee(rotation));
        const a = through[0] as Point2;
        const b = through[1] as Point2;
        const len = dist(a, b);
        const across = Math.abs((b.x - a.x) * (a.z - point.z) - (a.x - point.x) * (b.z - a.z)) / len;
        const alongStem = Math.abs((stemPoint.x - centre.x) * (point.z - centre.z) - (stemPoint.z - centre.z) * (point.x - centre.x)) / 0.5;
        expect(Math.max(across, alongStem)).toBeGreaterThanOrEqual(ROAD_WIDTH / 2 - EPS);
      }
    }
  });
});

describe('pointAlongRoute', () => {
  const turnout = { kind: 'turnout-right' as const, col: 1, row: 1, rotation: 0 as const };

  it('runs a turnout\'s through route from the toe straight across', () => {
    const start = pointAlongRoute(turnout, 'through', false, 0);
    const end = pointAlongRoute(turnout, 'through', false, 1);
    expect(start.point.x).toBeCloseTo(1, 9);
    expect(end.point.x).toBeCloseTo(2, 9);
    expect(start.tangent.x).toBeCloseTo(1, 9);
    expect(routeLength(turnout, 'through')).toBeCloseTo(1, 9);
  });

  it('runs the diverging route from the toe to the branch port', () => {
    const start = pointAlongRoute(turnout, 'diverging', false, 0);
    const end = pointAlongRoute(turnout, 'diverging', false, 1);
    expect(start.point.x).toBeCloseTo(1, 9);
    expect(start.point.z).toBeCloseTo(1.5, 9);
    expect(end.point.x).toBeCloseTo(1.5, 9);
    expect(end.point.z).toBeCloseTo(2, 9);
    expect(end.tangent.z).toBeCloseTo(1, 9);
    expect(routeLength(turnout, 'diverging')).toBeCloseTo((Math.PI / 2) * CURVE_RADIUS, 9);
  });

  it('runs either route the other way, back to the toe, when reversed', () => {
    for (const route of ['through', 'diverging'] as const) {
      const forward = pointAlongRoute(turnout, route, false, 1);
      const back = pointAlongRoute(turnout, route, true, 0);
      expect(back.point.x).toBeCloseTo(forward.point.x, 9);
      expect(back.point.z).toBeCloseTo(forward.point.z, 9);
      expect(back.tangent.x).toBeCloseTo(-forward.tangent.x, 9);
      expect(back.tangent.z).toBeCloseTo(-forward.tangent.z, 9);
    }
  });

  it('matches pointAlong for a plain piece', () => {
    const curve = { kind: 'curve' as const, col: 0, row: 0, rotation: 1 as const };
    expect(pointAlongRoute(curve, null, false, 0.3)).toEqual(pointAlong(curve, 0.3));
    const back = pointAlongRoute(curve, null, true, 0.3);
    expect(back.point.x).toBeCloseTo(pointAlong(curve, 0.7).point.x, 9);
  });
});

describe('road car park', () => {
  const park = (rotation: Rotation) => ({ kind: 'car-park' as const, col: 2, row: 3, rotation });
  const centre = cellCenter(2, 3);

  it('has a surface of one strip covering the whole square, at every rotation', () => {
    for (const rotation of ROTATIONS) {
      const strips = roadSurface(park(rotation));
      expect(strips).toHaveLength(1);
      const [left, right] = strips[0] as [Point2[], Point2[]];
      const corners = [...left, ...right].map((p) => `${p.x.toFixed(6)},${p.z.toFixed(6)}`).sort();
      expect(corners).toEqual(['2.000000,3.000000', '2.000000,4.000000', '3.000000,3.000000', '3.000000,4.000000'].sort());
    }
  });

  it('paints CAR_PARK_BAYS + 1 bay lines on the far half from the entrance, within the cell (outer dividers sit on the side edges, half a line width over)', () => {
    for (const rotation of ROTATIONS) {
      const step = headingStep(carParkEntrance(park(rotation)));
      const SLACK = ROAD_LINE_WIDTH / 2 + EPS;
      const bays = carParkBays(park(rotation));
      expect(bays).toHaveLength(CAR_PARK_BAYS + 1);
      for (const [left, right] of bays) {
        for (const p of [...left, ...right]) {
          expect(p.x).toBeGreaterThanOrEqual(2 - SLACK);
          expect(p.x).toBeLessThanOrEqual(3 + SLACK);
          expect(p.z).toBeGreaterThanOrEqual(3 - SLACK);
          expect(p.z).toBeLessThanOrEqual(4 + SLACK);
          expect((p.x - centre.x) * step.dcol + (p.z - centre.z) * step.drow).toBeLessThanOrEqual(EPS);
        }
        expect(dist(left[0] as Point2, right[0] as Point2)).toBeCloseTo(ROAD_LINE_WIDTH, 9);
        expect(dist(left[0] as Point2, left[1] as Point2)).toBeCloseTo(CAR_PARK_BAY_DEPTH, 9);
      }
    }
  });

  it('turns the bays with the piece', () => {
    const turn = (p: Point2): Point2 => ({ x: centre.x - (p.z - centre.z), z: centre.z + (p.x - centre.x) });
    const zero = carParkBays(park(0));
    const one = carParkBays(park(1));
    zero.forEach(([left, right], i) => {
      const [l1, r1] = one[i] as [Point2[], Point2[]];
      left.map(turn).forEach((p, j) => {
        expect(p.x).toBeCloseTo((l1[j] as Point2).x, 9);
        expect(p.z).toBeCloseTo((l1[j] as Point2).z, 9);
      });
      right.map(turn).forEach((p, j) => {
        expect(p.x).toBeCloseTo((r1[j] as Point2).x, 9);
        expect(p.z).toBeCloseTo((r1[j] as Point2).z, 9);
      });
    });
  });

  it('has an aisle for a centre line, from the entrance port to the centre, and no sidewalks', () => {
    for (const rotation of ROTATIONS) {
      expect(roadCenterline(park(rotation))).toEqual([portPoint(2, 3, carParkEntrance(park(rotation))), centre]);
      expect(sidewalkStrips(park(rotation))).toEqual([]);
    }
  });

  const annex = (rotation: Rotation) => ({ ...park(rotation), kind: 'car-park-annex' as const });

  it('draws an annex exactly as a car park at the same cell and rotation', () => {
    for (const rotation of ROTATIONS) {
      expect(roadSurface(annex(rotation))).toEqual(roadSurface(park(rotation)));
      expect(carParkBays(annex(rotation))).toEqual(carParkBays(park(rotation)));
      expect(sidewalkStrips(annex(rotation))).toEqual([]);
    }
  });

  it('gives an annex an aisle across it between its two side ports', () => {
    for (const rotation of ROTATIONS) {
      const [a, b] = carParkSides(annex(rotation));
      expect(roadCenterline(annex(rotation))).toEqual([portPoint(2, 3, a), portPoint(2, 3, b)]);
    }
  });

  it('lists CAR_PARK_BAYS bay centres, each midway between consecutive dividers', () => {
    for (const rotation of ROTATIONS) {
      const step = headingStep(carParkEntrance(park(rotation)));
      const centres = carParkBayCentres(park(rotation));
      const bays = carParkBays(park(rotation));
      expect(centres).toHaveLength(CAR_PARK_BAYS);
      centres.forEach((c, k) => {
        expect(c.x).toBeGreaterThan(2);
        expect(c.x).toBeLessThan(3);
        expect(c.z).toBeGreaterThan(3);
        expect(c.z).toBeLessThan(4);
        expect((c.x - centre.x) * step.dcol + (c.z - centre.z) * step.drow).toBeLessThan(0);
        for (const divider of [k, k + 1]) {
          const [left, right] = bays[divider] as [Point2[], Point2[]];
          const corners = [...left, ...right];
          const middle = { x: corners.reduce((sum, p) => sum + p.x, 0) / 4, z: corners.reduce((sum, p) => sum + p.z, 0) / 4 };
          expect(dist(c, middle)).toBeCloseTo(CAR_PARK_BAY_WIDTH / 2, 9);
        }
      });
      expect(carParkBayCentres(annex(rotation))).toEqual(centres);
    }
  });

  it('paints one row of 2 * CAR_PARK_BAYS bays across a car park and its annex, with no seam', () => {
    const side = (rotation: Rotation) => ({ kind: 'car-park-annex' as const, col: 3, row: 3, rotation });
    for (const rotation of ROTATIONS) {
      const pieces = [park(rotation), rotation === 0 ? { ...side(rotation), col: 2, row: 4 } : rotation === 1 ? { ...side(rotation), col: 1 } : rotation === 2 ? { ...side(rotation), col: 2, row: 2 } : { ...side(rotation), col: 3 }];
      const entrance = headingStep(carParkEntrance(park(rotation)));
      // Position along the row, across the entrance axis.
      const along = (p: Point2): number => (entrance.dcol !== 0 ? p.z : p.x);
      const dividers = pieces.flatMap((piece) => carParkBays(piece).map(([left, right]) => along({ x: ((left[0] as Point2).x + (right[0] as Point2).x) / 2, z: ((left[0] as Point2).z + (right[0] as Point2).z) / 2 })));
      const distinct = [...new Set(dividers.map((d) => d.toFixed(6)))].map(Number).sort((a, b) => a - b);
      expect(distinct).toHaveLength(2 * CAR_PARK_BAYS + 1);
      distinct.slice(1).forEach((d, i) => expect(d - (distinct[i] as number)).toBeCloseTo(CAR_PARK_BAY_WIDTH, 6));
      const centres = pieces.flatMap(carParkBayCentres).map(along).sort((a, b) => a - b);
      expect(centres).toHaveLength(2 * CAR_PARK_BAYS);
      centres.forEach((c, i) => expect(c).toBeCloseTo(((distinct[i] as number) + (distinct[i + 1] as number)) / 2, 6));
    }
  });

  it('turns the bay centres with the piece', () => {
    const turn = (p: Point2): Point2 => ({ x: centre.x - (p.z - centre.z), z: centre.z + (p.x - centre.x) });
    const zero = carParkBayCentres(park(0));
    const one = carParkBayCentres(park(1));
    zero.forEach((p, i) => {
      expect(turn(p).x).toBeCloseTo((one[i] as Point2).x, 9);
      expect(turn(p).z).toBeCloseTo((one[i] as Point2).z, 9);
    });
  });
});

describe('cellAt', () => {
  const board = { cols: 5, rows: 4 };

  it('finds the cell a centre belongs to, for every cell', () => {
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) expect(cellAt(cellCenter(col, row), board)).toEqual({ col, row });
    }
  });

  it('floors a point just inside an edge to that cell', () => {
    expect(cellAt({ x: 2 - 1e-9, z: 0 }, board)).toEqual({ col: 1, row: 0 });
    expect(cellAt({ x: 2, z: 0 }, board)).toEqual({ col: 2, row: 0 });
  });

  it('is null on the east and south edges and past them', () => {
    expect(cellAt({ x: 5, z: 1 }, board)).toBeNull();
    expect(cellAt({ x: 1, z: 4 }, board)).toBeNull();
    expect(cellAt({ x: 9, z: 9 }, board)).toBeNull();
  });

  it('is null for a negative or non-finite coordinate', () => {
    expect(cellAt({ x: -0.1, z: 1 }, board)).toBeNull();
    expect(cellAt({ x: 1, z: -0.1 }, board)).toBeNull();
    expect(cellAt({ x: Number.NaN, z: 1 }, board)).toBeNull();
  });
});

describe('bufferStopPlacement', () => {
  const straight: TrackPiece = { id: 's', kind: 'straight', col: 2, row: 1, rotation: 0 };

  it('stands a straight\'s buffer stop 0.2 in from the port, tangent out through it', () => {
    const east = must(bufferStopPlacement(straight, 'E'));
    expect(east.point.x).toBeCloseTo(2.8, 9);
    expect(east.point.z).toBeCloseTo(1.5, 9);
    expect(east.tangent).toEqual({ x: 1, z: 0 });
    const west = must(bufferStopPlacement(straight, 'W'));
    expect(west.point.x).toBeCloseTo(2.2, 9);
    expect(west.tangent.x).toBeCloseTo(-1, 9);
  });

  it('puts a curve\'s buffer stop on its centreline, 0.2 of arc from the port', () => {
    const curve: TrackPiece = { id: 'c', kind: 'curve', col: 1, row: 1, rotation: 0 };
    const placed = must(bufferStopPlacement(curve, 'N'));
    const [a] = portsOf(curve);
    expect(a).toBe('N');
    const start = { x: 1.5, z: 1 };
    // A quarter circle of radius 0.5: 0.2 of arc is a chord of 2 · 0.5 · sin(0.2 / 1).
    expect(Math.hypot(placed.point.x - start.x, placed.point.z - start.z)).toBeCloseTo(2 * 0.5 * Math.sin(0.2), 9);
    expect(Math.hypot(placed.tangent.x, placed.tangent.z)).toBeCloseTo(1, 9);
    expect(placed.tangent.z).toBeLessThan(0);
  });

  it('measures a turnout\'s branch port along the diverging leg', () => {
    const turnout: TrackPiece = { id: 't', kind: 'turnout-right', col: 5, row: 1, rotation: 0 };
    const placed = must(bufferStopPlacement(turnout, 'S'));
    const leg = pointAlongRoute(turnout, 'diverging', false, 1 - 0.2 / routeLength(turnout, 'diverging'));
    expect(placed.point.x).toBeCloseTo(leg.point.x, 9);
    expect(placed.point.z).toBeCloseTo(leg.point.z, 9);
    expect(placed.point.z).toBeGreaterThan(1.5);
  });

  it('gives nothing for a port the piece lacks', () => {
    expect(bufferStopPlacement(straight, 'N')).toBeNull();
  });
});

describe('slopes in the geometry', () => {
  const flat = { kind: 'straight', col: 3, row: 1, rotation: 0 } as const;
  const sloped = { ...flat, level: 2, rise: 1 };

  it('lifts a sloped straight by its end heights and a curve or flat piece by nothing', () => {
    expect(centerlineLifts(sloped)).toEqual([0.1, 0.15].map((v) => expect.closeTo(v, 12)));
    expect(centerlineLifts(flat)).toEqual([0, 0]);
    const curve = centerlineLifts({ kind: 'curve', col: 0, row: 0, rotation: 0, level: 1 });
    expect(curve).toHaveLength(CURVE_SEGMENTS + 1);
    expect(curve.every((v) => v === 0)).toBe(true);
  });

  it('lifts sleepers monotonically along a climb and leaves flat sleepers without a lift', () => {
    const ys = sleeperPlacements(sloped).map((p) => p.y ?? 0);
    expect(ys.length).toBeGreaterThan(2);
    for (let i = 1; i < ys.length; i += 1) expect(ys[i]).toBeGreaterThan(ys[i - 1] as number);
    expect(sleeperPlacements(flat).every((p) => p.y === undefined)).toBe(true);
  });

  it('draws no embankment for a flat straight, a curve or a turnout', () => {
    expect(embankmentSides(flat, 0.21)).toBeNull();
    expect(embankmentSides({ kind: 'curve', col: 0, row: 0, rotation: 0, level: 1 }, 0.21)).toBeNull();
  });

  it('puts the feet of a raised straight on the grass inside its square and the tops at the end heights', () => {
    const sides = must(embankmentSides({ ...flat, level: 11, rise: 1 }, 0.21));
    for (const side of sides) {
      for (const p of side.foot) {
        expect(p.y).toBe(0);
        expect(Math.abs(p.z - (flat.row + 0.5))).toBeLessThanOrEqual(0.5 + 1e-12);
      }
      expect(side.top[0].y).toBeCloseTo(0.55, 12);
      expect(side.top[1].y).toBeCloseTo(0.6, 12);
      expect(Math.abs(side.top[0].z - (flat.row + 0.5))).toBeCloseTo(0.21, 12);
    }
    const low = must(embankmentSides(sloped, 0.21));
    expect(Math.abs((low[0].foot[0].z) - (flat.row + 0.5))).toBeCloseTo(0.21 + 0.1, 12);
    expect(low[0].top[0].x).toBeCloseTo(flat.col, 12);
    expect(low[0].top[1].x).toBeCloseTo(flat.col + 1, 12);
  });
});

describe('road heights', () => {
  const straight = { kind: 'straight' as const, col: 3, row: 2, rotation: 0 as const };

  it('lifts a raised straight to its two end heights and nothing else', () => {
    expect(roadLifts({ ...straight, level: 1, rise: 1 })).toEqual([0.05, 0.1]);
    expect(roadLifts(straight)).toBeUndefined();
    for (const kind of ['curve', 'tee', 'car-park'] as const) expect(roadLifts({ ...straight, kind, level: 1 })).toBeUndefined();
  });

  it('gives no bank for flat road, a curve, a tee or a car park', () => {
    expect(roadEmbankmentSides(straight)).toBeNull();
    for (const kind of ['curve', 'tee', 'car-park'] as const) expect(roadEmbankmentSides({ ...straight, kind, level: 1 })).toBeNull();
  });

  it('puts the bank of a raised straight inside its square, from the road edge up to its heights', () => {
    for (const [sidewalks, half] of [[false, ROAD_WIDTH / 2], [true, ROAD_WIDTH / 2 + SIDEWALK_WIDTH]] as const) {
      const sides = must(roadEmbankmentSides({ ...straight, level: 1, rise: 0, sidewalks }));
      for (const side of sides) {
        for (const [i, top] of side.top.entries()) {
          expect(top.y).toBeCloseTo(0.05, 12);
          expect(Math.abs(top.z - 2.5)).toBeCloseTo(half, 12);
          const foot = must(side.foot[i]);
          expect(foot.y).toBe(0);
          expect(Math.abs(foot.z - 2.5)).toBeGreaterThan(half);
          expect(Math.abs(foot.z - 2.5)).toBeLessThanOrEqual(CELL_SIZE / 2 + 1e-9);
          expect(foot.x).toBeGreaterThanOrEqual(3);
          expect(foot.x).toBeLessThanOrEqual(4);
        }
      }
    }
  });
});

describe('fenceLine / fencePosts / lampSpot', () => {
  const sides: Heading[] = ['N', 'E', 'S', 'W'];

  it('runs a fence along the inside of its edge, short of both corners', () => {
    const edge = { N: { axis: 'z', at: 3 + FENCE_INSET }, S: { axis: 'z', at: 4 - FENCE_INSET }, W: { axis: 'x', at: 2 + FENCE_INSET }, E: { axis: 'x', at: 3 - FENCE_INSET } } as const;
    for (const side of sides) {
      const { from, to } = fenceLine({ col: 2, row: 3, side });
      const { axis, at } = edge[side];
      expect(from[axis]).toBeCloseTo(at, 9);
      expect(to[axis]).toBeCloseTo(at, 9);
      const along = axis === 'z' ? 'x' : 'z';
      const base = axis === 'z' ? 2 : 3;
      expect(from[along]).toBeCloseTo(base + FENCE_END_MARGIN, 9);
      expect(to[along]).toBeCloseTo(base + CELL_SIZE - FENCE_END_MARGIN, 9);
      for (const end of [from, to]) {
        expect(end.x).toBeGreaterThan(2);
        expect(end.x).toBeLessThan(3);
        expect(end.z).toBeGreaterThan(3);
        expect(end.z).toBeLessThan(4);
      }
    }
  });

  it('spaces fence posts evenly from one end to the other', () => {
    for (const side of sides) {
      const item = { col: 2, row: 3, side };
      const { from, to } = fenceLine(item);
      const posts = fencePosts(item);
      // 0.9 long at about 0.12 apart: eight gaps, nine posts.
      expect(posts).toHaveLength(9);
      expect(Math.abs((CELL_SIZE - 2 * FENCE_END_MARGIN) / FENCE_POST_SPACING - 8)).toBeLessThan(1);
      expect(posts[0]).toEqual(from);
      expect(posts[posts.length - 1]).toEqual(to);
      const gaps = posts.slice(1).map((post, n) => Math.hypot(post.x - must(posts[n]).x, post.z - must(posts[n]).z));
      for (const gap of gaps) expect(gap).toBeCloseTo(must(gaps[0]), 9);
    }
  });

  it('puts a lamp in the middle of the pavement strip on its side', () => {
    const straight = { kind: 'straight', col: 18, row: 3, rotation: 1 } as const;
    expect(lampSpot(straight, 'W').x).toBeCloseTo(18.2, 9);
    expect(lampSpot(straight, 'W').z).toBeCloseTo(3.5, 9);
    expect(lampSpot(straight, 'E').x).toBeCloseTo(18.8, 9);
    expect(lampSpot(straight, 'E').z).toBeCloseTo(3.5, 9);
    const tee = { kind: 'tee', col: 18, row: 4, rotation: 2 } as const;
    expect(lampSpot(tee, 'S').x).toBeCloseTo(18.5, 9);
    expect(lampSpot(tee, 'S').z).toBeCloseTo(4.8, 9);
    const [a, b] = roadCenterline(straight) as [Point2, Point2];
    for (const side of ['W', 'E'] as Heading[]) {
      const spot = lampSpot(straight, side);
      // The straight runs N–S along x = 18.5, so the distance is across x.
      const across = Math.abs(spot.x - a.x);
      expect(a.x).toBeCloseTo(b.x, 9);
      expect(across).toBeGreaterThan(ROAD_WIDTH / 2);
      expect(across).toBeLessThan(ROAD_WIDTH / 2 + SIDEWALK_WIDTH);
    }
  });
});
