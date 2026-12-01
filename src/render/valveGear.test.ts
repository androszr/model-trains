import { Box3, BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { returnCrankLength, valveGearPose } from '../track/valveGear';
import { crankOffset, QUARTER_TURN, TAU } from '../track/wheels';
import {
  buildLocomotive,
  CROSSHEAD_NAME_PREFIX,
  CYLINDER_NAME_PREFIX,
  ECCENTRIC_LEAD,
  ECCENTRIC_RADIUS,
  ECCENTRIC_ROD_LENGTH,
  ECCENTRIC_ROD_NAME_PREFIX,
  GUIDE_NAME_PREFIX,
  LINK_ARM,
  LINK_NAME_PREFIX,
  LINK_PIVOT_X,
  LINK_PIVOT_Y,
  LOCOMOTIVE_WHEEL_RADIUS,
  MAIN_ROD_LENGTH,
  MAIN_ROD_NAME_PREFIX,
  placeMainRods,
  placeRods,
  placeValveGear,
  RETURN_CRANK_NAME_PREFIX,
  TRUNNION_NAME_PREFIX,
  VALVE_GEAR,
} from './locomotive';
import { PALETTE } from './palette';
import { buildWagons } from './wagons';
import { spinWheels, WHEEL_MARK_NAME } from './wheels';

const ANGLES = [0, 0.7, TAU / 4, 2, TAU / 2, 4, (3 * TAU) / 4];
const TURN = Array.from({ length: 64 }, (_, k) => (k * TAU) / 64);
const PREFIXES = [RETURN_CRANK_NAME_PREFIX, ECCENTRIC_ROD_NAME_PREFIX, LINK_NAME_PREFIX, TRUNNION_NAME_PREFIX];
const RETURN_CRANK_LENGTH = returnCrankLength(VALVE_GEAR);
const AXLE_Y = LOCOMOTIVE_WHEEL_RADIUS;
const SIDES = [
  { name: 'right', sign: 1, mid: 'wheel-1', wheels: ['wheel-0', 'wheel-1', 'wheel-2'], rod: 'rod-right', phase: 0 },
  { name: 'left', sign: -1, mid: 'wheel-4', wheels: ['wheel-3', 'wheel-4', 'wheel-5'], rod: 'rod-left', phase: QUARTER_TURN },
] as const;

function named(root: Object3D, name: string): Mesh {
  const o = root.children.find((c) => c.name === name);
  if (!(o instanceof Mesh)) throw new Error(`no direct mesh ${name}`);
  return o;
}

function boxOf(o: Object3D): Box3 {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o);
}

function pose(loco: Object3D, angle: number): void {
  spinWheels(loco, angle);
  placeRods(loco, angle);
  placeMainRods(loco, angle);
  placeValveGear(loco, angle);
  loco.updateMatrixWorld(true);
}

function xy(v: Vector3): [number, number] {
  return [v.x, v.y];
}

function expectXy(a: [number, number], b: [number, number], places = 9): void {
  expect(a[0]).toBeCloseTo(b[0], places);
  expect(a[1]).toBeCloseTo(b[1], places);
}

function state(o: Object3D): number[] {
  return [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z];
}

