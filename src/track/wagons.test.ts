import { describe, expect, it } from 'vitest';
import { PLATFORM_EDGE_OFFSET } from './constants';
import { must } from './testLayouts';
import type { Point2 } from './types';
import {
  BOGIE_SPAN,
  consistKinds,
  COUPLING_GAP,
  type PathSampler,
  WAGON_COUNT,
  WAGON_LENGTH,
  WAGON_PITCH,
  trainSpan,
  vehicleCentres,
  wagonPoses,
  wrapDistance,
} from './wagons';
import { COACH_BOGIE_SPAN, COACH_LENGTH, COACH_SIZE, WAGON_SIZE, WAGON_WIDTH } from './wagons';
import { bogieTurn, COACH_BOGIE_WHEELBASE } from './wagons';

/** A straight run along +x from the origin. */
function lineSampler(length: number): PathSampler {
  return {
    length,
    poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }),
  };
}

/** A circle centred on the origin, travelled with increasing angle in the x–z plane. */
function circleSampler(radius: number): PathSampler {
  return {
    length: 2 * Math.PI * radius,
    poseAt: (d) => {
      const a = d / radius;
      return {
        point: { x: radius * Math.cos(a), z: radius * Math.sin(a) },
        tangent: { x: -Math.sin(a), z: Math.cos(a) },
      };
    },
  };
}

/** `list[i]`, failing the test rather than yielding `undefined`. */
function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

const overhang = (WAGON_LENGTH - BOGIE_SPAN) / 2;
const dist = (p: Point2) => Math.hypot(p.x, p.z);

describe('wrapDistance', () => {
  it('wraps a negative distance onto the far end', () => {
    expect(wrapDistance(-0.1, 10)).toBeCloseTo(9.9, 9);
  });

  it('wraps a distance past the end back to the start', () => {
    expect(wrapDistance(10.5, 10)).toBeCloseTo(0.5, 9);
  });

  it('leaves zero at zero', () => {
    expect(wrapDistance(0, 10)).toBe(0);
  });
});

describe('wagonPoses', () => {
  it('lines three wagons up behind the loco on a straight', () => {
    const poses = wagonPoses(lineSampler(100), 5);
    expect(poses).toHaveLength(WAGON_COUNT);
    poses.forEach((pose, k) => {
      expect(pose.position.x).toBeCloseTo(5 - COUPLING_GAP - k * WAGON_PITCH - WAGON_LENGTH / 2, 9);
      expect(pose.position.z).toBeCloseTo(0, 9);
      expect(pose.yaw).toBeCloseTo(0, 9);
    });
  });

  it('keeps a steady pitch and coupling gap along the path', () => {
    const locoRear = 5;
    const poses = wagonPoses(lineSampler(100), locoRear);
    // The first wagon's front buffer hangs one coupling gap off the loco's rear.
    expect(locoRear - (at(poses, 0).frontBogie.x + overhang)).toBeCloseTo(COUPLING_GAP, 9);
    for (let k = 0; k + 1 < poses.length; k += 1) {
      const a = at(poses, k);
      const b = at(poses, k + 1);
      expect(a.frontBogie.x - b.frontBogie.x).toBeCloseTo(WAGON_PITCH, 9);
      expect(a.frontBogie.x - a.rearBogie.x).toBeCloseTo(BOGIE_SPAN, 9);
      const rearBufferA = a.frontBogie.x + overhang - WAGON_LENGTH;
      const frontBufferB = b.frontBogie.x + overhang;
      expect(rearBufferA - frontBufferB).toBeCloseTo(COUPLING_GAP, 9);
    }
  });

  it('wraps a wagon trailing past the loop start onto the far side', () => {
    const length = 10;
    const poses = wagonPoses(lineSampler(length), 0.1);
    for (const pose of poses) {
      for (const bogie of [pose.frontBogie, pose.rearBogie]) {
        expect(bogie.x).toBeGreaterThanOrEqual(0);
        expect(bogie.x).toBeLessThan(length);
      }
    }
    expect(at(poses, 0).frontBogie.x).toBeCloseTo(length + 0.1 - COUPLING_GAP - overhang, 9);
  });

  it('puts the bogies on a curve and the body just inside it, facing along the chord', () => {
    const radius = 0.5;
    const path = circleSampler(radius);
    for (const start of [0.2, 1.7, 3.0]) {
      for (const pose of wagonPoses(path, start)) {
        expect(dist(pose.frontBogie)).toBeCloseTo(radius, 9);
        expect(dist(pose.rearBogie)).toBeCloseTo(radius, 9);
        expect(dist(pose.position)).toBeLessThan(radius);
        // Rotating +x about +y by yaw gives (cos yaw, −sin yaw): the chord direction.
        const dx = pose.frontBogie.x - pose.rearBogie.x;
        const dz = pose.frontBogie.z - pose.rearBogie.z;
        const chord = Math.hypot(dx, dz);
        expect(Math.cos(pose.yaw)).toBeCloseTo(dx / chord, 9);
        expect(-Math.sin(pose.yaw)).toBeCloseTo(dz / chord, 9);
      }
    }
  });

  it('is a function of distance only', () => {
    const path = circleSampler(0.5);
    expect(wagonPoses(path, 1.234)).toEqual(wagonPoses(path, 1.234));
  });

  it('moves every wagon by the same amount when the loco moves on or back', () => {
    const path = lineSampler(100);
    const before = wagonPoses(path, 5);
    const delta = 0.37;
    const after = wagonPoses(path, 5 + delta);
    after.forEach((pose, k) => {
      expect(pose.position.x - at(before, k).position.x).toBeCloseTo(delta, 9);
      expect(pose.frontBogie.x - at(before, k).frontBogie.x).toBeCloseTo(delta, 9);
      expect(pose.rearBogie.x - at(before, k).rearBogie.x).toBeCloseTo(delta, 9);
    });
    const back = wagonPoses(path, 5 + delta - delta);
    back.forEach((pose, k) => {
      expect(pose.position.x).toBeCloseTo(at(before, k).position.x, 9);
      expect(pose.yaw).toBeCloseTo(at(before, k).yaw, 9);
    });
  });

  it('returns no poses for no wagons and five for five', () => {
    const path = lineSampler(100);
    expect(wagonPoses(path, 5, 0)).toEqual([]);
    expect(wagonPoses(path, 5, 5)).toHaveLength(5);
  });
});

