import { Box3, DirectionalLight, InstancedMesh, Mesh, type Object3D, OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { boardSize, cellCenter, sleeperPlacements } from '../track/geometry';
import type { Layout } from '../track/types';
import { createLights } from './lights';
import { buildRoad } from './road';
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
  it('holds the board, the road, the track and the scenery', () => {
    const world = built();
    expect(world.name).toBe('world');
    expect(world.children.map((c) => c.name)).toEqual(['board', 'road', 'track', 'scenery']);
  });

  it('draws the road as two strips below the track surface', () => {
    const road = find(built(), 'road');
    expect(road.children.map((c) => c.name)).toEqual(['asphalt', 'road-line']);
    for (const strip of road.children) {
      const mesh = strip as Mesh;
      expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(0);
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(true);
    }
    const box = new Box3().setFromObject(find(road, 'asphalt'));
    expect(box.min.y).toBeGreaterThanOrEqual(0);
    expect(box.max.y).toBeLessThanOrEqual(0.02);
    expect(box.min.x).toBeGreaterThanOrEqual(-size.width / 2);
    expect(box.max.x).toBeLessThanOrEqual(size.width / 2);
    expect(box.min.z).toBeGreaterThanOrEqual(-size.depth / 2);
    expect(box.max.z).toBeLessThanOrEqual(size.depth / 2 + 1e-9);
    const line = new Box3().setFromObject(find(road, 'road-line'));
    expect(line.max.y).toBeLessThanOrEqual(0.02);
  });

  it('draws an empty road group for a layout without a road', () => {
    const withoutRoad = { ...sampleLayout };
    delete withoutRoad.road;
    const world = buildWorld(withoutRoad);
    const road = find(world, 'road');
    expect(road.children).toHaveLength(0);
  });

  it('draws an empty road group, without throwing, for a road that is not a list', () => {
    for (const junk of ['nope', 42, { r: 1 }, null]) {
      const layout = { ...sampleLayout, road: junk } as unknown as Layout;
      expect(() => buildRoad(layout)).not.toThrow();
      const road = buildRoad(layout);
      expect(road.name).toBe('road');
      expect(road.children).toHaveLength(0);
    }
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

  it('puts buildings on their cell centre and trees inside their cell', () => {
    const scenery = find(built(), 'scenery');
    expect(scenery.children.map((c) => c.name)).toEqual(sampleLayout.scenery.map((s) => s.id));
    for (const item of sampleLayout.scenery) {
      const position = find(scenery, item.id).getWorldPosition(new Vector3());
      const centre = cellCenter(item.col, item.row);
      const dx = position.x - (centre.x - size.width / 2);
      const dz = position.z - (centre.z - size.depth / 2);
      expect(position.y).toBeCloseTo(0, 9);
      if (item.kind === 'building') {
        expect(dx).toBeCloseTo(0, 9);
        expect(dz).toBeCloseTo(0, 9);
      } else {
        expect(Math.abs(dx), item.id).toBeLessThanOrEqual(0.3);
        expect(Math.abs(dz), item.id).toBeLessThanOrEqual(0.3);
      }
    }
  });

  it('grows trees in all three shapes', () => {
    const scenery = find(built(), 'scenery');
    const counts = new Map<string, number>();
    for (const item of sampleLayout.scenery.filter((s) => s.kind === 'tree')) {
      for (const part of find(scenery, item.id).children) {
        if (part.name.startsWith('crown-') && part.name !== 'crown-pine-top') {
          counts.set(part.name, (counts.get(part.name) ?? 0) + 1);
        }
      }
    }
    expect(new Set(counts.keys())).toEqual(new Set(['crown-conifer', 'crown-broadleaf', 'crown-pine']));
    // A visible mix, not one odd tree: each shape on at least 8 of the 35.
    for (const name of ['crown-conifer', 'crown-broadleaf', 'crown-pine']) {
      expect(counts.get(name) ?? 0, name).toBeGreaterThanOrEqual(8);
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
