import { Box3, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, type Object3D, PointLight, Quaternion, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { STOP_MARK_INSET, stopMark } from '../drive/stopScore';
import { LAYOUT_OFFSET as O, sampleLayout } from '../layouts/sample';
import { PLATFORM_EDGE_OFFSET, TRACK_GAUGE } from '../track/constants';
import { boardSize, cellCenter } from '../track/geometry';
import { stationAlong } from '../track/mainRoute';
import { besidePath, buildLoopPath } from '../track/path';
import { stationsOf } from '../track/stations';
import { makeLayout, must, openLine, oval } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { applyDaylight } from './daylight';
import { layoutText } from './glyphs';
import { createLights } from './lights';
import { PALETTE } from './palette';
import { buildStations, CRANE, LAMP_LIGHT, LETTER, PLATFORM_TOP, SIGN, STOP_BOARD } from './station';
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
    expect(find(stations, 'sign').children.map((c) => c.name)).toEqual([
      'board',
      'leg-1',
      'leg-2',
      'letters-track',
      'letters-street',
    ]);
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

  it('gives every lamp one pool light, two per station (pool: count)', () => {
    const stations = buildStations(sampleLayout);
    const lights: PointLight[] = [];
    stations.traverse((node) => {
      if (node instanceof PointLight) lights.push(node);
    });
    expect(lights).toHaveLength(2 * stationsOf(sampleLayout).length);
    for (const station of stations.children) {
      for (const lamp of ['lamp-1', 'lamp-2']) {
        expect(find(station, lamp).children.map((c) => c.name)).toEqual(['post', 'head', 'light']);
      }
    }
  });

  it('puts each pool light under its lamp head (pool: placement)', () => {
    const root = station();
    for (const lamp of ['lamp-1', 'lamp-2']) {
      const head = find(find(root, lamp), 'head');
      const light = find(find(root, lamp), 'light');
      const headBox = new Box3().setFromObject(head);
      const at = light.getWorldPosition(new Vector3());
      const headAt = head.getWorldPosition(new Vector3());
      expect(at.x).toBeCloseTo(headAt.x, 9);
      expect(at.z).toBeCloseTo(headAt.z, 9);
      expect(at.y).toBeCloseTo(headBox.min.y, 9);
    }
  });

  it('is off by day, full at dusk and never adds or removes a light (pool: intensity)', () => {
    const scene = new Scene();
    const stations = buildStations(sampleLayout);
    scene.add(stations);
    const lights: PointLight[] = [];
    stations.traverse((node) => {
      if (node instanceof PointLight) lights.push(node);
    });
    const count = (): number => {
      let n = 0;
      scene.traverse((node) => {
        if (node instanceof PointLight) n += 1;
      });
      return n;
    };
    const all = (value: number, digits = 12): void => {
      for (const light of lights) expect(light.intensity).toBeCloseTo(value, digits);
    };
    expect(lights.length).toBeGreaterThan(0);
    all(0);
    applyDaylight(scene, stations, 1);
    all(LAMP_LIGHT.intensity);
    applyDaylight(scene, stations, 0);
    all(0);
    applyDaylight(scene, stations, 1);
    applyDaylight(scene, stations, 0);
    all(0);
    expect(count()).toBe(lights.length);
    applyDaylight(scene, stations, 0.5);
    all(LAMP_LIGHT.intensity / 2);
  });

  it('casts no shadow from the pool lights and leaves the sun casting (pool: no shadow)', () => {
    station().traverse((child) => {
      if (!(child instanceof PointLight)) return;
      expect(child.castShadow).toBe(false);
      expect(child.shadow.map).toBeNull();
    });
    const sun = createLights(boardSize(sampleLayout)).find((light) => light.castShadow);
    expect(sun?.castShadow).toBe(true);
  });

  it('keeps each pool light short and warm (pool: range)', () => {
    const root = station();
    for (const lamp of ['lamp-1', 'lamp-2']) {
      const light = find(find(root, lamp), 'light') as PointLight;
      expect(light.distance).toBe(LAMP_LIGHT.distance);
      expect(light.distance).toBeGreaterThan(0);
      expect(light.distance).toBeLessThanOrEqual(2);
      expect(light.decay).toBe(LAMP_LIGHT.decay);
      expect(light.color.getHex()).toBe(PALETTE.lampGlow);
    }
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
  const span = first ? stationAlong(sampleLayout, first) : undefined;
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

  it('stands a one-piece station\'s boards at the ends the main route reaches them by', () => {
    // The oval's top row is run east to west, against the straight's own port order.
    const pieces = oval(0, 0, 1);
    const one = { id: 'st-one', kind: 'station' as const, name: 'One', pieceIds: ['o-top-1'], side: 'N' as const };
    const fixture = makeLayout(pieces, 3, 3, [], [one]);
    const loop = must(buildLoopPath(fixture));
    const along = must(stationAlong(fixture, one));
    const root = buildStations(fixture);
    root.updateMatrixWorld(true);
    for (const direction of ['forward', 'reverse'] as const) {
      const at = besidePath(loop, stopMark(along, direction), one.side, PLATFORM_EDGE_OFFSET + STOP_BOARD.across);
      const board = find(root, `stop-board-${direction}`);
      const position = board.getWorldPosition(new Vector3());
      expect(position.x).toBeCloseTo(at.x, 6);
      expect(position.z).toBeCloseTo(at.z, 6);
      // It faces along the route, the way the train runs past it.
      const facing = new Vector3(1, 0, 0).applyQuaternion(board.getWorldQuaternion(new Quaternion()));
      expect(facing.x).toBeCloseTo(Math.cos(at.heading), 6);
      expect(facing.z).toBeCloseTo(-Math.sin(at.heading), 6);
    }
  });

  it('gives a station on an open line two boards, half a square inside each end, and does not throw', () => {
    const fixture = openLine();
    let built: ReturnType<typeof buildStations> | undefined;
    expect(() => {
      built = buildStations(fixture);
    }).not.toThrow();
    const root = must(built);
    expect(root.children).toHaveLength(1);
    root.updateMatrixWorld(true);
    const forward = find(root, 'stop-board-forward').getWorldPosition(new Vector3());
    const reverse = find(root, 'stop-board-reverse').getWorldPosition(new Vector3());
    // The station stands on l-3..l-6 (columns 3 to 6) with its platform to the south: the marks are 6.5 and 3.5 along the line.
    const first = cellCenter(3, 1);
    const last = cellCenter(6, 1);
    const across = PLATFORM_EDGE_OFFSET + STOP_BOARD.across;
    expect(forward.x).toBeCloseTo(last.x + 0.5 - STOP_MARK_INSET, 6);
    expect(reverse.x).toBeCloseTo(first.x - 0.5 + STOP_MARK_INSET, 6);
    expect(forward.z).toBeCloseTo(last.z + across, 6);
    expect(reverse.z).toBeCloseTo(first.z + across, 6);
  });
});

describe('the lettered sign', () => {
  const BOX = { width: SIGN.width, height: SIGN.height, margin: LETTER.margin };
  const expected = layoutText('Northfield', BOX);

  /** Each instance's local position, read from its matrix, in the sign's own frame. */
  function dots(mesh: InstancedMesh): { x: number; y: number; z: number }[] {
    const matrix = new Matrix4();
    const at = new Vector3();
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix);
      return { x: at.x, y: at.y, z: at.z };
    });
  }
  const order = (a: { x: number; y: number }, b: { x: number; y: number }): number => a.x - b.x || a.y - b.y;
  /** Instance matrices are 32-bit floats, so positions agree to about six places, not exactly. */
  function expectSame(got: { x: number; y: number }[], want: { x: number; y: number }[]): void {
    const a = [...got].sort(order);
    const b = [...want].sort(order);
    expect(a).toHaveLength(b.length);
    a.forEach((p, i) => {
      expect(p.x).toBeCloseTo(b[i]?.x ?? NaN, 5);
      expect(p.y).toBeCloseTo(b[i]?.y ?? NaN, 5);
    });
  }

  function parts(): { board: Mesh; track: InstancedMesh; street: InstancedMesh } {
    const sign = find(buildStations(sampleLayout), 'sign');
    return {
      board: find(sign, 'board') as Mesh,
      track: find(sign, 'letters-track') as InstancedMesh,
      street: find(sign, 'letters-street') as InstancedMesh,
    };
  }

  it('letters Northfield on both faces of the sign, one batch each, the track face mirrored', () => {
    const { board, track, street } = parts();
    expect(track).toBeInstanceOf(InstancedMesh);
    expect(street).toBeInstanceOf(InstancedMesh);
    expect(expected.cells.length).toBeGreaterThan(0);
    expect(street.count).toBe(expected.cells.length);
    expect(track.count).toBe(expected.cells.length);
    expect(find(buildStations(sampleLayout), 'sign').children).toHaveLength(5);

    const by = board.position.y;
    const x0 = board.position.x;
    expectSame(dots(street), expected.cells.map((c) => ({ x: x0 + c.x, y: by + c.y })));
    expectSame(dots(track), expected.cells.map((c) => ({ x: x0 - c.x, y: by + c.y })));
  });

  it('stands every dot just proud of its own face', () => {
    const { board, track, street } = parts();
    for (const d of dots(street)) expect(d.z).toBeGreaterThan(board.position.z + SIGN.thickness / 2);
    for (const d of dots(track)) expect(d.z).toBeLessThan(board.position.z - SIGN.thickness / 2);
  });

  it('keeps every dot inside the board edges by the margin', () => {
    const { board, track, street } = parts();
    const half = expected.cell / 2;
    for (const d of [...dots(street), ...dots(track)]) {
      expect(Math.abs(d.x - board.position.x) + half).toBeLessThanOrEqual(SIGN.width / 2 - LETTER.margin + 1e-9);
      expect(Math.abs(d.y - board.position.y) + half).toBeLessThanOrEqual(SIGN.height / 2 - LETTER.margin + 1e-9);
    }
  });

  it('casts and receives shadows on the letters and uses one dark material for both faces', () => {
    const { track, street } = parts();
    for (const mesh of [track, street]) {
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
    expect(track.material).toBe(street.material);
  });

  it('keeps a bare board and legs for an empty or wholly unknown name', () => {
    for (const name of ['', 'ßß']) {
      const station = { id: 'lone', kind: 'station' as const, name, pieceIds: ['o-top-1', 'o-top-2', 'o-top-3'], side: 'N' as const };
      const fixture = makeLayout(oval(0, 1, 3), 6, 6, [], [station]);
      expect(find(buildStations(fixture), 'sign').children.map((c) => c.name)).toEqual(['board', 'leg-1', 'leg-2']);
    }
  });
});

