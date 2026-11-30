import { Box3, Mesh, type MeshStandardMaterial, type Object3D, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { STOP_MARK_INSET, stopMark } from '../drive/stopScore';
import { LAYOUT_OFFSET as O, sampleLayout } from '../layouts/sample';
import { PLATFORM_EDGE_OFFSET, TRACK_GAUGE } from '../track/constants';
import { boardSize, cellCenter } from '../track/geometry';
import { besidePath, buildLoopPath } from '../track/path';
import { stationSpan, stationsOf } from '../track/stations';
import { makeLayout, oval } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { applyDaylight } from './daylight';
import { buildStations, PLATFORM_TOP, STOP_BOARD } from './station';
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
    expect(stations.children.map((c) => c.name)).toEqual(['station-1', 'station-2', 'station-3', 'station-4']);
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
      'stop-board-forward',
      'stop-board-reverse',
    ]);
    for (const name of ['stop-board-forward', 'stop-board-reverse']) {
      expect(find(stations, name).children.map((c) => c.name)).toEqual(['post', 'board']);
    }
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

describe('stop boards', () => {
  const first = stationsOf(sampleLayout)[0];
  const span = first ? stationSpan(sampleLayout, first) : undefined;
  const path = buildLoopPath(sampleLayout);
  if (!first || !span || !path) throw new Error('expected a sample station on a loop');
  const directions = ['forward', 'reverse'] as const;

  it('stands each stop board level with its mark', () => {
    const root = station();
    const world: Vector3[] = [];
    for (const direction of directions) {
      const at = besidePath(path, stopMark(span, direction), first.side, PLATFORM_EDGE_OFFSET + STOP_BOARD.across);
      const position = find(root, `stop-board-${direction}`).getWorldPosition(new Vector3());
      expect(position.x).toBeCloseTo(at.x - width / 2, 6);
      expect(position.z).toBeCloseTo(at.z - depth / 2, 6);
      world.push(position);
    }
    expect(Math.abs((world[0]?.x ?? 0) - (world[1]?.x ?? 0))).toBeCloseTo(span.length - 2 * STOP_MARK_INSET, 6);
  });

  it('stands on the platform and stays low', () => {
    const root = station();
    for (const direction of directions) {
      const board = find(root, `stop-board-${direction}`);
      expect(new Box3().setFromObject(find(board, 'post')).min.y).toBeCloseTo(PLATFORM_TOP, 6);
      expect(new Box3().setFromObject(board).max.y).toBeLessThan(PLATFORM_TOP + 0.3);
    }
  });

  it('stands clear of the train, beside the track', () => {
    const root = station();
    const centreline = cellCenter(8 + O.col, 1 + O.row).z - depth / 2;
    for (const direction of directions) {
      const box = new Box3().setFromObject(find(root, `stop-board-${direction}`));
      expect(box.min.z - centreline).toBeGreaterThanOrEqual(PLATFORM_EDGE_OFFSET);
      expect(box.min.z - centreline).toBeLessThanOrEqual(0.5);
    }
  });

  it('faces along the track', () => {
    const root = station();
    for (const direction of directions) {
      const tangent = path.poseAt(stopMark(span, direction)).tangent;
      const mesh = find(find(root, `stop-board-${direction}`), 'board');
      const axis = new Vector3(1, 0, 0).transformDirection(mesh.matrixWorld);
      expect(Math.abs(axis.x * tangent.x + axis.z * tangent.z)).toBeCloseTo(1, 6);
    }
  });

  it('gives every station on the loop two boards', () => {
    const north = { id: 'north', kind: 'station' as const, name: 'N', pieceIds: ['o-top-1', 'o-top-2', 'o-top-3'], side: 'N' as const };
    const south = { id: 'south', kind: 'station' as const, name: 'S', pieceIds: ['o-bottom-1', 'o-bottom-2', 'o-bottom-3'], side: 'S' as const };
    const fixture = makeLayout(oval(0, 1, 3), 6, 6, [], [north, south]);
    expect(validateLayout(fixture)).toEqual([]);
    const boards: string[] = [];
    buildStations(fixture).traverse((node) => {
      if (node.name.startsWith('stop-board-')) boards.push(node.name);
    });
    expect(boards).toHaveLength(4);
  });

  it('gives a station on no loop no boards and does not throw', () => {
    const pieces = [0, 1, 2].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 1, rotation: 0 as const }));
    const station = { id: 'lone', kind: 'station' as const, name: 'L', pieceIds: ['s-0', 's-1', 's-2'], side: 'S' as const };
    const fixture = makeLayout(pieces, 4, 4, [], [station]);
    let built: ReturnType<typeof buildStations> | undefined;
    expect(() => {
      built = buildStations(fixture);
    }).not.toThrow();
    expect(built?.children).toHaveLength(1);
    expect(built?.getObjectByName('stop-board-forward')).toBeUndefined();
  });
});
