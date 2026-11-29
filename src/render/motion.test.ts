import { Box3, CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { mainRodPose } from '../track/mainRod';
import { QUARTER_TURN, TAU } from '../track/wheels';
import {
  buildLocomotive,
  CRANK_RADIUS,
  CROSSHEAD_NAME_PREFIX,
  CYLINDER_NAME_PREFIX,
  GUIDE_NAME_PREFIX,
  LOCOMOTIVE_LENGTH,
  LOCOMOTIVE_WHEEL_RADIUS,
  MAIN_ROD_LENGTH,
  MAIN_ROD_NAME_PREFIX,
  PISTON_LENGTH,
  placeMainRods,
  placeRods,
} from './locomotive';
import { PALETTE } from './palette';
import { buildWagons } from './wagons';
import { spinWheels, WHEEL_MARK_NAME } from './wheels';

const ANGLES = [0, 0.7, TAU / 4, 2, TAU / 2, 4, (3 * TAU) / 4];
const SWEEP = Array.from({ length: 64 }, (_, k) => (k * TAU) / 64);
const PREFIXES = [MAIN_ROD_NAME_PREFIX, CROSSHEAD_NAME_PREFIX, CYLINDER_NAME_PREFIX, GUIDE_NAME_PREFIX];
const SIDES = [
  { name: 'right', sign: 1, mid: 'wheel-1', nose: 'wheel-2', wheels: ['wheel-0', 'wheel-1', 'wheel-2'], rod: 'rod-right' },
  { name: 'left', sign: -1, mid: 'wheel-4', nose: 'wheel-5', wheels: ['wheel-3', 'wheel-4', 'wheel-5'], rod: 'rod-left' },
] as const;

function named(root: Object3D, name: string): Mesh {
  const o = root.getObjectByName(name);
  if (!(o instanceof Mesh)) throw new Error(`no mesh ${name}`);
  return o;
}

function direct(root: Object3D, name: string): Mesh {
  const o = root.children.find((c) => c.name === name);
  if (!(o instanceof Mesh)) throw new Error(`no direct mesh ${name}`);
  return o;
}

function boxOf(o: Object3D): Box3 {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o);
}

function settle(loco: Object3D, angle: number): void {
  spinWheels(loco, angle);
  placeRods(loco, angle);
  placeMainRods(loco, angle);
  loco.updateMatrixWorld(true);
}

function state(o: Object3D): number[] {
  return [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z];
}