describe('valve gear on the engine', () => {
  it('has one return crank, eccentric rod, expansion link and trunnion per side', () => {
    const loco = buildLocomotive();
    for (const prefix of PREFIXES) {
      expect(loco.children.filter((c) => c.name.startsWith(prefix))).toHaveLength(2);
    }
    for (const side of SIDES) {
      for (const prefix of PREFIXES) {
        const m = named(loco, `${prefix}${side.name}`);
        expect(Math.sign(m.position.z)).toBe(side.sign);
        expect(m.castShadow).toBe(true);
        expect(m.receiveShadow).toBe(true);
        expect(Object.values(PALETTE)).toContain((m.material as MeshStandardMaterial).color.getHex());
      }
      expect(named(loco, `${LINK_NAME_PREFIX}${side.name}`).geometry).toBeInstanceOf(BoxGeometry);
      expect(named(loco, `${TRUNNION_NAME_PREFIX}${side.name}`).geometry).toBeInstanceOf(CylinderGeometry);
    }
  });

  it('lies outboard of the frame, wheels, side rod and main rod at every angle', () => {
    const loco = buildLocomotive();
    for (const side of SIDES) {
      const inboardParts = [named(loco, 'frame'), ...side.wheels.map((w) => named(loco, w)), named(loco, side.rod), named(loco, `${MAIN_ROD_NAME_PREFIX}${side.name}`)];
      for (const t of TURN) {
        pose(loco, t);
        const inboard = Math.max(...inboardParts.map((p) => (side.sign === 1 ? boxOf(p).max.z : -boxOf(p).min.z)));
        for (const prefix of PREFIXES) {
          const b = boxOf(named(loco, `${prefix}${side.name}`));
          expect(side.sign === 1 ? b.min.z : -b.max.z).toBeGreaterThan(inboard);
          expect(b.min.y).toBeGreaterThan(0);
        }
      }
    }
  });

  it("rides the middle wheel's pin and carries the eccentric pin", () => {
    const loco = buildLocomotive();
    expect(named(loco, 'wheel-1').position.x).toBe(0);
    for (const side of SIDES) {
      const crank = named(loco, `${RETURN_CRANK_NAME_PREFIX}${side.name}`);
      const main = named(loco, `${MAIN_ROD_NAME_PREFIX}${side.name}`);
      const markObj = named(loco, side.mid).children.find((c) => c.name === WHEEL_MARK_NAME);
      if (!markObj) throw new Error('no mark');
      for (const t of ANGLES) {
        pose(loco, t);
        const rear = xy(crank.localToWorld(new Vector3(-RETURN_CRANK_LENGTH / 2, 0, 0)));
        expectXy(rear, xy(markObj.getWorldPosition(new Vector3())));
        expectXy(rear, xy(main.localToWorld(new Vector3(-MAIN_ROD_LENGTH / 2, 0, 0))));
        const e = crankOffset(t, ECCENTRIC_RADIUS, side.phase + ECCENTRIC_LEAD);
        expectXy(xy(crank.localToWorld(new Vector3(RETURN_CRANK_LENGTH / 2, 0, 0))), [e.along, AXLE_Y + e.up]);
      }
    }
  });

  it("joins the eccentric pin to the link's foot with the eccentric rod", () => {
    const loco = buildLocomotive();
    for (const side of SIDES) {
      const rod = named(loco, `${ECCENTRIC_ROD_NAME_PREFIX}${side.name}`);
      const link = named(loco, `${LINK_NAME_PREFIX}${side.name}`);
      for (const t of ANGLES) {
        pose(loco, t);
        const e = crankOffset(t, ECCENTRIC_RADIUS, side.phase + ECCENTRIC_LEAD);
        expectXy(xy(rod.localToWorld(new Vector3(-ECCENTRIC_ROD_LENGTH / 2, 0, 0))), [e.along, AXLE_Y + e.up]);
        expectXy(xy(rod.localToWorld(new Vector3(ECCENTRIC_ROD_LENGTH / 2, 0, 0))), xy(link.localToWorld(new Vector3(0, -LINK_ARM, 0))));
      }
    }
  });

  it('rocks the link about a pivot that never moves, once per turn', () => {
    const loco = buildLocomotive();
    const right = named(loco, `${LINK_NAME_PREFIX}right`);
    const built = SIDES.map((s) => ({
      link: named(loco, `${LINK_NAME_PREFIX}${s.name}`),
      pos: named(loco, `${LINK_NAME_PREFIX}${s.name}`).position.clone(),
      trunnion: named(loco, `${TRUNNION_NAME_PREFIX}${s.name}`),
      trunnionState: state(named(loco, `${TRUNNION_NAME_PREFIX}${s.name}`)),
    }));
    expect(built[0]?.pos.x).toBe(LINK_PIVOT_X);
    expect(built[0]?.pos.y).toBe(LINK_PIVOT_Y);
    const angles: number[] = [];
    for (const t of TURN) {
      pose(loco, t);
      for (const b of built) {
        expect(b.link.position).toEqual(b.pos);
        expect(b.link.rotation.x).toBe(0);
        expect(b.link.rotation.y).toBe(0);
        expect(Math.abs(b.link.rotation.z)).toBeLessThanOrEqual(0.4);
        expect(state(b.trunnion)).toEqual(b.trunnionState);
      }
      angles.push(right.rotation.z);
    }
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.6);
    for (const t of ANGLES) {
      pose(loco, t);
      const once = right.rotation.z;
      pose(loco, t + TAU);
      expect(right.rotation.z).toBeCloseTo(once, 9);
    }
    pose(loco, (3 * TAU) / 4);
    expect(right.rotation.z).toBeCloseTo(valveGearPose((3 * TAU) / 4, VALVE_GEAR).linkAngle, 12);
  });

  it('stays above the slide bar and clear of the cylinder and the sliding block', () => {
    const loco = buildLocomotive();
    for (const side of SIDES) {
      const link = named(loco, `${LINK_NAME_PREFIX}${side.name}`);
      const rod = named(loco, `${ECCENTRIC_ROD_NAME_PREFIX}${side.name}`);
      const crank = named(loco, `${RETURN_CRANK_NAME_PREFIX}${side.name}`);
      const guide = named(loco, `${GUIDE_NAME_PREFIX}${side.name}`);
      const cylinder = named(loco, `${CYLINDER_NAME_PREFIX}${side.name}`);
      const crosshead = named(loco, `${CROSSHEAD_NAME_PREFIX}${side.name}`);
      const rodGeometry = rod.geometry as BoxGeometry;
      const crankGeometry = crank.geometry as BoxGeometry;
      for (const t of TURN) {
        pose(loco, t);
        const guideBox = boxOf(guide);
        expect(boxOf(link).min.y).toBeGreaterThan(guideBox.max.y);
        expect(boxOf(link).max.x).toBeLessThan(boxOf(cylinder).min.x);
        expect(boxOf(rod).max.x).toBeLessThan(boxOf(cylinder).min.x);
        const half = rodGeometry.parameters.width / 2;
        const depth = rodGeometry.parameters.height / 2;
        for (let i = 0; i <= 32; i++) {
          const p = rod.localToWorld(new Vector3((-1 + (2 * i) / 32) * half, -depth, 0));
          if (p.x >= guideBox.min.x) expect(p.y).toBeGreaterThan(guideBox.max.y);
          if (p.x >= boxOf(crosshead).min.x) expect(p.y).toBeGreaterThan(boxOf(crosshead).max.y);
        }
        const { width, height } = crankGeometry.parameters;
        for (const cx of [-width / 2, width / 2]) {
          for (const cy of [-height / 2, height / 2]) {
            const p = crank.localToWorld(new Vector3(cx, cy, 0));
            expect(Math.hypot(p.x, p.y - AXLE_Y)).toBeLessThanOrEqual(LOCOMOTIVE_WHEEL_RADIUS);
          }
        }
      }
    }
  });

  it('puts the left side a quarter-turn ahead of the right', () => {
    const loco = buildLocomotive();
    const right = SIDES[0].name;
    const left = SIDES[1].name;
    for (const t of ANGLES) {
      placeValveGear(loco, t);
      const l = [RETURN_CRANK_NAME_PREFIX, ECCENTRIC_ROD_NAME_PREFIX].map((p) => state(named(loco, `${p}${left}`)));
      const lLink = named(loco, `${LINK_NAME_PREFIX}${left}`).rotation.z;
      placeValveGear(loco, t + QUARTER_TURN);
      const r = [RETURN_CRANK_NAME_PREFIX, ECCENTRIC_ROD_NAME_PREFIX].map((p) => state(named(loco, `${p}${right}`)));
      for (let i = 0; i < 2; i++) {
        for (const k of [0, 1, 5]) expect(l[i]?.[k]).toBeCloseTo(r[i]?.[k] ?? NaN, 9);
      }
      expect(lLink).toBeCloseTo(named(loco, `${LINK_NAME_PREFIX}${right}`).rotation.z, 9);
    }
  });

  it('repeats, returns exactly and reverses without drifting', () => {
    const loco = buildLocomotive();
    const moving = SIDES.flatMap((s) => [RETURN_CRANK_NAME_PREFIX, ECCENTRIC_ROD_NAME_PREFIX, LINK_NAME_PREFIX].map((p) => named(loco, `${p}${s.name}`)));
    placeValveGear(loco, 1);
    const once = moving.map(state);
    placeValveGear(loco, 1);
    expect(moving.map(state)).toEqual(once);
    placeValveGear(loco, 2.5);
    placeValveGear(loco, 1);
    expect(moving.map(state)).toEqual(once);
    const link = named(loco, `${LINK_NAME_PREFIX}right`);
    placeValveGear(loco, -TAU / 4);
    expect(link.rotation.z).toBeGreaterThan(0.25);
    placeValveGear(loco, TAU / 4);
    expect(link.rotation.z).toBeLessThan(-0.25);
  });

  it('leaves the side rods, main rods and crossheads alone', () => {
    const loco = buildLocomotive();
    for (const t of ANGLES) {
      placeRods(loco, t);
      placeMainRods(loco, t);
      const others = loco.children.filter((c) => /^(rod-|main-rod-|crosshead-)/.test(c.name));
      const before = others.map(state);
      placeValveGear(loco, t + 2);
      expect(others.map(state)).toEqual(before);
      for (const name of ['rod-right', 'rod-left']) {
        const rod = named(loco, name);
        expect([rod.rotation.x, rod.rotation.y, rod.rotation.z]).toEqual([0, 0, 0]);
      }
    }
  });

  it('adds nothing to the wagons', () => {
    const wagons = buildWagons();
    wagons.traverse((o) => {
      for (const p of PREFIXES) expect(o.name.startsWith(p)).toBe(false);
    });
    const all: Object3D[] = [];
    wagons.traverse((o) => all.push(o));
    const before = all.map(state);
    placeValveGear(wagons, 1);
    expect(all.map(state)).toEqual(before);
  });
});