describe('wagonPoses with stretched couplings', () => {
  it('places every wagon exactly as before when no extra gap is given', () => {
    const path = lineSampler(100);
    expect(wagonPoses(path, 5, WAGON_COUNT, [])).toEqual(wagonPoses(path, 5));
  });

  it('moves every wagon back by a stretch of the front coupling', () => {
    const path = lineSampler(100);
    const rest = wagonPoses(path, 5);
    const stretched = wagonPoses(path, 5, WAGON_COUNT, [0.03, 0, 0]);
    stretched.forEach((pose, k) => {
      expect(at(rest, k).position.x - pose.position.x).toBeCloseTo(0.03, 9);
    });
  });

  it('adds the stretches up down the train, and never closes a gap below the rest gap', () => {
    const path = lineSampler(100);
    const extra = [0.01, 0.02, 0.03];
    const rest = wagonPoses(path, 5);
    const stretched = wagonPoses(path, 5, WAGON_COUNT, extra);
    [0.01, 0.03, 0.06].forEach((shift, k) => {
      expect(at(rest, k).position.x - at(stretched, k).position.x).toBeCloseTo(shift, 9);
    });
    expect(5 - (at(stretched, 0).frontBogie.x + overhang)).toBeCloseTo(COUPLING_GAP + 0.01, 9);
    for (let k = 0; k + 1 < stretched.length; k += 1) {
      const frontK = at(stretched, k).frontBogie.x + overhang;
      const frontNext = at(stretched, k + 1).frontBogie.x + overhang;
      const buffer = frontK - WAGON_LENGTH - frontNext;
      expect(buffer).toBeCloseTo(COUPLING_GAP + at(extra, k + 1), 9);
      expect(buffer).toBeGreaterThanOrEqual(COUPLING_GAP - 1e-12);
    }
  });
});

