import { describe, expect, it } from 'vitest';
import {
  COAT_COUNT,
  IDLE_SWAY,
  headingToRotation,
  idleYaw,
  MIN_WALK,
  PERSON_SPACING,
  planPeople,
  scatterClear,
  segmentDistance,
  type StationFurniture,
  STANDING_BAND,
  WALK_CLEARANCE,
  walkerBays,
  walkerPose,
  type WalkRoute,
} from './people';

/** The sample station's numbers: an 8-long, 1.1-deep platform. */
const NEAR = -0.55;
const FAR = 0.55;
const furniture = (withForecourt = true): StationFurniture => ({
  length: 8,
  nearEdge: NEAR,
  farEdge: FAR,
  benches: [-0.9, 0, 0.9].map((x) => ({ x, z: NEAR + 0.4, length: 0.3, depth: 0.1 })),
  obstacles: [
    ...[-0.9, 0, 0.9].map((x) => ({ x, z: NEAR + 0.35, radius: 0.22 })),
    { x: -3.4, z: NEAR + 0.4, radius: 0.08 },
    { x: 3.4, z: NEAR + 0.4, radius: 0.08 },
    { x: 2.5, z: NEAR + 0.5, radius: 0.3 },
    { x: -1.45, z: NEAR + 0.18, radius: 0.06 },
    { x: 1.45, z: NEAR + 0.18, radius: 0.06 },
    { x: -1.45, z: NEAR + 0.48, radius: 0.06 },
    { x: 1.45, z: NEAR + 0.48, radius: 0.06 },
  ],
  forecourt: withForecourt ? { minX: -3.8, maxX: 3.8, minZ: FAR + 0.2, maxZ: FAR + 1 } : undefined,
});

const route: WalkRoute = { from: { x: 0, z: 0 }, to: { x: 0.6, z: 0.8 }, speed: 0.2, pause: 1.5, phase: 0 };
const roleOf = (role: string) => planPeople('st', furniture()).filter((p) => p.role === role);

