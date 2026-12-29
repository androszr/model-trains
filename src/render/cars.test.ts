import { Box3, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { CAR_LENGTH, CAR_WIDTH, type CarPose } from '../track/cars';
import { buildCars, CAR_HEIGHT_MAX, carHeightAt, findCars, placeCars } from './cars';
import { must } from '../track/testLayouts';
import { PALETTE } from './palette';

function child(parent: Object3D, name: string): Object3D {
  const found = parent.getObjectByName(name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

describe('buildCars', () => {
  it('is a group of three named cars with different shapes', () => {
    const cars = buildCars();
    expect(cars.name).toBe('cars');
    expect(cars.children.map((c) => c.name)).toEqual(['car-1', 'car-2', 'car-3']);
    expect(new Set(cars.children.map((c) => c.userData.shape)).size).toBe(3);
  });

  it('gives each car a body and four named wheels', () => {
    for (const car of buildCars().children) {
      child(car, 'body');
      for (const w of ['front-left', 'front-right', 'rear-left', 'rear-right']) child(car, `wheel-${w}`);
    }
  });

  it('paints the three bodies in three different palette colours', () => {
    const colours = buildCars().children.map((car) => {
      const shell = child(car, 'shell') as Mesh;
      return (shell.material as MeshStandardMaterial).color.getHex();
    });
    expect(new Set(colours)).toEqual(new Set([PALETTE.carRed, PALETTE.carBlue, PALETTE.carYellow]));
  });

  it('keeps each car small and lower than a wagon wall', () => {
    const cars = buildCars();
    cars.updateMatrixWorld(true);
    for (const car of cars.children) {
      const box = new Box3().setFromObject(car);
      expect(box.max.x - box.min.x).toBeLessThanOrEqual(CAR_LENGTH + 1e-6);
      expect(box.max.z - box.min.z).toBeLessThanOrEqual(CAR_WIDTH + 0.04);
      expect(box.max.y).toBeLessThanOrEqual(CAR_HEIGHT_MAX + 1e-9);
      expect(box.max.y).toBeLessThan(0.23);
    }
  });

  it('casts and receives shadows on every part', () => {
    buildCars().traverse((o) => {
      if (o instanceof Mesh) {
        expect(o.castShadow).toBe(true);
        expect(o.receiveShadow).toBe(true);
      }
    });
  });

  it('six cars repeat the three shapes and colours', () => {
    const cars = buildCars(6);
    expect(cars.children.map((c) => c.name)).toEqual(['car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6']);
    const kids = cars.children;
    for (const [i, j] of [[3, 0], [4, 1], [5, 2]] as const) {
      expect(kids[i]?.userData.shape).toEqual(kids[j]?.userData.shape);
    }
    const hex = (o: Object3D | undefined): number =>
      (((o && child(o, 'shell')) as Mesh).material as MeshStandardMaterial).color.getHex();
    expect(hex(kids[3])).toBe(hex(kids[0]));
  });

  it('places all six by id', () => {
    const cars = buildCars(6);
    const poses: CarPose[] = [0, 1, 2, 3, 4, 5].map((id) => ({ position: { x: 10 + id, z: 0 }, yaw: 0, distance: 0, id }));
    placeCars(cars, poses, 0.015, []);
    expect(cars.children.every((c) => c.visible)).toBe(true);
    expect(cars.children.map((c) => c.position.x)).toEqual([10, 11, 12, 13, 14, 15]);
  });

  it('builds as many cars as asked', () => {
    expect(buildCars(5).children).toHaveLength(5);
  });

  it('builds identically twice', () => {
    const snapshot = (): number[] => {
      const g = buildCars();
      g.updateMatrixWorld(true);
      const out: number[] = [];
      g.traverse((o) => out.push(...o.matrixWorld.elements));
      return out;
    };
    expect(snapshot()).toEqual(snapshot());
  });

  it('is found as a direct child by findCars', () => {
    const cars = buildCars();
    const root = new Group();
    root.add(cars);
    expect(findCars(root)).toBe(cars);
    expect(findCars(cars)).toBeNull();
  });
});

describe('placeCars', () => {
  it('puts each car on its pose and hides one without', () => {
    const cars = buildCars();
    const poses: CarPose[] = [
      { position: { x: 1, z: 2 }, yaw: 0.5, distance: 1 },
      { position: { x: 3, z: 4 }, yaw: -1, distance: 3 },
    ];
    placeCars(cars, poses, 0.015, []);
    const [a, b, c] = cars.children;
    expect(a?.position.x).toBe(1);
    expect(a?.position.z).toBe(2);
    expect(a?.position.y).toBe(0.015);
    expect(a?.rotation.y).toBe(0.5);
    expect(b?.rotation.y).toBe(-1);
    expect(c?.visible).toBe(false);
  });
});

describe('placeCars with ids', () => {
  it('puts each pose on the car its id names, whatever the order', () => {
    const cars = buildCars();
    placeCars(cars, [
      { position: { x: 1, z: 0 }, yaw: 0, distance: 1, id: 2 },
      { position: { x: 2, z: 0 }, yaw: 0, distance: 2, id: 0 },
      { position: { x: 3, z: 0 }, yaw: 0, distance: 3, id: 1 },
    ], 0.015, []);
    expect(cars.children.map((car) => car.position.x)).toEqual([2, 3, 1]);
  });
});

describe('carHeightAt', () => {
  const decks = [{ centre: 6, top: 0.063 }];
  it('rides the deck over the crossing and the road clear of it', () => {
    expect(carHeightAt(6, 0.015, decks)).toBeCloseTo(0.063, 9);
    expect(carHeightAt(6.17, 0.015, decks)).toBeCloseTo(0.063, 6);
    expect(carHeightAt(5.55, 0.015, decks)).toBeCloseTo(0.015, 9);
    expect(carHeightAt(7, 0.015, decks)).toBe(0.015);
    expect(carHeightAt(6.31, 0.015, decks)).toBeCloseTo((0.015 + 0.063) / 2, 2);
    expect(carHeightAt(5.69, 0.015, decks)).toBeCloseTo((0.015 + 0.063) / 2, 2);
  });
  it('is the road height with no decks', () => {
    expect(carHeightAt(6, 0.015, [])).toBe(0.015);
  });
});

describe('placeCars on a climbing road', () => {
  it('lifts the car by the pose height and tilts it nose-up about its own side axis', () => {
    const cars = buildCars(1);
    placeCars(cars, [{ position: { x: 4, z: 2 }, yaw: 1, distance: 0, y: 0.05, pitch: 0.05 }], 0.015, []);
    const car = must(cars.children[0]);
    expect(car.position.y).toBeCloseTo(carHeightAt(0, 0.015, []) + 0.05, 12);
    expect(car.rotation.z).toBeCloseTo(0.05, 12);
    expect(car.rotation.y).toBeCloseTo(1, 12);
    expect(car.rotation.order).toBe('YZX');
  });

  it('places a pose without them as before', () => {
    const cars = buildCars(1);
    placeCars(cars, [{ position: { x: 4, z: 2 }, yaw: 1, distance: 0 }], 0.015, []);
    const car = must(cars.children[0]);
    expect(car.position.y).toBe(carHeightAt(0, 0.015, []));
    expect(car.rotation.z).toBe(0);
  });
});
