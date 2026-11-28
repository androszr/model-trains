import { Box3, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BOGIE_SPAN, MAX_WAGON_COUNT, type PathSampler, WAGON_LENGTH, wagonPoses } from '../track/wagons';
import { PALETTE } from './palette';
import { Group } from 'three';
import { addTailLamp, addUnderframe, buildWagons, placeWagons } from './wagons';

const railTop = 0.075;

function lineSampler(length: number): PathSampler {
  return { length, poseAt: (d) => ({ point: { x: d, z: 0 }, tangent: { x: 1, z: 0 } }) };
}

/** `list[i]`, failing the test rather than yielding `undefined`. */
function at<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item at ${i}`);
  return item;
}

function isInLamp(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p.name.startsWith('lamp-')) return true;
  return false;
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((o) => {
    // Lamp fittings (emissive lens, additive glow) are checked in lamps.test.ts.
    if (o instanceof Mesh && !isInLamp(o)) found.push(o);
  });
  return found;
}

function placed() {
  const group = buildWagons();
  placeWagons(group, wagonPoses(lineSampler(10), 5), railTop);
  group.updateMatrixWorld(true);
  return group;
}

describe('buildWagons', () => {
  it('builds three named wagons', () => {
    const group = buildWagons();
    expect(group.name).toBe('wagons');
    expect(group.children.map((c) => c.name)).toEqual(['wagon-1', 'wagon-2', 'wagon-3']);
  });

  it('fits a tail lamp to the rear of every wagon, on the wagon rather than its body', () => {
    for (const wagon of buildWagons().children) {
      const lamp = wagon.children.find((c) => c.name === 'lamp-tail');
      expect(lamp).toBeDefined();
      expect(lamp?.position.x).toBeLessThan(0);
      expect(wagon.getObjectByName('body')?.getObjectByName('lamp-tail')).toBeUndefined();
    }
  });

  it('builds as many wagons as asked', () => {
    expect(buildWagons(1).children.map((c) => c.name)).toEqual(['wagon-1']);
  });

  it('casts a shadow from every mesh', () => {
    const all = meshes(buildWagons());
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) expect(m.castShadow).toBe(true);
  });

  it('uses only palette colours', () => {
    const palette = Object.values(PALETTE) as number[];
    for (const m of meshes(buildWagons())) {
      expect(m.material).toBeInstanceOf(MeshStandardMaterial);
      expect(palette).toContain((m.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('rests four wheels per wagon at rail height, the body above them', () => {
    for (const wagon of placed().children) {
      const wheels = wagon.children.filter((c) => c.name.startsWith('wheel-'));
      expect(wheels).toHaveLength(4);
      let wheelTop = -Infinity;
      for (const wheel of wheels) {
        const centre = wheel.getWorldPosition(new Vector3());
        expect(centre.y).toBeCloseTo(railTop + 0.035, 9);
        const box = new Box3().setFromObject(wheel);
        expect(box.min.y).toBeCloseTo(railTop, 9);
        wheelTop = Math.max(wheelTop, box.max.y);
      }
      const floor = wagon.getObjectByName('floor');
      if (!floor) throw new Error('no floor');
      expect(new Box3().setFromObject(floor).min.y).toBeGreaterThan(wheelTop);
    }
  });
});

describe('placeWagons', () => {
  it('puts each wagon where its pose says', () => {
    const poses = wagonPoses(lineSampler(10), 5);
    const group = buildWagons();
    placeWagons(group, poses, railTop);
    group.children.forEach((wagon, i) => {
      const pose = at(poses, i);
      expect(wagon.visible).toBe(true);
      expect(wagon.position.x).toBeCloseTo(pose.position.x, 9);
      expect(wagon.position.y).toBeCloseTo(railTop, 9);
      expect(wagon.position.z).toBeCloseTo(pose.position.z, 9);
      expect(wagon.rotation.y).toBeCloseTo(pose.yaw, 9);
    });
  });

  it('applies a turned pose', () => {
    const group = buildWagons(1);
    const pose = { position: { x: 1, z: 2 }, yaw: 0.7, frontBogie: { x: 0, z: 0 }, rearBogie: { x: 0, z: 0 } };
    placeWagons(group, [pose], railTop);
    expect(at(group.children, 0).rotation.y).toBeCloseTo(0.7, 9);
    expect(at(group.children, 0).position.toArray()).toEqual([1, railTop, 2]);
  });

  it('hides wagons that have no pose', () => {
    const group = buildWagons();
    placeWagons(group, wagonPoses(lineSampler(10), 5).slice(0, 2), railTop);
    expect(group.children.map((c) => c.visible)).toEqual([true, true, false]);
  });

  it('builds the most wagons and shows only the first few', () => {
    const group = buildWagons(MAX_WAGON_COUNT);
    expect(group.children.map((c) => c.name)).toEqual(['wagon-1', 'wagon-2', 'wagon-3', 'wagon-4', 'wagon-5', 'wagon-6', 'wagon-7', 'wagon-8']);
    placeWagons(group, wagonPoses(lineSampler(10), 5, 3), railTop);
    expect(group.children.map((c) => c.visible)).toEqual([true, true, true, false, false, false, false, false]);
  });
});

describe('addUnderframe', () => {
  it('adds one chassis and four marked wheels', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const parts = (wagon.children.find((c) => c.name === 'chassis') as Mesh);
    const wheel = wagon.children.find((c) => c.name === 'wheel-front-left') as Mesh;
    const vehicle = new Group();
    addUnderframe(vehicle, {
      iron: parts.material as MeshStandardMaterial,
      mark: parts.material as MeshStandardMaterial,
      chassis: parts.geometry as never,
      wheel: wheel.geometry as never,
    });
    expect(vehicle.children.map((c) => c.name).sort()).toEqual([
      'chassis',
      'wheel-front-left',
      'wheel-front-right',
      'wheel-rear-left',
      'wheel-rear-right',
    ]);
    for (const w of vehicle.children.filter((c) => c.name.startsWith('wheel-'))) {
      expect(w.children.some((c) => c.name === 'mark')).toBe(true);
    }
  });

  it('puts the wheels at the bogie span it is given', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const chassis = wagon.children.find((c) => c.name === 'chassis') as Mesh;
    const wheel = wagon.children.find((c) => c.name === 'wheel-front-left') as Mesh;
    const vehicle = new Group();
    addUnderframe(
      vehicle,
      {
        iron: chassis.material as MeshStandardMaterial,
        mark: chassis.material as MeshStandardMaterial,
        chassis: chassis.geometry as never,
        wheel: wheel.geometry as never,
      },
      0.56,
    );
    for (const name of ['wheel-front-left', 'wheel-front-right']) {
      expect(vehicle.getObjectByName(name)?.position.x).toBeCloseTo(0.28, 9);
    }
    for (const name of ['wheel-rear-left', 'wheel-rear-right']) {
      expect(vehicle.getObjectByName(name)?.position.x).toBeCloseTo(-0.28, 9);
    }
  });

  it('leaves the goods wagon on its own chassis length and wheel span', () => {
    const wagon = buildWagons(1).children[0];
    if (!wagon) throw new Error('no wagon');
    const chassis = wagon.children.find((c) => c.name === 'chassis') as Mesh;
    chassis.geometry.computeBoundingBox();
    expect(chassis.geometry.boundingBox?.getSize(new Vector3()).x).toBeCloseTo(WAGON_LENGTH, 6);
    expect(wagon.getObjectByName('wheel-front-left')?.position.x).toBeCloseTo(BOGIE_SPAN / 2, 9);
    expect(wagon.getObjectByName('wheel-rear-left')?.position.x).toBeCloseTo(-BOGIE_SPAN / 2, 9);
  });

  it('puts the tail lamp at the rear end of a longer vehicle when given its length', () => {
    const vehicle = new Group();
    addTailLamp(vehicle, 0.8);
    const wagonSide = new Group();
    addTailLamp(wagonSide);
    const long = vehicle.getObjectByName('lamp-tail')?.position.x ?? 0;
    const short = wagonSide.getObjectByName('lamp-tail')?.position.x ?? 0;
    expect(long).toBeLessThan(short - 0.1);
  });
});