describe('wagonPoses with vehicle sizes', () => {
  const COACH_SIZES = [COACH_SIZE, COACH_SIZE, COACH_SIZE];
  const coachOverhang = (COACH_LENGTH - COACH_BOGIE_SPAN) / 2;

  it('treats an explicit wagon size as the default', () => {
    const path = lineSampler(100);
    expect(wagonPoses(path, 5, 3, [], [WAGON_SIZE, WAGON_SIZE, WAGON_SIZE])).toEqual(wagonPoses(path, 5));
  });

  it('places coaches nose to tail, each one coach length plus a gap apart', () => {
    const poses = wagonPoses(lineSampler(100), 5, 3, [], COACH_SIZES);
    poses.forEach((pose, k) => {
      const front = 5 - COUPLING_GAP - k * (COACH_LENGTH + COUPLING_GAP);
      expect(pose.position.x + COACH_LENGTH / 2).toBeCloseTo(front, 9);
      expect(pose.frontBogie.x).toBeCloseTo(front - coachOverhang, 9);
      expect(pose.rearBogie.x).toBeCloseTo(pose.frontBogie.x - COACH_BOGIE_SPAN, 9);
    });
  });

  it('anchors the first coach where the first wagon was', () => {
    const path = lineSampler(100);
    const coach = at(wagonPoses(path, 5, 3, [], COACH_SIZES), 0);
    const wagon = at(wagonPoses(path, 5), 0);
    expect(coach.position.x + COACH_LENGTH / 2).toBeCloseTo(wagon.position.x + WAGON_LENGTH / 2, 9);
  });

  it('spaces a mixed train by each vehicle its own length', () => {
    const sizes = [COACH_SIZE, WAGON_SIZE, COACH_SIZE];
    const poses = wagonPoses(lineSampler(100), 5, 3, [], sizes);
    let front = 5;
    poses.forEach((pose, k) => {
      const size = at(sizes, k);
      front -= COUPLING_GAP;
      expect(pose.position.x + size.length / 2).toBeCloseTo(front, 9);
      front -= size.length;
    });
  });

  it('makes vehicles without an entry wagon-sized', () => {
    const poses = wagonPoses(lineSampler(100), 5, 3, [], [COACH_SIZE]);
    expect(at(poses, 0).frontBogie.x - at(poses, 0).rearBogie.x).toBeCloseTo(COACH_BOGIE_SPAN, 9);
    for (const k of [1, 2]) {
      expect(at(poses, k).frontBogie.x - at(poses, k).rearBogie.x).toBeCloseTo(BOGIE_SPAN, 9);
    }
  });

  it('moves each coach back by the stretches in front of it', () => {
    const path = lineSampler(100);
    const rest = wagonPoses(path, 5, 3, [], COACH_SIZES);
    const stretched = wagonPoses(path, 5, 3, [0.03, 0.01, 0], COACH_SIZES);
    [0.03, 0.04, 0.04].forEach((shift, k) => {
      expect(at(rest, k).position.x - at(stretched, k).position.x).toBeCloseTo(shift, 9);
    });
  });

  it('keeps both coach bogies on the rails and the body inside the curve', () => {
    const path = circleSampler(0.5);
    for (const start of [1, 1.7, 2.4]) {
      for (const pose of wagonPoses(path, start, 3, [], COACH_SIZES)) {
        expect(dist(pose.frontBogie)).toBeCloseTo(0.5, 9);
        expect(dist(pose.rearBogie)).toBeCloseTo(0.5, 9);
        expect(dist(pose.position)).toBeCloseTo(0.5 * Math.cos(COACH_BOGIE_SPAN / 2 / 0.5), 9);
        expect(pose.yaw).toBeCloseTo(
          Math.atan2(-(pose.frontBogie.z - pose.rearBogie.z), pose.frontBogie.x - pose.rearBogie.x),
          9,
        );
      }
    }
  });

  it('keeps coaches plainly longer than wagons and clear of the platform on the tightest bend (success criterion)', () => {
    expect(COACH_LENGTH).toBeGreaterThan(WAGON_LENGTH);
    expect(COACH_BOGIE_SPAN).toBeGreaterThan(BOGIE_SPAN);
    expect(COACH_BOGIE_SPAN).toBeLessThan(COACH_LENGTH);
    const path = circleSampler(0.5);
    for (const start of [1, 1.3, 1.7, 2.1, 2.4]) {
      for (const pose of wagonPoses(path, start, 3, [], COACH_SIZES)) {
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
          const lx = (sx * COACH_LENGTH) / 2;
          const lz = (sz * WAGON_WIDTH) / 2;
          // Rotating +x about +y by yaw gives (cos, -sin) in (x, z).
          const corner = {
            x: pose.position.x + lx * Math.cos(pose.yaw) + lz * Math.sin(pose.yaw),
            z: pose.position.z - lx * Math.sin(pose.yaw) + lz * Math.cos(pose.yaw),
          };
          expect(Math.abs(dist(corner) - 0.5)).toBeLessThan(PLATFORM_EDGE_OFFSET);
        }
      }
    }
  });
});

describe('consistKinds', () => {
  it('is empty for no wagons', () => {
    expect(consistKinds(0)).toEqual([]);
  });

  it('makes a single wagon a coal wagon', () => {
    expect(consistKinds(1)).toEqual(['coal']);
  });

  it('puts the brake van behind one coal wagon for two', () => {
    expect(consistKinds(2)).toEqual(['coal', 'brake']);
  });

  it('makes three wagons coal, tanker, brake van', () => {
    expect(consistKinds(3)).toEqual(['coal', 'tanker', 'brake']);
  });

  it('cycles coal, tanker, open ahead of the van for five', () => {
    expect(consistKinds(5)).toEqual(['coal', 'tanker', 'open', 'coal', 'brake']);
  });

  it('always ends in the brake van from two wagons up', () => {
    for (let n = 2; n <= 8; n += 1) expect(consistKinds(n).at(-1)).toBe('brake');
  });
});

