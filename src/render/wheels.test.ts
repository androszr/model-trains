import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildLocomotive, LOCOMOTIVE_WHEEL_RADIUS } from './locomotive';
import { PALETTE } from './palette';
import { buildWagons, WAGON_WHEEL_RADIUS } from './wagons';
import { spinWheels, WHEEL_MARK_NAME, WHEEL_MARK_OFFSET } from './wheels';

function wheelsOf(root: Object3D): Object3D[] {
  const found: Object3D[] = [];
  root.traverse((o) => {
    if (o.name.startsWith('wheel-')) found.push(o);
  });
  return found;
}

function markOf(wheel: Object3D): Mesh {
  const marks = wheel.children.filter((c) => c.name === WHEEL_MARK_NAME);
  expect(marks).toHaveLength(1);
  const mark = marks[0];
  if (!(mark instanceof Mesh)) throw new Error(`${wheel.name} has no mark mesh`);
  return mark;
}

function wheelNamed(root: Object3D, name: string): Object3D {
  const wheel = root.getObjectByName(name);
  if (!wheel) throw new Error(`no ${name}`);
  return wheel;
}

describe('wheel marks', () => {
  it('puts exactly one mark on each of the engine’s six wheels', () => {
    const loco = buildLocomotive();
    const wheels = loco.children.filter((c) => c.name.startsWith('wheel-'));
    expect(wheels).toHaveLength(6);
    for (const wheel of wheels) markOf(wheel);
  });

  it('puts exactly one mark on each of the twelve wagon wheels', () => {
    const wheels = wheelsOf(buildWagons());
    expect(wheels).toHaveLength(12);
    for (const wheel of wheels) markOf(wheel);
  });

  it('colours every mark from the palette, and every mark casts a shadow', () => {
    const colours = Object.values(PALETTE) as number[];
    for (const root of [buildLocomotive(), buildWagons()]) {
      for (const wheel of wheelsOf(root)) {
        const mark = markOf(wheel);
        expect(mark.material).toBeInstanceOf(MeshStandardMaterial);
        expect(colours).toContain((mark.material as MeshStandardMaterial).color.getHex());
        expect(mark.castShadow).toBe(true);
      }
    }
  });
  it('stands every mark out of both faces of its wheel, so it can be seen at all', () => {
    for (const root of [buildLocomotive(), buildWagons()]) {
      const wheels = wheelsOf(root);
      expect(wheels.length).toBeGreaterThan(0);
      for (const wheel of wheels) {
        if (!(wheel instanceof Mesh) || !(wheel.geometry instanceof CylinderGeometry)) throw new Error(`${wheel.name} is not a cylinder`);
        const mark = markOf(wheel);
        if (!(mark.geometry instanceof BoxGeometry)) throw new Error('mark is not a box');
        // Both share the wheel's frame: the axle is local y, the mark centred on it.
        const halfWidth = wheel.geometry.parameters.height / 2;
        const halfExtent = mark.geometry.parameters.height / 2;
        expect(mark.position.y).toBe(0);
        expect(halfExtent).toBeGreaterThan(halfWidth);
        // Inside the rim, so it reads as a mark on the face, not a stud on the tyre.
        expect(mark.position.x + mark.geometry.parameters.width / 2).toBeLessThan(wheel.geometry.parameters.radiusTop);
      }
    }
  });
});

describe('spinWheels', () => {
  it('turns a wheel rolling forward so the mark at its front goes down', () => {
    const r = LOCOMOTIVE_WHEEL_RADIUS;
    const loco = buildLocomotive();
    const wheel = wheelNamed(loco, 'wheel-0');
    const mark = markOf(wheel);
    const markAt = (angle: number): Vector3 => {
      spinWheels(loco, angle);
      loco.updateMatrixWorld(true);
      return mark.getWorldPosition(new Vector3());
    };

    const rest = markAt(0);
    expect(rest.x).toBeCloseTo(wheel.position.x + WHEEL_MARK_OFFSET * r, 9);
    expect(rest.y).toBeCloseTo(r, 9);

    const forward = markAt(Math.PI / 2);
    expect(forward.x).toBeCloseTo(wheel.position.x, 9);
    expect(forward.y).toBeCloseTo(r - WHEEL_MARK_OFFSET * r, 9);

    const backward = markAt(-Math.PI / 2);
    expect(backward.x).toBeCloseTo(wheel.position.x, 9);
    expect(backward.y).toBeCloseTo(r + WHEEL_MARK_OFFSET * r, 9);
  });

  it('does nothing to a group with no wheels', () => {
    const group = new Group();
    const child = new Mesh();
    child.name = 'body';
    child.rotation.set(0.1, 0.2, 0.3);
    group.add(child);
    spinWheels(group, 1.2);
    expect([group.rotation.x, group.rotation.y, group.rotation.z]).toEqual([0, 0, 0]);
    expect([child.rotation.x, child.rotation.y, child.rotation.z]).toEqual([0.1, 0.2, 0.3]);
  });

  it('keeps every wagon wheel lying across the track while it spins', () => {
    const wagons = buildWagons();
    spinWheels(wagons, 1);
    const wheels = wheelsOf(wagons);
    expect(wheels).toHaveLength(12);
    for (const wheel of wheels) {
      expect(wheel.rotation.x).toBeCloseTo(Math.PI / 2, 12);
      expect(wheel.rotation.y).toBe(-1);
      expect(wheel.rotation.z).toBe(0);
    }
  });

  it('leaves the marks themselves alone', () => {
    const loco = buildLocomotive();
    spinWheels(loco, 2);
    for (const wheel of wheelsOf(loco)) {
      const mark = markOf(wheel);
      expect([mark.rotation.x, mark.rotation.y, mark.rotation.z]).toEqual([0, 0, 0]);
    }
  });

  it('sets the left-side marks a quarter-turn ahead of the right', () => {
    const r = LOCOMOTIVE_WHEEL_RADIUS;
    const loco = buildLocomotive();
    const wheel = wheelNamed(loco, 'wheel-3');
    const mark = markOf(wheel);
    const markAt = (angle: number): Vector3 => {
      spinWheels(loco, angle);
      loco.updateMatrixWorld(true);
      return mark.getWorldPosition(new Vector3());
    };
    const rest = markAt(0);
    expect(rest.x).toBeCloseTo(wheel.position.x, 9);
    expect(rest.y).toBeCloseTo(r - WHEEL_MARK_OFFSET * r, 9);
    const forward = markAt(Math.PI / 2);
    expect(forward.x).toBeCloseTo(wheel.position.x - WHEEL_MARK_OFFSET * r, 9);
    expect(forward.y).toBeCloseTo(r, 9);
  });

  it('leaves every wagon mark at the front of its wheel', () => {
    for (const wheel of wheelsOf(buildWagons())) {
      const p = markOf(wheel).position;
      expect([p.x, p.y, p.z]).toEqual([WHEEL_MARK_OFFSET * WAGON_WHEEL_RADIUS, 0, 0]);
    }
  });
});
