import { Box3, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  COACH_BOGIE_SPAN,
  COACH_BOGIE_WHEELBASE,
  COACH_LENGTH,
  COACH_SIZE,
  COUPLING_GAP,
  type PathSampler,
  WAGON_COUNT,
  WAGON_LENGTH,
  WAGON_WIDTH,
  wagonPoses,
} from '../track/wagons';
import { buildCoaches } from './coaches';
import { PALETTE } from './palette';
import { TRACK_GAUGE } from '../track/constants';
import { spinWheels } from './wheels';
import { buildWagons, placeWagons, WAGON_WHEEL_RADIUS } from './wagons';

const railTop = 0.075;
const COACH_SIZES = new Array(WAGON_COUNT).fill(COACH_SIZE);

function lineSampler(length: number): PathSampler {
  return { length, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
}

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

function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

function inLamp(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.name.startsWith('lamp-')) return true;
  return false;
}

/** The coach's own meshes; lamp fittings (emissive lens, additive glow) are checked in lamps.test.ts. */
function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh && !inLamp(o)) found.push(o);
  });
  return found;
}

/** The bounds of the coach's own meshes, leaving out the tail lamp that stands proud of its rear. */
function ownBox(root: Object3D): Box3 {
  const box = new Box3();
  for (const m of meshes(root)) box.union(new Box3().setFromObject(m));
  return box;
}

function named(root: Object3D, prefix: string): Mesh[] {
  return meshes(root).filter((m) => m.name.startsWith(prefix));
}

function one(root: Object3D, name: string): Mesh {
  const found = meshes(root).filter((m) => m.name === name);
  expect(found).toHaveLength(1);
  return at(found, 0);
}

function placed() {
  const group = buildCoaches();
  placeWagons(group, wagonPoses(lineSampler(10), 5, WAGON_COUNT, [], COACH_SIZES), railTop);
  group.updateMatrixWorld(true);
  return group;
}