describe('trainSpan', () => {
  it('measures the engine, the couplings and the wagons', () => {
    const span = trainSpan(10, 1, 3);
    expect(span.front).toBeCloseTo(10.5, 12);
    expect(span.front - span.rear).toBeCloseTo(1 + 3 * (COUPLING_GAP + WAGON_LENGTH), 12);
  });

  it('grows by the stretched couplings', () => {
    const plain = trainSpan(10, 1, 3);
    const stretched = trainSpan(10, 1, 3, [0.05, 0, 0.1]);
    expect(plain.rear - stretched.rear).toBeCloseTo(0.15, 12);
    expect(stretched.front).toBe(plain.front);
  });

  it('puts the last wagon rear buffer where wagonPoses does', () => {
    const line: PathSampler = { length: 1000, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
    const gaps = [0.02, 0.04, 0];
    const poses = wagonPoses(line, 10 - 0.5, 3, gaps);
    const last = poses[2] as (typeof poses)[number];
    expect(trainSpan(10, 1, 3, gaps).rear).toBeCloseTo(last.rearBogie.x - (WAGON_LENGTH - BOGIE_SPAN) / 2, 12);
  });

  it('reads coach sizes', () => {
    expect(trainSpan(0, 1, 2, [], [COACH_SIZE, COACH_SIZE]).rear).toBeCloseTo(-0.5 - 2 * (COUPLING_GAP + COACH_SIZE.length), 12);
  });

  it('hands a route that does not wrap its distances as they are', () => {
    const seen: number[] = [];
    const route: PathSampler = {
      length: 5,
      wraps: false,
      poseAt: (d) => {
        seen.push(d);
        return { point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } };
      },
    };
    wagonPoses(route, -1, 1);
    expect(Math.min(...seen)).toBeLessThan(0);
  });
});

describe('vehicleCentres', () => {
  it('is just the engine with no wagons', () => {
    expect(vehicleCentres(7, 0.5, 0)).toEqual([7]);
  });

  it('puts each centre midway between that vehicle\'s front and rear, ending at the train\'s rear', () => {
    const gaps = [0.05, 0, 0.1];
    const centres = vehicleCentres(10, 0.5, 3, gaps);
    expect(centres).toHaveLength(4);
    let front = 10 - 0.25;
    for (let k = 0; k < 3; k += 1) {
      front -= COUPLING_GAP + (gaps[k] ?? 0);
      expect(centres[k + 1]).toBeCloseTo(front - WAGON_SIZE.length / 2, 12);
      front -= WAGON_SIZE.length;
    }
    expect(front).toBeCloseTo(trainSpan(10, 0.5, 3, gaps).rear, 12);
  });

  it('agrees with where wagonPoses puts each wagon', () => {
    const path = { length: 100, wraps: false as const, poseAt: (d: number) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
    const poses = wagonPoses(path, 10 - 0.25, 3, [0.05], [COACH_SIZE]);
    const centres = vehicleCentres(10, 0.5, 3, [0.05], [COACH_SIZE]);
    poses.forEach((pose, k) => expect(pose.position.x).toBeCloseTo(centres[k + 1] as number, 12));
  });

  it('honours coach sizes', () => {
    const [, first] = vehicleCentres(10, 0.5, 1, [], [COACH_SIZE]);
    expect(first).toBeCloseTo(10 - 0.25 - COUPLING_GAP - COACH_SIZE.length / 2, 12);
  });
});

describe('wagon height and tilt', () => {
  /** Flat to distance 5, then a 1-in-20 climb. */
  const foot: PathSampler = {
    length: 100,
    poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 }, y: Math.max(0, 0.05 * (d - 5)) }),
  };

  it('tilts a wagon whose bogies straddle the foot of a grade, between flat and the full slope', () => {
    const [wagon] = wagonPoses(foot, 5.4, 1);
    expect(wagon?.pitch).toBeGreaterThan(0);
    expect(wagon?.pitch).toBeLessThan(Math.atan(0.05));
    expect(wagon?.y).toBeGreaterThan(0);
    expect(wagon?.y).toBeLessThan(0.05 * (5.24 - 5));
  });

  it('is level with no height on flat track', () => {
    for (const wagon of wagonPoses(lineSampler(100), 20, 3)) {
      expect(wagon.y).toBe(0);
      expect(wagon.pitch).toBe(0);
    }
  });

  it('tilts down on a descent', () => {
    const down: PathSampler = { length: 100, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 }, y: 1 - 0.05 * d }) };
    expect(must(wagonPoses(down, 10, 1)[0]).pitch).toBeCloseTo(-Math.atan(0.05), 9);
  });
});

