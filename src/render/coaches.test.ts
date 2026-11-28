import { Box3, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { type PathSampler, WAGON_LENGTH, WAGON_WIDTH, wagonPoses } from '../track/wagons';
import { buildCoaches } from './coaches';
import { PALETTE } from './palette';
import { buildWagons, placeWagons } from './wagons';

const railTop = 0.075;

function lineSampler(length: number): PathSampler {
  return { length, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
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
  placeWagons(group, wagonPoses(lineSampler(10), 5), railTop);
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

  it('rests four marked wheels per coach at rail height', () => {
    for (const coach of placed().children) {
      const wheels = named(coach, 'wheel-');
      expect(wheels).toHaveLength(4);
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

  it('has four windows on each side, standing proud of the wall', () => {
    const coach = at(placed().children, 0);
    const left = new Box3().setFromObject(one(coach, 'wall-left'));
    const right = new Box3().setFromObject(one(coach, 'wall-right'));
    const lw = named(coach, 'window-left-');
    const rw = named(coach, 'window-right-');
    expect(lw).toHaveLength(4);
    expect(rw).toHaveLength(4);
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
    expect(boxes).toHaveLength(6);
    const gaps: number[] = [];
    for (let i = 1; i < boxes.length; i += 1) gaps.push(at(boxes, i).min.x - at(boxes, i - 1).max.x);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(0.01);
      expect(gap).toBeCloseTo(at(gaps, 0), 9);
    }
  });

  it('keeps each coach inside the wagon footprint', () => {
    const coach = at(placed().children, 0);
    const size = ownBox(coach).getSize(new Box3().max);
    expect(size.x).toBeLessThanOrEqual(WAGON_LENGTH + 1e-9);
    expect(size.z).toBeLessThanOrEqual(WAGON_WIDTH + 0.02 + 1e-9);
  });

  it('places each coach exactly where the matching wagon goes (success criterion)', () => {
    const poses = wagonPoses(lineSampler(10), 5, 3, [0.01, 0.02, 0]);
    const coaches = buildCoaches();
    const wagons = buildWagons();
    placeWagons(coaches, poses, railTop);
    placeWagons(wagons, poses, railTop);
    expect(coaches.children).toHaveLength(wagons.children.length);
    coaches.children.forEach((coach, i) => {
      const wagon = at(wagons.children, i);
      expect(coach.position.toArray()).toEqual(wagon.position.toArray());
      expect(coach.rotation.y).toBe(wagon.rotation.y);
    });
  });
});