describe('the goods yard look', () => {
  const yard = (id = 'station-4', yardId = 'station-4') => {
    const w = buildWorld(sampleLayout, { yardIds: [yardId] });
    w.updateMatrixWorld(true);
    return find(find(w, 'stations'), id);
  };
  const box = (root: Object3D, name: string) => new Box3().setFromObject(find(root, name));
  const childNames = (o: Object3D) => o.children.map((c) => c.name);

  it('is a platform with a crane and three stacks, and no canopy or benches', () => {
    const root = yard();
    expect(childNames(root)).toEqual([
      'platform', 'platform-edge', 'building', 'sign', 'crane', 'goods-1', 'goods-2', 'goods-3', 'lamp-1', 'lamp-2', 'stop-board-forward', 'stop-board-reverse',
    ]);
    expect(childNames(find(root, 'crane'))).toEqual(['mast', 'jib', 'cable', 'hook']);
  });

  it('touches only the yard station', () => {
    const w = buildWorld(sampleLayout, { yardIds: ['station-4'] });
    const north = find(find(w, 'stations'), 'station-1');
    expect(north.getObjectByName('canopy')).toBeDefined();
    for (const n of ['bench-1', 'bench-2', 'bench-3']) expect(north.getObjectByName(n)).toBeDefined();
    expect(north.getObjectByName('crane')).toBeUndefined();
  });

  it('draws today\'s stations when no yard is named', () => {
    const w = buildStations(sampleLayout);
    expect(w.getObjectByName('crane')).toBeUndefined();
    const four = find(w, 'station-4');
    expect(four.getObjectByName('canopy')).toBeDefined();
    expect(four.getObjectByName('bench-1')).toBeDefined();
  });

  it('keeps everything on the platform, inside its edges and above its top', () => {
    const root = yard();
    const platform = box(root, 'platform');
    for (const name of ['platform-edge', 'sign', 'crane', 'goods-1', 'goods-2', 'goods-3', 'lamp-1', 'lamp-2']) {
      const b = box(root, name);
      expect(b.min.x, name).toBeGreaterThanOrEqual(platform.min.x - 1e-6);
      expect(b.max.x, name).toBeLessThanOrEqual(platform.max.x + 1e-6);
      expect(b.min.z, name).toBeGreaterThanOrEqual(platform.min.z - 1e-6);
      expect(b.max.z, name).toBeLessThanOrEqual(platform.max.z + 1e-6);
      expect(b.min.y, name).toBeGreaterThanOrEqual(PLATFORM_TOP - 1e-6);
    }
  });

  it('keeps the pieces of yard furniture apart', () => {
    const root = yard();
    const crane = ['mast', 'jib', 'cable', 'hook'];
    const others = ['goods-1', 'goods-2', 'goods-3', 'sign', 'lamp-1', 'lamp-2', 'building'];
    const names = [...crane, ...others];
    for (const [i, a] of names.entries()) {
      for (const b of names.slice(i + 1)) {
        if (crane.includes(a) && crane.includes(b)) continue;
        expect(box(root, a).intersectsBox(box(root, b)), `${a} / ${b}`).toBe(false);
      }
    }
  });

  it('runs the jib along the platform with the hook over the first stack', () => {
    const root = yard();
    const mast = box(root, 'mast');
    const jib = box(root, 'jib');
    const hook = box(root, 'hook');
    const stack = box(root, 'goods-1');
    expect(find(root, 'jib').position.x).toBeGreaterThan(find(root, 'mast').position.x);
    expect(mast.max.y).toBeGreaterThan(jib.max.y - 1e-6);
    expect(jib.max.z - jib.min.z).toBeCloseTo(CRANE.jibThickness, 6);
    expect(hook.min.y).toBeGreaterThan(stack.max.y);
    // Over the stack's edge in x (the hook hangs at the jib's tip, just over the first stack).
    expect(hook.min.x).toBeLessThan(stack.max.x);
    expect(hook.max.x).toBeGreaterThan(stack.min.x);
  });

  it('casts and receives shadows on every mesh', () => {
    const all = meshes(yard());
    expect(all.length).toBeGreaterThan(10);
    for (const mesh of all) {
      expect(mesh.castShadow, mesh.name).toBe(true);
      expect(mesh.receiveShadow, mesh.name).toBe(true);
    }
  });

  it('builds the same twice', () => {
    const a = meshes(yard()).map((m) => m.matrixWorld.elements.join(','));
    const b = meshes(yard()).map((m) => m.matrixWorld.elements.join(','));
    expect(a).toEqual(b);
  });

  it('picks the yard by id, not by name or place', () => {
    const north = yard('station-1', 'station-1');
    expect(north.getObjectByName('crane')).toBeDefined();
    expect(north.getObjectByName('canopy')).toBeUndefined();
  });
});