describe('cylinders, crossheads and main rods', () => {
  it('has one of each per side, as shadowed palette-coloured meshes', () => {
    const loco = buildLocomotive();
    for (const side of SIDES) {
      for (const prefix of PREFIXES) {
        const found = loco.children.filter((c) => c.name === `${prefix}${side.name}`);
        expect(found).toHaveLength(1);
        const mesh = found[0] as Mesh;
        expect(mesh).toBeInstanceOf(Mesh);
        expect(Math.sign(mesh.position.z)).toBe(side.sign);
        expect(mesh.castShadow).toBe(true);
        expect(mesh.receiveShadow).toBe(true);
        expect(Object.values(PALETTE)).toContain((mesh.material as MeshStandardMaterial).color.getHex());
      }
      expect(direct(loco, `${CYLINDER_NAME_PREFIX}${side.name}`).geometry).toBeInstanceOf(CylinderGeometry);
      const crosshead = direct(loco, `${CROSSHEAD_NAME_PREFIX}${side.name}`);
      expect(crosshead.children).toHaveLength(1);
      const piston = crosshead.children[0] as Mesh;
      expect(piston.name).toBe('piston-rod');
      expect(piston).toBeInstanceOf(Mesh);
      expect(piston.castShadow).toBe(true);
      expect(piston.receiveShadow).toBe(true);
      expect(Object.values(PALETTE)).toContain((piston.material as MeshStandardMaterial).color.getHex());
    }
  });

  it('puts each cylinder ahead of the first wheel and within the engine', () => {
    const loco = buildLocomotive();
    for (const side of SIDES) {
      const cylinder = direct(loco, `${CYLINDER_NAME_PREFIX}${side.name}`);
      const nose = named(loco, side.nose);
      const box = boxOf(cylinder);
      expect(box.min.x).toBeGreaterThanOrEqual(nose.position.x);
      expect(cylinder.position.x).toBeGreaterThanOrEqual(nose.position.x + LOCOMOTIVE_WHEEL_RADIUS);
      expect(box.max.x).toBeLessThanOrEqual(LOCOMOTIVE_LENGTH / 2 + 1e-9);
      expect(box.min.y).toBeGreaterThan(0);
    }
  });

  it('keeps every new part outboard of the frame, wheels and side rods through the turn', () => {
    const loco = buildLocomotive();
    for (const theta of SWEEP) {
      settle(loco, theta);
      for (const side of SIDES) {
        const inner = [named(loco, 'frame'), named(loco, side.rod), ...side.wheels.map((w) => named(loco, w))];
        const edge = Math.max(...inner.map((o) => (side.sign === 1 ? boxOf(o).max.z : -boxOf(o).min.z)));
        for (const prefix of PREFIXES) {
          const box = boxOf(direct(loco, `${prefix}${side.name}`));
          const face = side.sign === 1 ? box.min.z : -box.max.z;
          expect(face).toBeGreaterThan(edge);
          expect(box.min.y).toBeGreaterThan(0);
        }
      }
    }
  });

  it('rides the main rod on the middle wheel pin and on the crosshead', () => {
    const loco = buildLocomotive();
    for (const theta of ANGLES) {
      settle(loco, theta);
      for (const side of SIDES) {
        const main = direct(loco, `${MAIN_ROD_NAME_PREFIX}${side.name}`);
        const crosshead = direct(loco, `${CROSSHEAD_NAME_PREFIX}${side.name}`);
        const mark = named(loco, side.mid).children.find((c) => c.name === WHEEL_MARK_NAME);
        if (!mark) throw new Error('no mark');
        const markAt = mark.getWorldPosition(new Vector3());
        const back = main.localToWorld(new Vector3(-MAIN_ROD_LENGTH / 2, 0, 0));
        const front = main.localToWorld(new Vector3(MAIN_ROD_LENGTH / 2, 0, 0));
        expect(back.x).toBeCloseTo(markAt.x, 9);
        expect(back.y).toBeCloseTo(markAt.y, 9);
        expect(front.x).toBeCloseTo(crosshead.position.x, 9);
        expect(front.y).toBeCloseTo(LOCOMOTIVE_WHEEL_RADIUS, 9);
      }
    }
  });

  it('slides the crosshead straight through its stroke', () => {
    const loco = buildLocomotive();
    expect(named(loco, 'wheel-1').position.x).toBe(0);
    for (const side of SIDES) {
      const crosshead = direct(loco, `${CROSSHEAD_NAME_PREFIX}${side.name}`);
      const z = crosshead.position.z;
      const xs: number[] = [];
      for (const theta of SWEEP) {
        placeMainRods(loco, theta);
        expect(crosshead.position.y).toBe(LOCOMOTIVE_WHEEL_RADIUS);
        expect([crosshead.rotation.x, crosshead.rotation.y, crosshead.rotation.z]).toEqual([0, 0, 0]);
        expect(crosshead.position.z).toBe(z);
        xs.push(crosshead.position.x);
      }
      expect(Math.min(...xs)).toBeCloseTo(MAIN_ROD_LENGTH - CRANK_RADIUS, 3);
      expect(Math.max(...xs)).toBeCloseTo(MAIN_ROD_LENGTH + CRANK_RADIUS, 3);
    }
  });

  it('keeps the block in its guide and the piston in its cylinder', () => {
    const loco = buildLocomotive();
    for (const theta of SWEEP) {
      settle(loco, theta);
      for (const side of SIDES) {
        const crosshead = direct(loco, `${CROSSHEAD_NAME_PREFIX}${side.name}`);
        const guide = boxOf(direct(loco, `${GUIDE_NAME_PREFIX}${side.name}`));
        const cylinder = boxOf(direct(loco, `${CYLINDER_NAME_PREFIX}${side.name}`));
        crosshead.geometry.computeBoundingBox();
        const own = crosshead.geometry.boundingBox as Box3;
        const block = { min: { x: crosshead.position.x + own.min.x }, max: { x: crosshead.position.x + own.max.x } };
        const piston = boxOf(crosshead.children[0] as Mesh);
        expect(block.min.x).toBeGreaterThanOrEqual(guide.min.x - 1e-6);
        expect(block.max.x).toBeLessThanOrEqual(guide.max.x + 1e-6);
        expect(piston.max.x).toBeGreaterThan(cylinder.min.x);
        expect(piston.max.x).toBeLessThan(cylinder.max.x);
        expect(piston.max.x - piston.min.x).toBeCloseTo(PISTON_LENGTH, 3);
        expect(piston.min.z).toBeGreaterThanOrEqual(cylinder.min.z - 1e-6);
        expect(piston.max.z).toBeLessThanOrEqual(cylinder.max.z + 1e-6);
      }
    }
  });

  it('tilts the main rod only about the across axis, within bounds', () => {
    const loco = buildLocomotive();
    const right = direct(loco, `${MAIN_ROD_NAME_PREFIX}right`);
    placeMainRods(loco, 0);
    expect(right.rotation.z).toBeCloseTo(0, 9);
    placeMainRods(loco, TAU / 4);
    expect(right.rotation.z).toBeCloseTo(mainRodPose(TAU / 4, CRANK_RADIUS, MAIN_ROD_LENGTH).tilt, 9);
    expect(right.rotation.z).toBeGreaterThan(0);
    for (const side of SIDES) {
      const main = direct(loco, `${MAIN_ROD_NAME_PREFIX}${side.name}`);
      const cylinder = boxOf(direct(loco, `${CYLINDER_NAME_PREFIX}${side.name}`));
      const z = main.position.z;
      for (const theta of SWEEP) {
        settle(loco, theta);
        expect(Math.abs(main.rotation.z)).toBeLessThanOrEqual(Math.asin(CRANK_RADIUS / MAIN_ROD_LENGTH) + 1e-9);
        expect(main.rotation.x).toBe(0);
        expect(main.rotation.y).toBe(0);
        expect(main.position.z).toBe(z);
        expect(boxOf(main).max.x).toBeLessThan(cylinder.min.x);
      }
    }
  });

  it('keeps the left side a quarter-turn ahead of the right', () => {
    const loco = buildLocomotive();
    const rightMain = direct(loco, `${MAIN_ROD_NAME_PREFIX}right`);
    const leftMain = direct(loco, `${MAIN_ROD_NAME_PREFIX}left`);
    const rightHead = direct(loco, `${CROSSHEAD_NAME_PREFIX}right`);
    const leftHead = direct(loco, `${CROSSHEAD_NAME_PREFIX}left`);
    for (const theta of ANGLES) {
      placeMainRods(loco, theta);
      const left = [leftHead.position.x, leftMain.position.x, leftMain.position.y, leftMain.rotation.z];
      placeMainRods(loco, theta + QUARTER_TURN);
      const right = [rightHead.position.x, rightMain.position.x, rightMain.position.y, rightMain.rotation.z];
      left.forEach((v, i) => expect(v).toBeCloseTo(right[i] ?? NaN, 9));
    }
  });

  it('stops, repeats and reverses without drifting', () => {
    const loco = buildLocomotive();
    const parts = SIDES.flatMap((s) => [direct(loco, `${MAIN_ROD_NAME_PREFIX}${s.name}`), direct(loco, `${CROSSHEAD_NAME_PREFIX}${s.name}`)]);
    placeMainRods(loco, 1);
    const once = parts.map(state);
    placeMainRods(loco, 1);
    expect(parts.map(state)).toEqual(once);
    placeMainRods(loco, 2.5);
    placeMainRods(loco, 1);
    expect(parts.map(state)).toEqual(once);
    placeMainRods(loco, -TAU / 4);
    expect(direct(loco, `${MAIN_ROD_NAME_PREFIX}right`).rotation.z).toBeLessThan(0);
    expect(direct(loco, `${CROSSHEAD_NAME_PREFIX}right`).position.x).toBeCloseTo(
      Math.sqrt(MAIN_ROD_LENGTH ** 2 - CRANK_RADIUS ** 2),
      9,
    );
  });

  it('leaves the side rods only translating', () => {
    const loco = buildLocomotive();
    for (const theta of ANGLES) {
      settle(loco, theta);
      for (const side of SIDES) {
        const rod = direct(loco, side.rod);
        expect([rod.rotation.x, rod.rotation.y, rod.rotation.z]).toEqual([0, 0, 0]);
      }
    }
  });

  it('leaves the wagons alone', () => {
    const wagons = buildWagons();
    wagons.traverse((o) => {
      expect(PREFIXES.some((p) => o.name.startsWith(p))).toBe(false);
      expect(o.name).not.toBe('piston-rod');
    });
    const before: number[][] = [];
    wagons.traverse((o) => before.push(state(o)));
    placeMainRods(wagons, 1);
    const after: number[][] = [];
    wagons.traverse((o) => after.push(state(o)));
    expect(after).toEqual(before);
  });
});
