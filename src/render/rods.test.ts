import { Box3, BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TRACK_GAUGE } from '../track/constants';
import { crankOffset, QUARTER_TURN, TAU } from '../track/wheels';
import { buildLocomotive, CRANK_RADIUS, LOCOMOTIVE_WHEEL_RADIUS, placeRods, ROD_NAME_PREFIX } from './locomotive';
import { PALETTE } from './palette';
import { buildWagons } from './wagons';
import { spinWheels, WHEEL_MARK_NAME } from './wheels';

const r = LOCOMOTIVE_WHEEL_RADIUS;
const ANGLES = [0, 0.7, TAU / 4, 2, TAU / 2, 4, (3 * TAU) / 4];

function named(root: Object3D, name: string): Mesh {
  const o = root.getObjectByName(name);
  if (!(o instanceof Mesh)) throw new Error(`no mesh ${name}`);
  return o;
}

function rodsOf(root: Object3D): Object3D[] {
  return root.children.filter((c) => c.name.startsWith(ROD_NAME_PREFIX));
}

function boxOf(o: Object3D): Box3 {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o);
}

describe('side rods', () => {
  it('has exactly two rods, one per side, as steel boxes that cast and receive shadows', () => {
    const loco = buildLocomotive();
    expect(rodsOf(loco)).toHaveLength(2);
    const right = named(loco, 'rod-right');
    const left = named(loco, 'rod-left');
    expect(right.position.z).toBeGreaterThan(0);
    expect(left.position.z).toBeLessThan(0);
    for (const rod of [right, left]) {
      expect(rod.geometry).toBeInstanceOf(BoxGeometry);
      expect(rod.castShadow).toBe(true);
      expect(rod.receiveShadow).toBe(true);
      expect(Object.values(PALETTE)).toContain((rod.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('reaches all three wheels of its side', () => {
    const loco = buildLocomotive();
    placeRods(loco, 0);
    const sides: [string, string[], number][] = [
      ['rod-right', ['wheel-0', 'wheel-1', 'wheel-2'], 0],
      ['rod-left', ['wheel-3', 'wheel-4', 'wheel-5'], QUARTER_TURN],
    ];
    for (const [rodName, wheels, phase] of sides) {
      const box = boxOf(named(loco, rodName));
      const pins = wheels.map((w) => named(loco, w).position.x + crankOffset(0, CRANK_RADIUS, phase).along);
      expect(box.min.x).toBeLessThanOrEqual(Math.min(...pins));
      expect(box.max.x).toBeGreaterThanOrEqual(Math.max(...pins));
    }
  });

  it('lies outside the wheel faces', () => {
    const loco = buildLocomotive();
    const wheelGeometry = named(loco, 'wheel-0').geometry as CylinderGeometry;
    const wheelWidth = wheelGeometry.parameters.height;
    for (const name of ['rod-right', 'rod-left']) {
      const rod = named(loco, name);
      const thickness = (rod.geometry as BoxGeometry).parameters.depth;
      expect(Math.abs(rod.position.z) - thickness / 2).toBeGreaterThanOrEqual(TRACK_GAUGE / 2 + wheelWidth / 2);
    }
  });

  it('never cuts the plate and never dips below the rail', () => {
    const loco = buildLocomotive();
    const frame = boxOf(named(loco, 'frame'));
    for (let k = 0; k < 64; k += 1) {
      placeRods(loco, (k * TAU) / 64);
      for (const rod of rodsOf(loco)) {
        const box = boxOf(rod);
        expect(box.min.z > frame.max.z || box.max.z < frame.min.z).toBe(true);
        expect(box.min.y).toBeGreaterThan(0);
      }
    }
  });

  it('rides exactly on the pins: the marks sit at the rod position on both sides', () => {
    const loco = buildLocomotive();
    const sides: [string, string[]][] = [
      ['rod-right', ['wheel-0', 'wheel-1', 'wheel-2']],
      ['rod-left', ['wheel-3', 'wheel-4', 'wheel-5']],
    ];
    for (const theta of ANGLES) {
      spinWheels(loco, theta);
      placeRods(loco, theta);
      loco.updateMatrixWorld(true);
      for (const [rodName, wheels] of sides) {
        const rod = named(loco, rodName);
        for (const w of wheels) {
          const wheel = named(loco, w);
          const mark = wheel.getObjectByName(WHEEL_MARK_NAME);
          if (!mark) throw new Error('no mark');
          const at = mark.getWorldPosition(new Vector3());
          expect(at.x).toBeCloseTo(wheel.position.x + rod.position.x, 9);
          expect(at.y).toBeCloseTo(rod.position.y, 9);
        }
      }
    }
  });

  it('puts the left side a quarter-turn ahead of the right', () => {
    const loco = buildLocomotive();
    expect(named(loco, 'rod-right').position.x).toBeCloseTo(CRANK_RADIUS, 9);
    expect(named(loco, 'rod-right').position.y).toBeCloseTo(r, 9);
    expect(named(loco, 'rod-left').position.x).toBeCloseTo(0, 9);
    expect(named(loco, 'rod-left').position.y).toBeCloseTo(r - CRANK_RADIUS, 9);
    for (const theta of ANGLES) {
      placeRods(loco, theta);
      const left = named(loco, 'rod-left').position;
      const want = crankOffset(theta + QUARTER_TURN, CRANK_RADIUS);
      expect(left.x).toBeCloseTo(want.along, 9);
      expect(left.y - r).toBeCloseTo(want.up, 9);
    }
  });

  it('stops, repeats and reverses with the wheels without drifting', () => {
    const loco = buildLocomotive();
    const right = named(loco, 'rod-right');
    placeRods(loco, 1);
    const first = right.position.clone();
    placeRods(loco, 1);
    expect(right.position).toEqual(first);
    placeRods(loco, 2.5);
    placeRods(loco, 1);
    expect(right.position).toEqual(first);
    placeRods(loco, -TAU / 4);
    expect(right.position.x).toBeCloseTo(0, 9);
    expect(right.position.y).toBeCloseTo(r + CRANK_RADIUS, 9);
  });

  it('only translates: no rotation, z unchanged', () => {
    const loco = buildLocomotive();
    const z = rodsOf(loco).map((rod) => rod.position.z);
    for (const theta of [...ANGLES, -1]) {
      placeRods(loco, theta);
      rodsOf(loco).forEach((rod, i) => {
        expect([rod.rotation.x, rod.rotation.y, rod.rotation.z]).toEqual([0, 0, 0]);
        expect(rod.position.z).toBe(z[i]);
      });
    }
  });

  it('leaves the wagons without rods', () => {
    const wagons = buildWagons();
    const before: Vector3[] = [];
    wagons.traverse((o) => {
      expect(o.name.startsWith(ROD_NAME_PREFIX)).toBe(false);
      before.push(o.position.clone());
    });
    placeRods(wagons, 1);
    const after: Vector3[] = [];
    wagons.traverse((o) => after.push(o.position.clone()));
    expect(after).toEqual(before);
  });

  it('carries three brass pins per rod, standing proud of its outer face', () => {
    const loco = buildLocomotive();
    for (const name of ['rod-right', 'rod-left']) {
      const rod = named(loco, name);
      const pins = rod.children.filter((c) => c.name.startsWith('pin-'));
      expect(pins).toHaveLength(3);
      const rodOuter = rod.position.z + Math.sign(rod.position.z) * ((rod.geometry as BoxGeometry).parameters.depth / 2);
      pins.forEach((pin, i) => {
        expect(pin).toBeInstanceOf(Mesh);
        expect(pin.castShadow).toBe(true);
        expect(pin.receiveShadow).toBe(true);
        expect(((pin as Mesh).material as MeshStandardMaterial).color.getHex()).toBe(PALETTE.locoBrass);
        loco.updateMatrixWorld(true);
        const box = new Box3().setFromObject(pin);
        const outer = Math.sign(rodOuter) > 0 ? box.max.z : box.min.z;
        expect(Math.abs(outer)).toBeGreaterThan(Math.abs(rodOuter));
        expect(pin.position.x).toBeCloseTo(named(loco, `wheel-${(name === 'rod-right' ? 0 : 3) + i}`).position.x, 9);
      });
    }
  });

  it('keeps each pin on its wheel mark at every angle', () => {
    const loco = buildLocomotive();
    for (const theta of ANGLES) {
      spinWheels(loco, theta);
      placeRods(loco, theta);
      loco.updateMatrixWorld(true);
      for (const [name, first] of [['rod-right', 0], ['rod-left', 3]] as const) {
        const rod = named(loco, name);
        rod.children.forEach((pin, i) => {
          const mark = named(loco, `wheel-${first + i}`).getObjectByName(WHEEL_MARK_NAME);
          if (!mark) throw new Error('no mark');
          const m = mark.getWorldPosition(new Vector3());
          const p = pin.getWorldPosition(new Vector3());
          expect(p.x).toBeCloseTo(m.x, 9);
          expect(p.y).toBeCloseTo(m.y, 9);
        });
      }
    }
  });
});
