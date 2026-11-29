import { Box3, Mesh, type MeshStandardMaterial, type Object3D, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAYOUT_OFFSET as O, sampleLayout } from '../layouts/sample';
import { PLATFORM_EDGE_OFFSET, TRACK_GAUGE } from '../track/constants';
import { boardSize, cellCenter } from '../track/geometry';
import type { Layout } from '../track/types';
import { applyDaylight } from './daylight';
import { buildStations } from './station';
import { buildWorld } from './world';

const { width, depth } = boardSize(sampleLayout);
/** The rail head's height above the grass (`src/render/track.ts`). */
const RAIL_HEAD = 0.075;

function find(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

/** The sample world's `'station-1'`, with its world matrices up to date. */
function station(): Object3D {
  const world = buildWorld(sampleLayout);
  world.updateMatrixWorld(true);
  return find(find(world, 'stations'), 'station-1');
}

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node);
  });
  return found;
}

describe('buildStations', () => {
  it('builds every part of the sample station by name', () => {
    const stations = buildStations(sampleLayout);
    expect(stations.name).toBe('stations');
    expect(stations.children.map((c) => c.name)).toEqual(['station-1', 'station-2', 'station-3']);
    const parts = (stations.children[0]?.children ?? []).map((c) => c.name);
    expect(parts).toEqual([
      'platform',
      'platform-edge',
      'building',
      'canopy',
      'sign',
      'bench-1',
      'bench-2',
      'bench-3',
      'lamp-1',
      'lamp-2',
    ]);
    expect(find(stations, 'building').children.map((c) => c.name)).toEqual(['walls', 'roof', 'door', 'window-1', 'window-2']);
    expect(find(stations, 'canopy').children.map((c) => c.name)).toEqual(['canopy-roof', 'post-1', 'post-2', 'post-3', 'post-4']);
    expect(find(stations, 'sign').children.map((c) => c.name)).toEqual(['board', 'leg-1', 'leg-2']);
  });

  it('marks both lamp heads to glow at dusk and leaves the posts dark (glow)', () => {
    const scene = new Scene();
    const stations = buildStations(sampleLayout);
    scene.add(stations);
    applyDaylight(scene, stations, 1);
    for (const lamp of ['lamp-1', 'lamp-2']) {
      const head = find(stations, lamp).getObjectByName('head') as Mesh;
      expect(head.userData.glow).toEqual({ day: 0, dusk: 1 });
      expect((head.material as MeshStandardMaterial).emissiveIntensity).toBe(1);
      const post = find(stations, lamp).getObjectByName('post') as Mesh;
      expect(post.userData.glow).toBeUndefined();
      expect((post.material as MeshStandardMaterial).emissive.getHex()).toBe(0);
    }
    applyDaylight(scene, stations, 0);
    expect(((find(stations, 'head') as Mesh).material as MeshStandardMaterial).emissiveIntensity).toBe(0);
  });

  it('puts both building windows beyond the walls on the street face', () => {
    const building = find(station(), 'building');
    const walls = new Box3().setFromObject(find(building, 'walls'));
    for (const name of ['window-1', 'window-2']) {
      const window = find(building, name) as Mesh;
      expect(window.userData.glow).toEqual({ day: 0, dusk: 1 });
      const box = new Box3().setFromObject(window);
      expect(box.min.z).toBeGreaterThanOrEqual(walls.max.z - 1e-9);
      expect(box.max.z).toBeGreaterThan(walls.max.z);
    }
  });

  it('keeps the platform a safe gap outside the near rail and just above rail height', () => {
    const box = new Box3().setFromObject(find(station(), 'platform'));
    const centreline = cellCenter(8 + O.col, 1 + O.row).z - depth / 2;
    expect(box.min.z - centreline).toBeCloseTo(PLATFORM_EDGE_OFFSET, 6);
    expect(box.min.z - centreline).toBeGreaterThanOrEqual(TRACK_GAUGE / 2 + 0.1);
    expect(box.min.z - centreline).toBeLessThanOrEqual(0.35);
    expect(box.max.y).toBeGreaterThan(RAIL_HEAD);
    expect(box.max.y).toBeLessThan(0.2);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.min.x).toBeCloseTo(8 + O.col - width / 2, 6);
    expect(box.max.x).toBeCloseTo(16 + O.col - width / 2, 6);
  });

  it('stands the benches on the platform rather than floating above it', () => {
    const root = station();
    const top = new Box3().setFromObject(find(root, 'platform')).max.y;
    for (const name of ['bench-1', 'bench-2', 'bench-3']) {
      expect(new Box3().setFromObject(find(root, name)).min.y).toBeCloseTo(top, 6);
    }
  });

  it('puts nothing of the station north of the platform edge or outside its squares', () => {
    const box = new Box3().setFromObject(station());
    expect(box.min.z).toBeGreaterThanOrEqual(1.75 + O.row - depth / 2 - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(3.0 + O.row - depth / 2 + 1e-6);
    expect(box.min.x).toBeGreaterThanOrEqual(8 + O.col - width / 2 - 1e-6);
    expect(box.max.x).toBeLessThanOrEqual(16 + O.col - width / 2 + 1e-6);
  });

  it('faces the door away from the track, with the shelter between building and rails', () => {
    const root = station();
    const door = find(root, 'door');
    const doorZ = door.getWorldPosition(new Vector3()).z;
    for (const mesh of meshes(root)) {
      if (mesh === door) continue;
      expect(doorZ, mesh.name).toBeGreaterThanOrEqual(new Box3().setFromObject(mesh).max.z - 0.03);
    }
    const canopy = new Box3().setFromObject(find(root, 'canopy'));
    const building = new Box3().setFromObject(find(root, 'building'));
    expect(canopy.max.z).toBeLessThan(building.min.z);
  });

  it('casts and receives shadows on every mesh', () => {
    const all = meshes(buildStations(sampleLayout));
    expect(all.length).toBeGreaterThan(10);
    for (const mesh of all) {
      expect(mesh.castShadow, mesh.name).toBe(true);
      expect(mesh.receiveShadow, mesh.name).toBe(true);
    }
  });

  it('builds the same station every time (deterministic)', () => {
    const snapshot = (): number[][] => {
      const root = station();
      const out: number[][] = [];
      root.traverse((node) => out.push(node.matrixWorld.toArray()));
      return out;
    };
    expect(snapshot()).toEqual(snapshot());
  });

  it('skips a station whose run is broken, without throwing', () => {
    const broken: Layout = {
      ...sampleLayout,
      structures: [{ id: 'bad', kind: 'station', name: 'x', pieceIds: ['s-north-8', 's-north-10'], side: 'S' }],
    };
    expect(() => buildStations(broken)).not.toThrow();
    expect(buildStations(broken).children).toHaveLength(0);
  });
});