describe('bogie turns', () => {
  const COACH_SIZES = new Array(WAGON_COUNT).fill(COACH_SIZE);

  it('is exactly 0 for every bogie on a straight', () => {
    for (const sizes of [COACH_SIZES, undefined]) {
      for (const pose of wagonPoses(lineSampler(100), 50, WAGON_COUNT, [], sizes)) {
        expect(pose.frontBogieTurn).toBe(0);
        expect(pose.rearBogieTurn).toBe(0);
      }
    }
  });

  it('turns each bogie by the angle the rails make with the body, in opposite directions', () => {
    for (const start of [0.2, 1.7, 3.0]) {
      for (const [sizes, span] of [[COACH_SIZES, COACH_BOGIE_SPAN], [undefined, BOGIE_SPAN]] as const) {
        // The sampler runs by arc length, so the pivots are `span` apart along the arc and each tangent turns half that arc's angle from the chord.
        const expected = span / 2 / 0.5;
        for (const pose of wagonPoses(circleSampler(0.5), start, WAGON_COUNT, [], sizes)) {
          expect(Math.abs(pose.frontBogieTurn)).toBeCloseTo(expected, 9);
          expect(Math.abs(pose.rearBogieTurn)).toBeCloseTo(expected, 9);
          expect(pose.frontBogieTurn).toBeCloseTo(-pose.rearBogieTurn, 9);
        }
      }
    }
  });

  it('keeps both axles of every bogie on the rails with the turn, and off them without', () => {
    for (const start of [0.2, 1.7, 3.0]) {
      for (const pose of wagonPoses(circleSampler(0.5), start, WAGON_COUNT, [], COACH_SIZES)) {
        for (const [pivot, turn] of [[pose.frontBogie, pose.frontBogieTurn], [pose.rearBogie, pose.rearBogieTurn]] as const) {
          for (const sign of [-1, 1]) {
            const axle = (t: number): Point2 => ({
              x: pivot.x + sign * Math.cos(pose.yaw + t) * COACH_BOGIE_WHEELBASE / 2,
              z: pivot.z - sign * Math.sin(pose.yaw + t) * COACH_BOGIE_WHEELBASE / 2,
            });
            expect(Math.abs(dist(axle(turn)) - 0.5)).toBeLessThan(0.005);
          }
        }
        // The outer axles of the coach, along the chord with no turn, leave the rails.
        for (const sign of [-1, 1]) {
          const pivot = sign > 0 ? pose.frontBogie : pose.rearBogie;
          const axle: Point2 = {
            x: pivot.x + sign * Math.cos(pose.yaw) * COACH_BOGIE_WHEELBASE / 2,
            z: pivot.z - sign * Math.sin(pose.yaw) * COACH_BOGIE_WHEELBASE / 2,
          };
          expect(Math.abs(dist(axle) - 0.5)).toBeGreaterThan(0.02);
        }
      }
    }
  });

  it('wraps the turn into (-pi, pi]', () => {
    expect(bogieTurn({ x: -1, z: 0 }, -Math.PI + 0.1)).toBeCloseTo(-0.1, 9);
    expect(bogieTurn({ x: 1, z: 0 }, 0)).toBe(0);
    for (const yaw of [-3, -1, 0, 1, 3, 3.1]) {
      for (const a of [-3.1, -1.5, 0, 1.5, 3.1, 3.14]) {
        const t = bogieTurn({ x: Math.cos(a), z: -Math.sin(a) }, yaw);
        expect(t).toBeGreaterThan(-Math.PI);
        expect(t).toBeLessThanOrEqual(Math.PI);
      }
    }
  });

  it('is a pure function of its inputs and leaves the body facing along the chord', () => {
    const a = wagonPoses(circleSampler(0.5), 1.234, 3, [], COACH_SIZES);
    expect(a).toEqual(wagonPoses(circleSampler(0.5), 1.234, 3, [], COACH_SIZES));
    for (const p of a) {
      expect(p.yaw).toBeCloseTo(Math.atan2(-(p.frontBogie.z - p.rearBogie.z), p.frontBogie.x - p.rearBogie.x), 12);
    }
  });
});
