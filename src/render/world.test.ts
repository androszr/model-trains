import { Box3, DirectionalLight, InstancedMesh, Mesh, type Object3D, OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize, cellCenter, sleeperPlacements } from '../track/geometry';
import { createLights } from './lights';
import { buildWorld } from './world';

const size = boardSize(sampleLayout);

function find(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

function built() {
  const world = buildWorld(sampleLayout);
  world.updateMatrixWorld(true);
  return world;
}

describe('buildWorld', () => {
  it('holds the board, the track, the scenery and the stations', () => {
    const world = built();
    expect(world.name).toBe('world');
    expect(world.children.map((c) => c.name)).toEqual(['board', 'track', 'scenery', 'stations']);
  });

  it('builds an empty stations group for a layout without structures', () => {
    const world = buildWorld({ ...sampleLayout, structures: undefined });
    expect(find(world, 'stations').children).toHaveLength(0);
  });

  it('centres the board on the world origin', () => {
    const box = new Box3().setFromObject(find(built(), 'grass'));
    expect(box.min.x).toBeCloseTo(-size.width / 2, 9);
    expect(box.max.x).toBeCloseTo(size.width / 2, 9);
    expect(box.min.z).toBeCloseTo(-size.depth / 2, 9);
    expect(box.max.z).toBeCloseTo(size.depth / 2, 9);
    expect(box.max.y).toBeCloseTo(0, 9);
  });

  it('places one sleeper instance per sleeper placement', () => {
    const sleepers = find(built(), 'sleepers');
    expect(sleepers).toBeInstanceOf(InstancedMesh);
    const expected = sampleLayout.pieces.reduce((n, p) => n + sleeperPlacements(p).length, 0);
    expect((sleepers as InstancedMesh).count).toBe(expected);
  });

  it('builds rails with vertices, all inside the board footprint', () => {
    const rails = find(built(), 'rails') as Mesh;
    const position = rails.geometry.getAttribute('position');
    expect(position.count).toBeGreaterThan(0);
    const box = new Box3().setFromObject(rails);
    expect(box.min.x).toBeGreaterThanOrEqual(-size.width / 2);
    expect(box.max.x).toBeLessThanOrEqual(size.width / 2);
    expect(box.min.z).toBeGreaterThanOrEqual(-size.depth / 2);
    expect(box.max.z).toBeLessThanOrEqual(size.depth / 2);
    expect(box.min.y).toBeGreaterThan(0);
  });

  it('gives every scenery item one child, named by id, on its cell centre', () => {
    const scenery = find(built(), 'scenery');
    expect(scenery.children.map((c) => c.name)).toEqual(sampleLayout.scenery.map((s) => s.id));
    for (const item of sampleLayout.scenery) {
      const position = find(scenery, item.id).getWorldPosition(new Vector3());
      const centre = cellCenter(item.col, item.row);
      expect(position.x).toBeCloseTo(centre.x - size.width / 2, 9);
      expect(position.z).toBeCloseTo(centre.z - size.depth / 2, 9);
      expect(position.y).toBeCloseTo(0, 9);
    }
  });

  it('casts shadows from the track and scenery onto a grass surface that receives them', () => {
    const world = built();
    expect((find(world, 'grass') as Mesh).receiveShadow).toBe(true);
    expect(find(world, 'rails').castShadow).toBe(true);
    expect(find(world, 'sleepers').castShadow).toBe(true);
    for (const item of find(world, 'scenery').children) {
      const meshes = item.children.filter((c): c is Mesh => c instanceof Mesh);
      expect(meshes.length).toBeGreaterThan(0);
      for (const mesh of meshes) expect(mesh.castShadow).toBe(true);
    }
  });

  it('builds identical scenery every time (deterministic)', () => {
    const snapshot = () =>
      find(built(), 'scenery').children.map((c) => [c.name, c.matrixWorld.toArray(), c.children.map((m) => m.matrix.toArray())]);
    expect(snapshot()).toEqual(snapshot());
  });

  it('varies the scenery a little from item to item', () => {
    const rotations = find(built(), 'scenery').children.map((c) => c.rotation.y);
    expect(new Set(rotations).size).toBeGreaterThan(1);
  });
});

describe('createLights', () => {
  it('has a shadow-casting sun whose shadow camera spans the board', () => {
    const lights = createLights(size);
    const sun = lights.find((l): l is DirectionalLight => l instanceof DirectionalLight);
    expect(sun).toBeDefined();
    expect(sun?.castShadow).toBe(true);
    expect(sun?.shadow.mapSize.x).toBe(2048);
    expect(sun?.shadow.mapSize.y).toBe(2048);
    const camera = sun?.shadow.camera as OrthographicCamera;
    const halfDiagonal = Math.hypot(size.width, size.depth) / 2;
    expect(camera.right - camera.left).toBeGreaterThanOrEqual(2 * halfDiagonal);
    expect(camera.top - camera.bottom).toBeGreaterThanOrEqual(2 * halfDiagonal);
    expect(camera.far).toBeGreaterThan(sun?.position.length() ?? Infinity);
  });
});