describe('buildCoaches', () => {
  it('builds three named coaches', () => {
    const group = buildCoaches();
    expect(group.name).toBe('coaches');
    expect(group.children.map((c) => c.name)).toEqual(['coach-1', 'coach-2', 'coach-3']);
  });

  it('fits a tail lamp to the rear of every coach, on the coach rather than its body', () => {
    for (const coach of buildCoaches().children) {
      const lamp = coach.children.find((c) => c.name === 'lamp-tail');
      expect(lamp).toBeDefined();
      expect(lamp?.position.x).toBeLessThan(0);
      expect(coach.getObjectByName('body')?.getObjectByName('lamp-tail')).toBeUndefined();
    }
  });

  it('builds as many coaches as asked', () => {
    expect(buildCoaches(1).children.map((c) => c.name)).toEqual(['coach-1']);
  });

  it('casts a shadow from every mesh', () => {
    const all = meshes(buildCoaches());
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) expect(m.castShadow).toBe(true);
  });

  it('uses only palette colours', () => {
    const palette = Object.values(PALETTE) as number[];
    for (const m of meshes(buildCoaches())) {
      expect(m.material).toBeInstanceOf(MeshStandardMaterial);
      expect(palette).toContain((m.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('rests eight marked wheels per coach at rail height', () => {
    for (const coach of placed().children) {
      const wheels = named(coach, 'wheel-');
      expect(wheels).toHaveLength(8);
      for (const wheel of wheels) {
        expect(new Box3().setFromObject(wheel).min.y).toBeCloseTo(railTop, 9);
        expect(wheel.children.some((c) => c.name === 'mark')).toBe(true);
      }
    }
  });

  it('holds the floor above the wheel tops', () => {
    const coach = at(placed().children, 0);
    const wheelTop = Math.max(...named(coach, 'wheel-').map((w) => new Box3().setFromObject(w).max.y));
    expect(new Box3().setFromObject(one(coach, 'floor')).min.y).toBeGreaterThan(wheelTop - 1e-9);
  });

  it('puts the roof on the walls and highest of all', () => {
    const coach = at(placed().children, 0);
    const roof = new Box3().setFromObject(one(coach, 'roof'));
    const wall = new Box3().setFromObject(one(coach, 'wall-left'));
    expect(roof.min.y).toBeGreaterThanOrEqual(wall.max.y - 1e-9);
    expect(roof.max.y).toBeCloseTo(ownBox(coach).max.y, 9);
  });

  it('has six windows on each side, standing proud of the wall', () => {
    const coach = at(placed().children, 0);
    const left = new Box3().setFromObject(one(coach, 'wall-left'));
    const right = new Box3().setFromObject(one(coach, 'wall-right'));
    const lw = named(coach, 'window-left-');
    const rw = named(coach, 'window-right-');
    expect(lw).toHaveLength(6);
    expect(rw).toHaveLength(6);
    // The coach is placed facing +x along the line, so left is -z.
    for (const w of lw) expect(new Box3().setFromObject(w).min.z).toBeLessThan(left.min.z);
    for (const w of rw) expect(new Box3().setFromObject(w).max.z).toBeGreaterThan(right.max.z);
  });

  it('has one door at each end of each side, proud of the wall', () => {
    const coach = at(placed().children, 0);
    expect(named(coach, 'door-').map((d) => d.name).sort()).toEqual([
      'door-left-front',
      'door-left-rear',
      'door-right-front',
      'door-right-rear',
    ]);
    const right = new Box3().setFromObject(one(coach, 'wall-right'));
    expect(new Box3().setFromObject(one(coach, 'door-right-front')).max.z).toBeGreaterThan(right.max.z);
  });

  it('spaces the windows with equal, positive gaps between the doors', () => {
    const coach = at(placed().children, 0);
    const boxes = [...named(coach, 'window-left-'), ...named(coach, 'door-left-')]
      .map((m) => new Box3().setFromObject(m))
      .sort((a, b) => a.min.x - b.min.x);
    expect(boxes).toHaveLength(8);
    const gaps: number[] = [];
    for (let i = 1; i < boxes.length; i += 1) gaps.push(at(boxes, i).min.x - at(boxes, i - 1).max.x);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(0.01);
      expect(gap).toBeCloseTo(at(gaps, 0), 9);
    }
  });

  it('is longer than a wagon and no longer than the coach length', () => {
    const coach = at(placed().children, 0);
    const size = ownBox(coach).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(WAGON_LENGTH);
    expect(size.x).toBeLessThanOrEqual(COACH_LENGTH + 1e-6);
    expect(size.z).toBeLessThanOrEqual(WAGON_WIDTH + 0.02 + 1e-9);
  });

  it('sets two bogies at the coach bogie span, their wheels at the wheelbase and inside the coach length', () => {
    for (const coach of placed().children) {
      expect(coach.getObjectByName('bogie-front')?.position.x).toBeCloseTo(COACH_BOGIE_SPAN / 2, 9);
      expect(coach.getObjectByName('bogie-rear')?.position.x).toBeCloseTo(-COACH_BOGIE_SPAN / 2, 9);
      for (const wheel of named(coach, 'wheel-')) {
        expect(Math.abs(wheel.position.x)).toBeCloseTo(COACH_BOGIE_WHEELBASE / 2, 9);
        const x = Math.abs(wheel.position.x + (wheel.parent?.position.x ?? 0));
        expect(x + WAGON_WHEEL_RADIUS).toBeLessThanOrEqual(COACH_LENGTH / 2);
      }
    }
  });

  it('keeps every bogie part below the floor', () => {
    for (const coach of placed().children) {
      const floorMin = new Box3().setFromObject(one(coach, 'floor')).min.y;
      const parts = [...named(coach, 'wheel-'), ...named(coach, 'frame-'), ...named(coach, 'bolster')];
      expect(parts).toHaveLength(8 + 4 + 2);
      for (const m of parts) expect(new Box3().setFromObject(m).max.y).toBeLessThanOrEqual(floorMin + 1e-9);
    }
  });

  it('turns each truck to the rails on every bend while the body rides where it did (success criterion)', () => {
    for (const start of [0.2, 1.7, 3.0]) {
      const group = buildCoaches();
      const poses = wagonPoses(circleSampler(0.5), start, WAGON_COUNT, [], COACH_SIZES);
      placeWagons(group, poses, railTop);
      group.updateMatrixWorld(true);
      group.children.forEach((coach, i) => {
        const pose = at(poses, i);
        expect(coach.position.x).toBeCloseTo(pose.position.x, 9);
        expect(coach.position.z).toBeCloseTo(pose.position.z, 9);
        expect(coach.rotation.y).toBeCloseTo(pose.yaw, 9);
        const front = coach.getObjectByName('bogie-front');
        const rear = coach.getObjectByName('bogie-rear');
        expect(Math.abs(front?.rotation.y ?? 0)).toBeGreaterThan(0.1);
        expect(front?.rotation.y).toBeCloseTo(pose.frontBogieTurn, 9);
        expect(rear?.rotation.y).toBeCloseTo(pose.rearBogieTurn, 9);
        for (const wheel of named(coach, 'wheel-')) {
          // The body's bogie points sit on the chord, a little inside the arc the pivots lie on, so a wheel is within 0.015 of its rail.
          const p = new Vector3().setFromMatrixPosition(wheel.matrixWorld);
          expect(Math.abs(Math.abs(Math.hypot(p.x, p.z) - 0.5) - TRACK_GAUGE / 2)).toBeLessThan(0.015);
        }
      });
    }
  });

  it('still spins all eight wheels and leaves the bogies as placed', () => {
    const coach = at(placed().children, 0);
    const front = coach.getObjectByName('bogie-front')?.rotation.y;
    const rear = coach.getObjectByName('bogie-rear')?.rotation.y;
    spinWheels(coach, 1.2);
    const wheels = named(coach, 'wheel-');
    expect(wheels).toHaveLength(8);
    for (const w of wheels) expect(w.rotation.y).toBeCloseTo(-1.2, 9);
    expect(coach.getObjectByName('bogie-front')?.rotation.y).toBe(front);
    expect(coach.getObjectByName('bogie-rear')?.rotation.y).toBe(rear);
  });

  it('keeps the bogies straight on a straight', () => {
    for (const coach of placed().children) {
      expect(coach.getObjectByName('bogie-front')?.rotation.y).toBe(0);
      expect(coach.getObjectByName('bogie-rear')?.rotation.y).toBe(0);
    }
  });

  it('places coaches from the same engine position, the first where the first wagon was, none overlapping (success criterion)', () => {
    const coaches = buildCoaches();
    const wagons = buildWagons();
    placeWagons(coaches, wagonPoses(lineSampler(10), 5, WAGON_COUNT, [], COACH_SIZES), railTop);
    placeWagons(wagons, wagonPoses(lineSampler(10), 5), railTop);
    coaches.updateMatrixWorld(true);
    expect(coaches.children).toHaveLength(wagons.children.length);
    const coachFront = at(coaches.children, 0).position.x + COACH_LENGTH / 2;
    const wagonFront = at(wagons.children, 0).position.x + WAGON_LENGTH / 2;
    expect(coachFront).toBeCloseTo(wagonFront, 9);
    const boxes = coaches.children.map((c) => ownBox(c));
    for (let i = 1; i < boxes.length; i += 1) {
      expect(at(boxes, i - 1).min.x - at(boxes, i).max.x).toBeGreaterThanOrEqual(COUPLING_GAP - 0.001);
    }
  });
});