describe('planPeople', () => {
  it('is the same list every time (deterministic)', () => {
    expect(planPeople('st', furniture())).toEqual(planPeople('st', furniture()));
  });

  it('plans 6 standing, 4 sitting and 5 walking people', () => {
    expect([roleOf('standing').length, roleOf('sitting').length, roleOf('walking').length]).toEqual([6, 4, 5]);
  });

  it('plans no walkers without a forecourt', () => {
    const people = planPeople('st', furniture(false));
    expect(people.filter((p) => p.role === 'walking')).toHaveLength(0);
    expect(people).toHaveLength(10);
  });

  it('keeps standing people in the band, apart from each other and clear of the furniture', () => {
    const standing = roleOf('standing');
    for (const [i, p] of standing.entries()) {
      expect(p.z).toBeGreaterThanOrEqual(NEAR + STANDING_BAND.near);
      expect(p.z).toBeLessThanOrEqual(NEAR + STANDING_BAND.far);
      for (const o of furniture().obstacles) expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThanOrEqual(o.radius);
      for (const q of standing.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(PERSON_SPACING);
    }
  });

  it('seats each sitter on a bench, never twice in one seat', () => {
    const benches = furniture().benches;
    const sitting = roleOf('sitting');
    for (const p of sitting) {
      const bench = benches.find((b) => Math.abs(p.x - b.x) <= b.length / 2);
      expect(bench).toBeDefined();
      expect(p.z).toBe(bench?.z);
    }
    expect(new Set(sitting.map((p) => `${p.x}`)).size).toBe(4);
  });

  it('puts every walker inside the forecourt on a line at least 0.4 long', () => {
    for (const p of roleOf('walking')) {
      const r = p.route;
      expect(r).toBeDefined();
      if (!r) continue;
      for (const end of [r.from, r.to]) {
        expect(end.x).toBeGreaterThanOrEqual(-3.8);
        expect(end.x).toBeLessThanOrEqual(3.8);
        expect(end.z).toBeGreaterThanOrEqual(FAR + 0.2);
        expect(end.z).toBeLessThanOrEqual(FAR + 1);
      }
      expect(Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z)).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('gives every person a valid coat and trousers index', () => {
    for (const p of planPeople('st', furniture())) {
      expect(p.coat).toBeGreaterThanOrEqual(0);
      expect(p.coat).toBeLessThan(COAT_COUNT);
      expect([0, 1]).toContain(p.trousers);
    }
  });
});

describe('walkerPose', () => {
  const len = 1;
  it('starts at the from end and dwells there for the pause', () => {
    expect(walkerPose(route, 0)).toMatchObject({ x: 0, z: 0 });
    expect(walkerPose(route, route.pause / 2)).toMatchObject({ x: 0, z: 0 });
  });

  it('reaches the to end after the pause and the walk', () => {
    const pose = walkerPose(route, route.pause + len / route.speed);
    expect(pose.x).toBeCloseTo(0.6, 6);
    expect(pose.z).toBeCloseTo(0.8, 6);
  });

  it('faces the direction of travel, and the opposite way back', () => {
    const out = walkerPose(route, route.pause + 1);
    expect(out.yaw).toBeCloseTo(Math.atan2(-0.8, 0.6), 9);
    const back = walkerPose(route, 2 * route.pause + len / route.speed + 1);
    expect(Math.cos(back.yaw - out.yaw)).toBeCloseTo(-1, 9);
  });

  it('comes back to the start after a full period', () => {
    const period = 2 * (route.pause + len / route.speed);
    expect(walkerPose(route, period).x).toBeCloseTo(0, 9);
  });
});

describe('placement yaw', () => {
  it('is the figure rotation for a walker too: the rest heading turned to face local +z', () => {
    for (const p of roleOf('walking')) {
      const r = p.route;
      if (!r) throw new Error('no route');
      const at0 = walkerPose({ ...r, phase: 0 }, 0);
      expect(Math.cos(p.yaw - headingToRotation(at0.yaw))).toBeCloseTo(1, 9);
      // Rotating +z by the stored yaw gives the direction of travel.
      expect(Math.sin(p.yaw)).toBeCloseTo((r.to.x - r.from.x) / Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z), 9);
    }
  });
});

describe('idleYaw', () => {
  it('stays within the sway of its base', () => {
    for (let s = 0; s < 20; s += 0.7) expect(Math.abs(idleYaw(1, 0.3, s) - 1)).toBeLessThanOrEqual(IDLE_SWAY + 1e-12);
  });
});

describe('scatterClear', () => {
  it('drops people rather than overlapping them in a rect too small for the count', () => {
    const points = scatterClear(10, { minX: 0, maxX: 0.1, minZ: 0, maxZ: 0.1 }, [], PERSON_SPACING, 'x');
    expect(points.length).toBeLessThan(10);
    for (const [i, p] of points.entries()) {
      for (const q of points.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(PERSON_SPACING);
    }
  });
});

describe('segmentDistance', () => {
  const P = (x: number, z: number) => ({ x, z });
  it('is 0 for crossing segments', () => {
    expect(segmentDistance(P(0, 0), P(1, 1), P(0, 1), P(1, 0))).toBe(0);
  });
  it('is the gap between parallel segments', () => {
    expect(segmentDistance(P(0, 0), P(1, 0), P(0, 0.3), P(1, 0.3))).toBeCloseTo(0.3, 9);
  });
  it('measures an endpoint to an interior point', () => {
    expect(segmentDistance(P(0, 0), P(1, 0), P(0.5, 0.4), P(0.5, 1))).toBeCloseTo(0.4, 9);
  });
  it('measures the gap between collinear segments end to end', () => {
    expect(segmentDistance(P(0, 0), P(1, 0), P(1.25, 0), P(2, 0))).toBeCloseTo(0.25, 9);
  });
  it('treats a zero-length segment as a point', () => {
    expect(segmentDistance(P(0.5, 0.2), P(0.5, 0.2), P(0, 0), P(1, 0))).toBeCloseTo(0.2, 9);
  });
  it('is symmetric', () => {
    const [a, b, c, d] = [P(0, 0), P(1, 0.2), P(0.3, 0.9), P(1.4, 0.5)];
    expect(segmentDistance(a, b, c, d)).toBe(segmentDistance(c, d, a, b));
  });
});

describe('walkerBays', () => {
  const rect = { minX: -3.8, maxX: 3.8, minZ: FAR + 0.2, maxZ: FAR + 1 };
  it('splits the sample rect into five bays a clearance apart', () => {
    const bays = walkerBays(rect, 5, MIN_WALK, WALK_CLEARANCE);
    expect(bays).toHaveLength(5);
    expect(bays.at(0)?.minX).toBe(rect.minX);
    expect(bays.at(-1)?.maxX).toBeCloseTo(rect.maxX, 9);
    for (const [i, b] of bays.entries()) {
      const prev = bays[i - 1];
      expect(b.maxX - b.minX).toBeGreaterThanOrEqual(MIN_WALK);
      expect(b.minZ).toBe(rect.minZ);
      expect(b.maxZ).toBe(rect.maxZ);
      if (prev) expect(b.minX - prev.maxX).toBeCloseTo(WALK_CLEARANCE, 9);
    }
  });
  it('gives one bay to a 0.6-wide rect and none to a 0.3-wide one', () => {
    expect(walkerBays({ ...rect, minX: -0.3, maxX: 0.3 }, 5, MIN_WALK, WALK_CLEARANCE)).toHaveLength(1);
    expect(walkerBays({ ...rect, minX: 0, maxX: 0.3 }, 5, MIN_WALK, WALK_CLEARANCE)).toEqual([]);
  });
});

describe('walker separation', () => {
  const withForecourt = (forecourt: StationFurniture['forecourt']): StationFurniture => ({ ...furniture(), forecourt });
  const bare = { minX: -3.8, maxX: 3.8, minZ: FAR + 0.2, maxZ: FAR + 1 };
  const pavement = { minX: -3.8, maxX: 3.8, minZ: FAR + 0.27, maxZ: FAR + 0.33 };
  const walkersOf = (id: string, f: StationFurniture) => planPeople(id, f).filter((p) => p.role === 'walking');

  it('keeps every pair of lines at the clearance for 50 stations on both rect shapes', () => {
    for (const rect of [bare, pavement]) {
      for (let i = 0; i < 50; i += 1) {
        const walkers = walkersOf(`st-${i}`, withForecourt(rect));
        expect(walkers).toHaveLength(5);
        for (const [a, wa] of walkers.entries()) {
          for (const wb of walkers.slice(a + 1)) {
            const [ra, rb] = [wa.route, wb.route];
            expect(ra && rb).toBeTruthy();
            const d = ra && rb ? segmentDistance(ra.from, ra.to, rb.from, rb.to) : -1;
            expect(d).toBeGreaterThanOrEqual(WALK_CLEARANCE - 1e-9);
          }
        }
      }
    }
  });

  it('is never closer than the clearance at any sampled moment', () => {
    const walkers = walkersOf('st', furniture()).flatMap((w) => (w.route ? [w.route] : []));
    for (const seconds of [0, 0.7, 1.5, 3, 4.6, 7, 11, 19, 31, 60]) {
      const at = walkers.map((r) => walkerPose(r, seconds));
      for (const [i, a] of at.entries()) {
        for (const b of at.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(WALK_CLEARANCE - 1e-9);
      }
    }
  });

  it('gives a cramped court fewer walkers, and a tiny one none', () => {
    const cramped = withForecourt({ minX: -0.3, maxX: 0.3, minZ: FAR + 0.2, maxZ: FAR + 0.7 });
    const walkers = walkersOf('st', cramped);
    expect(walkers.length).toBeGreaterThanOrEqual(1);
    expect(walkers.length).toBeLessThan(5);
    const tiny = withForecourt({ minX: 0, maxX: 0.3, minZ: FAR + 0.2, maxZ: FAR + 0.5 });
    expect(walkersOf('st', tiny)).toHaveLength(0);
    expect(planPeople('st', tiny)).toHaveLength(10);
  });

  it('is stable on the pavement rect', () => {
    expect(planPeople('st', withForecourt(pavement))).toEqual(planPeople('st', withForecourt(pavement)));
  });
});
