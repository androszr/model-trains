import { Box3, Group, Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CELL_SIZE, TRACK_GAUGE } from '../track/constants';
import type { Pose } from '../track/path';
import { buildLocomotive, findLocomotive, LOCOMOTIVE_NAME, placeLocomotive } from './locomotive';
import { RAIL_TOP } from './track';

const poseFacing = (x: number, z: number, tangent: { x: number; z: number }): Pose => ({
  point: { x, z },
  tangent,
  heading: Math.atan2(-tangent.z, tangent.x),
});

const noseOf = (loco: ReturnType<typeof buildLocomotive>): Vector3 => new Vector3(1, 0, 0).applyQuaternion(loco.quaternion);

/** The model's solid bounds: a lamp's translucent light cone is not part of its body. */
function solidBounds(root: Object3D): Box3 {
  const box = new Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o instanceof Mesh && o.name !== 'glow') box.expandByObject(o);
  });
  return box;
}

describe('buildLocomotive', () => {
  it('is a little wider than the rails, longer than it is wide, and small beside a cell', () => {
    const loco = buildLocomotive();
    expect(loco.name).toBe(LOCOMOTIVE_NAME);
    const size = solidBounds(loco).getSize(new Vector3());
    expect(size.z).toBeGreaterThan(TRACK_GAUGE);
    expect(size.z).toBeLessThan(2 * TRACK_GAUGE);
    expect(size.x).toBeGreaterThan(size.z);
    expect(size.x).toBeLessThanOrEqual(0.6 * CELL_SIZE);
  });

  it('rests its wheels on y = 0, the top of the rail once placed', () => {
    const loco = buildLocomotive();
    const box = solidBounds(loco);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y).toBeLessThan(CELL_SIZE / 2);
    const wheels = loco.children.filter((c) => c.name.startsWith('wheel-'));
    expect(wheels).toHaveLength(6);
    for (const wheel of wheels) {
      expect(new Box3().setFromObject(wheel).min.y).toBeCloseTo(0, 6);
      expect(Math.abs(wheel.position.z)).toBeCloseTo(TRACK_GAUGE / 2, 9);
    }
  });

  it('casts a shadow from every part', () => {
    const meshes = buildLocomotive().children.filter((c): c is Mesh => c instanceof Mesh);
    expect(meshes.map((m) => m.name)).toEqual(expect.arrayContaining(['frame', 'boiler', 'cab', 'chimney']));
    for (const mesh of meshes) {
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
  });

  it('carries a nose lamp at the front of the boiler', () => {
    const loco = buildLocomotive();
    const lamp = loco.children.find((c) => c.name === 'lamp-nose');
    const boiler = loco.children.find((c) => c.name === 'boiler');
    expect(lamp).toBeDefined();
    expect(boiler).toBeDefined();
    if (!lamp || !boiler) return;
    expect(new Box3().setFromObject(lamp).max.x).toBeGreaterThanOrEqual(new Box3().setFromObject(boiler).max.x);
    expect(lamp.position.y).toBeGreaterThan(0);
    expect(lamp.position.y).toBeLessThan(CELL_SIZE / 2);
  });

  it('builds the same model every time (deterministic)', () => {
    const snapshot = () => {
      const loco = buildLocomotive();
      loco.updateMatrixWorld(true);
      return loco.children.map((c) => [c.name, c.matrix.toArray()]);
    };
    expect(snapshot()).toEqual(snapshot());
  });
});

describe('placeLocomotive', () => {
  it('stands it on the rails at the pose, nose pointing south', () => {
    const loco = buildLocomotive();
    expect(placeLocomotive(loco, poseFacing(2, 3, { x: 0, z: 1 }))).toBe(loco);
    expect(loco.position.x).toBe(2);
    expect(loco.position.y).toBe(RAIL_TOP);
    expect(loco.position.z).toBe(3);
    const nose = noseOf(loco);
    expect(nose.x).toBeCloseTo(0, 9);
    expect(nose.y).toBeCloseTo(0, 9);
    expect(nose.z).toBeCloseTo(1, 9);
  });

  it('turns the nose west for a westward pose, with no roll or pitch', () => {
    const loco = buildLocomotive();
    placeLocomotive(loco, poseFacing(1, 1, { x: -1, z: 0 }));
    const nose = noseOf(loco);
    expect(nose.x).toBeCloseTo(-1, 9);
    expect(nose.y).toBeCloseTo(0, 9);
    expect(nose.z).toBeCloseTo(0, 9);
    expect(loco.rotation.x).toBe(0);
    expect(loco.rotation.z).toBe(0);
  });

  it('follows a diagonal tangent on a curve', () => {
    const loco = buildLocomotive();
    const t = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };
    placeLocomotive(loco, poseFacing(0, 0, t));
    const nose = noseOf(loco);
    expect(nose.x).toBeCloseTo(t.x, 9);
    expect(nose.z).toBeCloseTo(t.z, 9);
  });
});

describe('findLocomotive', () => {
  it('finds it among the root’s children by name, or gives null', () => {
    const loco = buildLocomotive();
    const root = new Group();
    root.add(new Group(), loco);
    expect(findLocomotive(root)).toBe(loco);
    expect(findLocomotive(new Mesh())).toBeNull();
  });

  it('ignores a deeper object that shares the name', () => {
    const root = new Group();
    const holder = new Group();
    const impostor = new Group();
    impostor.name = LOCOMOTIVE_NAME;
    holder.add(impostor);
    root.add(holder);
    expect(findLocomotive(root)).toBeNull();
  });
});
