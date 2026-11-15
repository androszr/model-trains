import { describe, expect, it } from 'vitest';
import type { Point2 } from './types';
import {
  BOGIE_SPAN,
  COUPLING_GAP,
  type PathSampler,
  WAGON_COUNT,
  WAGON_LENGTH,
  WAGON_PITCH,
  wagonPoses,
  wrapDistance,
} from './wagons';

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
