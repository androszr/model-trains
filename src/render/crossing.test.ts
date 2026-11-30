import { Box3, Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET, sampleLayout } from '../layouts/sample';
import { ROAD_WIDTH, SLEEPER_LENGTH } from '../track/constants';
import { cellCenter } from '../track/geometry';
import { buildCrossings, findCrossings, placeCrossing, POST_HEIGHT } from './crossing';
import { buildWorld } from './world';

const RAIL_HEAD = 0.075;

function find(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node);
  });
  return found;
}

/** The sample world's crossing and its centre in world space. */
function crossing(): { group: Object3D; centre: Vector3 } {
  const world = buildWorld(sampleLayout);
  world.updateMatrixWorld(true);
  const group = find(world, 'crossing-r-south-8');
  return { group, centre: group.getWorldPosition(new Vector3()) };
}

const box = (o: Object3D): Box3 => new Box3().setFromObject(o);

describe('buildCrossings', () => {
  it('builds every part of the sample crossing by name', () => {
    const crossings = buildCrossings(sampleLayout);
    expect(crossings.name).toBe('crossings');
    expect(crossings.children.map((c) => c.name)).toEqual(['crossing-r-north-6', 'crossing-r-south-8', 'crossing-r-west-20', 'crossing-r-west-2']);
    const holder = crossings.children.find((c) => c.name === 'crossing-r-south-8');
    expect(holder?.children.map((c) => c.name)).toEqual(['deck-centre', 'deck-left', 'deck-right', 'barrier-near', 'barrier-far']);
    for (const name of ['barrier-near', 'barrier-far']) {
      const barrier = find(crossings, name);
      expect(barrier.children.map((c) => c.name)).toEqual(['post', 'lamps', 'arm']);
      expect(find(barrier, 'arm').children.map((c) => c.name)).toEqual(['stripe-1', 'stripe-2', 'stripe-3', 'stripe-4']);
    }
  });

  it('sits on the crossing square in the world', () => {
    const { centre } = crossing();
    const cell = cellCenter(17 + LAYOUT_OFFSET.col, 8 + LAYOUT_OFFSET.row);
    const world = buildWorld(sampleLayout);
    expect(centre.x - world.position.x).toBeCloseTo(cell.x, 9);
    expect(centre.z - world.position.z).toBeCloseTo(cell.z, 9);
  });

  it('lays the deck above the ballast and below the rail tops', () => {
    const { group, centre } = crossing();
    for (const name of ['deck-centre', 'deck-left', 'deck-right']) {
      const b = box(find(group, name));
      expect(b.min.y).toBeGreaterThanOrEqual(0.02 - 1e-9);
      expect(b.max.y).toBeLessThanOrEqual(RAIL_HEAD - 1e-6);
      expect(b.max.y).toBeGreaterThan(0.045);
      expect(Math.abs(b.min.z - centre.z)).toBeLessThanOrEqual(SLEEPER_LENGTH / 2 + 1e-9);
      expect(Math.abs(b.max.z - centre.z)).toBeLessThanOrEqual(SLEEPER_LENGTH / 2 + 1e-9);
      expect(b.min.x).toBeCloseTo(centre.x - ROAD_WIDTH / 2, 9);
      expect(b.max.x).toBeCloseTo(centre.x + ROAD_WIDTH / 2, 9);
    }
  });

  it('lies the arms flat across the whole road when down', () => {
    const { group, centre } = crossing();
    placeCrossing(group, { barrier: 0, warning: 2 });
    group.updateMatrixWorld(true);
    for (const name of ['barrier-near', 'barrier-far']) {
      const b = box(find(find(group, name), 'arm'));
      expect(b.max.y - b.min.y).toBeLessThanOrEqual(0.03);
      expect(b.min.x).toBeLessThanOrEqual(centre.x - ROAD_WIDTH / 2 + 1e-9);
      expect(b.max.x).toBeGreaterThanOrEqual(centre.x + ROAD_WIDTH / 2 - 1e-9);
    }
  });

  it('stands the arms upright when up', () => {
    const { group } = crossing();
    placeCrossing(group, { barrier: 1, warning: null });
    group.updateMatrixWorld(true);
    for (const name of ['barrier-near', 'barrier-far']) {
      const b = box(find(find(group, name), 'arm'));
      expect(b.max.x - b.min.x).toBeLessThan(0.1);
      expect(b.max.y).toBeGreaterThan(POST_HEIGHT + 0.4);
    }
  });

  it('keeps the raised arm clear of the lamp board and lamps', () => {
    const { group } = crossing();
    placeCrossing(group, { barrier: 1, warning: null });
    group.updateMatrixWorld(true);
    for (const name of ['barrier-near', 'barrier-far']) {
      const barrier = find(group, name);
      const arm = box(find(barrier, 'arm'));
      for (const part of ['backboard', 'lamp-0', 'lamp-1']) {
        expect(arm.intersectsBox(box(find(barrier, part))), `${name} ${part}`).toBe(false);
      }
    }
  });

  it('stands the posts off the road and off the track', () => {
    const { group, centre } = crossing();
    for (const name of ['barrier-near', 'barrier-far']) {
      const post = box(find(find(group, name), 'post'));
      const at = post.getCenter(new Vector3());
      expect(Math.abs(at.x - centre.x)).toBeGreaterThanOrEqual(ROAD_WIDTH / 2 + 0.03);
      expect(Math.abs(at.z - centre.z)).toBeGreaterThanOrEqual(0.21 + 0.1);
    }
    const near = box(find(group, 'post')).getCenter(new Vector3());
    const far = box(find(find(group, 'barrier-far'), 'post')).getCenter(new Vector3());
    expect(Math.sign(near.x - centre.x)).not.toBe(Math.sign(far.x - centre.x));
  });

  it('flashes the lamps alternately and darkens them when dormant', () => {
    const { group } = crossing();
    const material = (barrier: string, lamp: number) => (find(find(group, barrier), `lamp-${lamp}`) as Mesh).material;
    placeCrossing(group, { barrier: 1, warning: 0.1 });
    expect(material('barrier-near', 0)).not.toBe(material('barrier-near', 1));
    const lit = material('barrier-near', 0);
    expect(material('barrier-far', 0)).toBe(lit);
    placeCrossing(group, { barrier: 1, warning: 0.6 });
    expect(material('barrier-near', 1)).toBe(lit);
    placeCrossing(group, { barrier: 1, warning: null });
    expect(material('barrier-near', 0)).toBe(material('barrier-near', 1));
    expect(material('barrier-near', 0)).not.toBe(lit);
  });

  it('casts and receives shadows on every mesh', () => {
    for (const mesh of meshes(buildCrossings(sampleLayout))) {
      expect(mesh.castShadow, mesh.name).toBe(true);
      expect(mesh.receiveShadow, mesh.name).toBe(true);
    }
  });

  it('is built identically every time', () => {
    const snapshot = (): number[][] => {
      const group = buildCrossings(sampleLayout);
      group.updateMatrixWorld(true);
      return meshes(group).map((m) => m.matrixWorld.toArray());
    };
    expect(snapshot()).toEqual(snapshot());
  });

  it('has no crossing without a road', () => {
    expect(buildCrossings({ ...sampleLayout, road: [] }).children).toHaveLength(0);
  });
});

describe('findCrossings', () => {
  it('returns the sample world\'s four crossings', () => {
    expect(findCrossings(buildWorld(sampleLayout))).toHaveLength(4);
  });
});
