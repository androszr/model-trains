import { Box3, BoxGeometry, DataTexture, DirectionalLight, Group, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, OrthographicCamera, Quaternion, Sprite, SpriteMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { traceLoops } from '../track/connectivity';
import { ROAD_LINE_WIDTH } from '../track/constants';
import { boardSize, cellCenter, sleeperPlacements } from '../track/geometry';
import { buildLoopPath } from '../track/path';
import { routeStartPose } from '../track/route';
import { circle, junction, makeLayout, must, oval, roadHumpLayout, twoLoops, yJunctionLayout } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { crowdOf } from './crowd';
import { createLights, fitSun, SUN_NAME } from './lights';
import { findLocomotive, LOCOMOTIVE_NAME } from './locomotive';
import { buildRoad } from './road';
import { buildTrack, RAIL_TOP } from './track';
import { applyTool } from '../edit/edit';
import { setHillHeight, shapeHill } from '../edit/hill';
import { emptyLayout } from '../edit/empty';
import { buildWorld, disposeTree, rebuildAll, rebuildEditable, rebuildStations, rebuildTable } from './world';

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
  it('holds the board, the road, the track, the hill, the scenery, the stations, the crossings and the locomotive', () => {
    const world = built();
    expect(world.name).toBe('world');
    expect(world.children.map((c) => c.name)).toEqual(['board', 'road', 'track', 'turnouts', 'hill', 'scenery', 'furniture', 'stations', 'crossings', 'locomotive']);
  });

  it('shifts the hill with the rest of the board', () => {
    const position = find(built(), 'hill').getWorldPosition(new Vector3());
    expect(position.x).toBeCloseTo(-size.width / 2, 9);
    expect(position.y).toBeCloseTo(0, 9);
    expect(position.z).toBeCloseTo(-size.depth / 2, 9);
  });

  it('draws the road as asphalt, a centre line and sidewalks below the track surface', () => {
    const road = find(built(), 'road');
    expect(road.children.map((c) => c.name)).toEqual(['asphalt', 'road-line', 'sidewalk']);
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
    const sidewalk = new Box3().setFromObject(find(road, 'sidewalk'));
    expect(sidewalk.min.y).toBeGreaterThanOrEqual(0);
    expect(sidewalk.max.y).toBeLessThanOrEqual(0.03);
    expect(sidewalk.min.x).toBeGreaterThanOrEqual(-size.width / 2);
    expect(sidewalk.max.x).toBeLessThanOrEqual(size.width / 2);
    expect(sidewalk.min.z).toBeGreaterThanOrEqual(-size.depth / 2);
    expect(sidewalk.max.z).toBeLessThanOrEqual(size.depth / 2 + 1e-9);
    expect((find(road, 'sidewalk') as Mesh).castShadow).toBe(false);
  });

  it('draws no sidewalk mesh when no road piece has sidewalks', () => {
    const plain = { ...sampleLayout, road: (sampleLayout.road ?? []).map(({ sidewalks, ...rest }) => (void sidewalks, rest)) };
    const road = buildRoad(plain);
    expect(road.children.map((c) => c.name)).toEqual(['asphalt', 'road-line']);
  });

  it('draws a car park as tarmac with bay lines and no kerb', () => {
    const layout = makeLayout([], 4, 4, [], undefined, [{ id: 'p', kind: 'car-park', col: 1, row: 1, rotation: 0, sidewalks: true }]);
    const road = buildRoad(layout);
    expect(road.children.map((c) => c.name)).toEqual(['asphalt', 'road-line']);
    const asphalt = new Box3().setFromObject(find(road, 'asphalt'));
    expect(asphalt.max.x - asphalt.min.x).toBeCloseTo(1, 9);
    expect(asphalt.max.z - asphalt.min.z).toBeCloseTo(1, 9);
    const line = new Box3().setFromObject(find(road, 'road-line'));
    // The lines lie on top of the tarmac; the outer dividers sit on its edge, so allow half a line width.
    const slack = ROAD_LINE_WIDTH / 2 + 1e-6;
    expect(line.min.x).toBeGreaterThanOrEqual(asphalt.min.x - slack);
    expect(line.max.x).toBeLessThanOrEqual(asphalt.max.x + slack);
    expect(line.min.z).toBeGreaterThanOrEqual(asphalt.min.z - slack);
    expect(line.max.z).toBeLessThanOrEqual(asphalt.max.z + slack);
  });

  it('draws a car park with an annex as two squares of tarmac, doubled bay lines and no kerb', () => {
    const single = buildRoad(makeLayout([], 4, 4, [], undefined, [{ id: 'p', kind: 'car-park', col: 1, row: 1, rotation: 0 }]));
    const layout = makeLayout([], 4, 4, [], undefined, [
      { id: 'p', kind: 'car-park', col: 1, row: 1, rotation: 0, sidewalks: true },
      { id: 'x', kind: 'car-park-annex', col: 1, row: 2, rotation: 0, sidewalks: true },
    ]);
    const road = buildRoad(layout);
    expect(road.children.map((c) => c.name)).toEqual(['asphalt', 'road-line']);
    const asphalt = new Box3().setFromObject(find(road, 'asphalt'));
    expect(asphalt.max.x - asphalt.min.x).toBeCloseTo(1, 9);
    expect(asphalt.max.z - asphalt.min.z).toBeCloseTo(2, 9);
    const count = (group: Group, name: string): number => ((find(group, name) as Mesh).geometry.getAttribute('position') as { count: number }).count;
    expect(count(road, 'road-line')).toBe(2 * count(single, 'road-line'));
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

  it('stands the locomotive at the start of the path, on the rails', () => {
    const path = buildLoopPath(sampleLayout);
    if (!path) throw new Error('the sample layout has a loop');
    const start = path.poseAt(0);
    const loco = findLocomotive(built());
    if (!loco) throw new Error('no locomotive');
    const position = loco.getWorldPosition(new Vector3());
    expect(position.x).toBeCloseTo(start.point.x - size.width / 2, 9);
    expect(position.z).toBeCloseTo(start.point.z - size.depth / 2, 9);
    expect(position.y).toBeCloseTo(RAIL_TOP, 9);
    const nose = new Vector3(1, 0, 0).applyQuaternion(loco.getWorldQuaternion(new Quaternion()));
    expect(nose.x).toBeCloseTo(start.tangent.x, 9);
    expect(nose.y).toBeCloseTo(0, 9);
    expect(nose.z).toBeCloseTo(start.tangent.z, 9);
  });

  it('pins routeStartPose to where the loop path starts', () => {
    const pose = must(routeStartPose(sampleLayout));
    const old = must(buildLoopPath(sampleLayout)).poseAt(0);
    expect(pose.point.x).toBeCloseTo(old.point.x, 9);
    expect(pose.point.z).toBeCloseTo(old.point.z, 9);
    expect(pose.heading).toBeCloseTo(old.heading, 9);
    expect(routeStartPose(makeLayout([], 3, 3))).toBeNull();
  });

  it('finds the engine, not a scenery item that happens to be named locomotive', () => {
    const layout = makeLayout(circle(0, 0), 4, 4, [{ id: LOCOMOTIVE_NAME, kind: 'tree', col: 3, row: 3 }]);
    expect(validateLayout(layout)).toEqual([]);
    const world = buildWorld(layout);
    const loco = findLocomotive(world);
    expect(loco).not.toBeNull();
    expect(loco?.parent).toBe(world);
    expect(loco?.children.map((c) => c.name)).toContain('boiler');
  });

  it('holds one turnout group per turnout and none on a plain oval', () => {
    const turnouts = (layout: Layout) => must(buildWorld(layout).getObjectByName('turnouts')).children.map((c) => c.name);
    expect(turnouts(makeLayout(junction(), 5, 4))).toEqual(['turnout:j-t']);
    expect(turnouts(makeLayout(oval(0, 0, 3), 5, 2))).toEqual([]);
  });

  it('stands the engine at the same start with turnouts on the layout', () => {
    const layout = makeLayout(junction(), 5, 4);
    const start = must(buildLoopPath(layout)).poseAt(0);
    const loco = must(findLocomotive(buildWorld(layout)));
    expect(loco.position.x).toBeCloseTo(start.point.x, 9);
    expect(loco.position.z).toBeCloseTo(start.point.z, 9);
  });

  it('builds a locomotive on an open line, a Y and two loops joined by points, and none on an empty table', () => {
    const open = makeLayout(
      [0, 1, 2].map((col) => ({ id: `s-${col}`, kind: 'straight' as const, col, row: 0, rotation: 0 as const })),
    );
    for (const layout of [open, yJunctionLayout(), makeLayout(twoLoops(), 10, 5)]) {
      expect(findLocomotive(buildWorld(layout))).not.toBeNull();
    }
    const world = buildWorld(makeLayout([], 3, 3));
    expect(find(world, 'hill').children).toHaveLength(0);
    expect(findLocomotive(world)).toBeNull();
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

  /** Every item of a world's scenery, each as a group standing on its own where the crowd draws it. */
  const items = (world: Group): Object3D[] => {
    const crowd = must(crowdOf(find(world, 'scenery')));
    return crowd.ids().map((id) => must(crowd.objectOf(id)));
  };

  it('puts buildings on their cell centre and trees inside their cell', () => {
    const world = built();
    const standing = items(world);
    expect(standing.map((c) => c.name)).toEqual(sampleLayout.scenery.map((s) => s.id));
    for (const [n, item] of sampleLayout.scenery.entries()) {
      const position = must(standing[n]).position.clone().add(world.position);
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
    const crowd = must(crowdOf(find(built(), 'scenery')));
    const counts = new Map<string, number>();
    for (const item of sampleLayout.scenery.filter((s) => s.kind === 'tree')) {
      for (const part of must(crowd.objectOf(item.id)).children) {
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
    const blocks = find(world, 'scenery').children as Mesh[];
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) expect([block.name, block.castShadow, block.receiveShadow]).toEqual([block.name, true, true]);
  });

  it('builds identical scenery every time (deterministic)', () => {
    const snapshot = () =>
      (find(built(), 'scenery').children as InstancedMesh[]).map((c) => [c.name, c.count, [...c.instanceMatrix.array], [...(c.instanceColor?.array ?? [])]]);
    expect(snapshot()).toEqual(snapshot());
  });

  it('varies the scenery a little from item to item', () => {
    const rotations = items(built()).map((c) => c.rotation.y);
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

  it('gives the shipped map one continuous path round its whole loop', () => {
    const path = buildLoopPath(sampleLayout);
    expect(path).not.toBeNull();
    if (!path) return;
    expect(path.pieceIds.length).toBe(traceLoops(sampleLayout)[0]?.length);
    expect(path.pieceIds.length).toBe(114);
    const step = 0.01;
    let prev = path.poseAt(0);
    for (let d = step; d <= path.length; d += step) {
      const pose = path.poseAt(d);
      const gap = Math.hypot(pose.point.x - prev.point.x, pose.point.z - prev.point.z);
      expect(gap).toBeLessThanOrEqual(step + 1e-9);
      expect(gap).toBeGreaterThan(0.98 * step);
      expect(pose.tangent.x * prev.tangent.x + pose.tangent.z * prev.tangent.z).toBeGreaterThan(0.99);
      prev = pose;
    }
  });
});

describe('buildWorld and the room', () => {
  it('has no room inside it: the room is a sibling in the scene', () => {
    const names = built().children.map((c) => c.name);
    expect(names).toEqual(['board', 'road', 'track', 'turnouts', 'hill', 'scenery', 'furniture', 'stations', 'crossings', 'locomotive']);
    expect(names).not.toContain('room');
  });
});

describe('rebuildEditable', () => {
  const edited = (): Layout => applyTool(applyTool(sampleLayout, 'tree', { col: 0, row: 0 }).layout, 'straight', { col: 1, row: 0 }).layout;

  it('redraws the road, track, scenery and hill and keeps every other part', () => {
    const world = buildWorld(sampleLayout);
    const before = new Map(world.children.map((c) => [c.name, c]));
    const next = edited();
    rebuildEditable(world, next);
    for (const name of ['board', 'turnouts', 'stations', 'crossings', 'locomotive']) expect(world.getObjectByName(name)).toBe(before.get(name));
    expect(world.getObjectByName('road')).not.toBe(before.get('road'));
    expect(world.getObjectByName('track')).not.toBe(before.get('track'));
    // Scenery and furniture are changed where they differ, never rebuilt whole.
    expect(world.getObjectByName('scenery')).toBe(before.get('scenery'));
    expect(crowdOf(world.getObjectByName('scenery'))?.ids().sort()).toEqual(next.scenery.map((s) => s.id).sort());
    expect(world.getObjectByName('hill')).not.toBe(before.get('hill'));
    expect(world.children.filter((c) => c.name === 'track')).toHaveLength(1);
    expect(world.children.filter((c) => c.name === 'scenery')).toHaveLength(1);
  });

  it('redraws the furniture when a house is taken away with its fence', () => {
    const world = buildWorld(sampleLayout);
    const before = world.getObjectByName('furniture');
    const house = must(sampleLayout.scenery.find((item) => item.id === 'building-10'));
    const next = applyTool(sampleLayout, 'remove', { col: house.col, row: house.row }).layout;
    rebuildEditable(world, next);
    const after = world.getObjectByName('furniture');
    expect(after).toBe(before);
    expect(crowdOf(after)?.has('fence-10-e')).toBe(false);
    expect(crowdOf(after)?.ids()).toHaveLength(9);
  });

  it('draws the new piece: one more piece of sleepers, and the scenery named by the new ids', () => {
    const world = buildWorld(sampleLayout);
    const sleepers = (): number => (world.getObjectByName('track')?.getObjectByName('sleepers') as InstancedMesh).count;
    const was = sleepers();
    const next = edited();
    const added = next.pieces.find((p) => !sampleLayout.pieces.includes(p));
    if (!added) throw new Error('a piece was added');
    rebuildEditable(world, next);
    expect(sleepers()).toBe(was + sleeperPlacements(added).length);
    expect(crowdOf(world.getObjectByName('scenery'))?.ids().sort()).toEqual(next.scenery.map((s) => s.id).sort());
  });

  it('redraws the road in its own place among the children, freeing the old one', () => {
    const world = buildWorld(sampleLayout);
    const names = world.children.map((c) => c.name);
    const old = find(world, 'road');
    const dropped = new Set<Mesh>();
    old.traverse((n) => (n as Mesh).isMesh && dropped.add(n as Mesh));
    let disposed = 0;
    for (const mesh of dropped) mesh.geometry.addEventListener('dispose', () => (disposed += 1));
    const next = applyTool(sampleLayout, 'straight', { col: 0, row: 0 }, undefined, 'road').layout;
    rebuildEditable(world, next);
    expect(find(world, 'road')).not.toBe(old);
    expect(world.children.map((c) => c.name)).toEqual(names);
    expect(disposed).toBe(new Set([...dropped].map((m) => m.geometry)).size);
    const box = (group: Object3D): Box3 => new Box3().setFromObject(group);
    expect(box(find(world, 'road')).min.x).toBeLessThan(box(old).min.x + 1e-9);
  });

  it('draws an emptied road as a road group with no children', () => {
    const world = buildWorld(sampleLayout);
    rebuildEditable(world, { ...sampleLayout, road: [] });
    expect(find(world, 'road').children).toHaveLength(0);
  });

  it('disposes every geometry it drops', () => {
    const world = buildWorld(sampleLayout);
    const dropped = new Set<Mesh>();
    for (const name of ['track', 'hill']) world.getObjectByName(name)?.traverse((n) => (n as Mesh).isMesh && dropped.add(n as Mesh));
    let disposed = 0;
    for (const mesh of dropped) mesh.geometry.addEventListener('dispose', () => (disposed += 1));
    const geometries = new Set([...dropped].map((m) => m.geometry));
    rebuildEditable(world, edited());
    expect(disposed).toBe(geometries.size);
    expect(geometries.size).toBeGreaterThan(0);
  });
});

describe('rebuildEditable and the hill', () => {
  const peak = (world: Group): number => (find(world, 'mound') as Mesh).geometry.boundingBox?.max.y ?? 0;

  it('the default parts redraw the hill at its new height', () => {
    const world = buildWorld(sampleLayout);
    const old = find(world, 'hill');
    expect(peak(world)).toBeCloseTo(1, 6);
    rebuildEditable(world, setHillHeight(sampleLayout, 1.6));
    expect(find(world, 'hill')).not.toBe(old);
    expect(peak(world)).toBeCloseTo(1.6, 6);
  });

  it('asking for the hill alone leaves the track and scenery instances in place', () => {
    const world = buildWorld(sampleLayout);
    const before = new Map(world.children.map((c) => [c.name, c]));
    const names = world.children.map((c) => c.name);
    rebuildEditable(world, shapeHill(sampleLayout, { col: 8, row: 9, cols: 3, rows: 5 }), ['hill']);
    expect(world.getObjectByName('track')).toBe(before.get('track'));
    expect(world.getObjectByName('scenery')).toBe(before.get('scenery'));
    expect(world.getObjectByName('road')).toBe(before.get('road'));
    expect(world.getObjectByName('hill')).not.toBe(before.get('hill'));
    expect(world.children.map((c) => c.name)).toEqual(names);
  });

  it('frees every geometry of the hill it drops', () => {
    const world = buildWorld(sampleLayout);
    const dropped = new Set<Mesh>();
    find(world, 'hill').traverse((n) => (n as Mesh).isMesh && dropped.add(n as Mesh));
    let disposed = 0;
    for (const mesh of dropped) mesh.geometry.addEventListener('dispose', () => (disposed += 1));
    rebuildEditable(world, setHillHeight(sampleLayout, 1.5), ['hill']);
    expect(disposed).toBe(new Set([...dropped].map((m) => m.geometry)).size);
    expect(dropped.size).toBeGreaterThan(0);
  });
});

describe('disposeTree', () => {
  it('frees sprites, textures and a light\'s shadow map, not meshes alone, each shared one once', () => {
    const root = new Group();
    const map = new DataTexture(new Uint8Array(4), 1, 1);
    const shared = new MeshStandardMaterial({ map });
    const geometry = new BoxGeometry();
    root.add(new Mesh(geometry, shared), new Mesh(geometry, shared));
    const puffMap = new DataTexture(new Uint8Array(4), 1, 1);
    const sprite = new Sprite(new SpriteMaterial({ map: puffMap }));
    root.add(sprite);
    const sun = new DirectionalLight();
    root.add(sun);
    const counts = new Map<object, number>();
    const watch = (target: { addEventListener(type: 'dispose', listener: () => void): void }): void => {
      counts.set(target, 0);
      target.addEventListener('dispose', () => counts.set(target, (counts.get(target) ?? 0) + 1));
    };
    for (const target of [map, shared, geometry, puffMap, sprite.material, sprite.geometry]) watch(target);
    let shadowFreed = 0;
    const realDispose = sun.shadow.dispose.bind(sun.shadow);
    sun.shadow.dispose = () => {
      shadowFreed += 1;
      realDispose();
    };
    disposeTree(root);
    for (const [, count] of counts) expect(count).toBe(1);
    expect(shadowFreed).toBe(1);
  });
});

describe('buildWorld and the goods yard', () => {
  it('draws a crane at the named yard only, and none without an option', () => {
    const yard = buildWorld(sampleLayout, { yardIds: ['station-4'] });
    expect(yard.getObjectByName('station-4')?.getObjectByName('crane')).toBeDefined();
    expect(yard.getObjectByName('station-1')?.getObjectByName('crane')).toBeUndefined();
    expect(buildWorld(sampleLayout).getObjectByName('crane')).toBeUndefined();
  });
});

describe('rebuildAll', () => {
  it('swaps every drawn part but the board and the train, each for a new group in its own place', () => {
    const world = buildWorld(sampleLayout);
    const before = new Map(world.children.map((c) => [c.name, c]));
    const names = world.children.map((c) => c.name);
    rebuildAll(world, emptyLayout(sampleLayout));
    expect(world.children.map((c) => c.name)).toEqual(names);
    for (const name of ['road', 'track', 'turnouts', 'hill', 'scenery', 'furniture', 'stations', 'crossings']) expect(world.getObjectByName(name)).not.toBe(before.get(name));
    for (const name of ['board', 'locomotive']) expect(world.getObjectByName(name)).toBe(before.get(name));
    expect(findLocomotive(world)).not.toBeNull();
  });

  it('leaves nothing drawn from the old layout', () => {
    const world = buildWorld(sampleLayout);
    rebuildAll(world, emptyLayout(sampleLayout));
    for (const name of ['road', 'hill', 'scenery', 'furniture', 'stations', 'crossings', 'turnouts']) expect(find(world, name).children).toHaveLength(0);
    expect((find(world, 'track').getObjectByName('sleepers') as InstancedMesh | undefined)?.count ?? 0).toBe(0);
  });

  it('frees every dropped geometry and material', () => {
    const world = buildWorld(sampleLayout);
    const dropped: Mesh[] = [];
    for (const name of ['road', 'track', 'hill', 'scenery', 'furniture', 'stations']) find(world, name).traverse((n) => (n as Mesh).isMesh && dropped.push(n as Mesh));
    expect(dropped.length).toBeGreaterThan(0);
    const freed = new Set<unknown>();
    for (const mesh of dropped) {
      mesh.geometry.addEventListener('dispose', () => freed.add(mesh.geometry));
    }
    rebuildAll(world, emptyLayout(sampleLayout));
    for (const mesh of dropped) expect(freed.has(mesh.geometry)).toBe(true);
  });

  it('draws the hill and stations again when given the full layout back', () => {
    const world = buildWorld(sampleLayout);
    rebuildAll(world, emptyLayout(sampleLayout));
    rebuildAll(world, sampleLayout);
    expect(find(world, 'hill').children.length).toBeGreaterThan(0);
    expect(find(world, 'stations').children.length).toBeGreaterThan(0);
  });
});

describe('rebuildTable', () => {
  const small = emptyLayout(sampleLayout, { cols: 12, rows: 9 });

  it('re-centres the world and draws the board at the new size in its own place', () => {
    const world = buildWorld(sampleLayout);
    const before = world.getObjectByName('board');
    const index = world.children.indexOf(before as Object3D);
    rebuildTable(world, small);
    expect(world.position.toArray()).toEqual([-6, 0, -4.5]);
    const board = world.getObjectByName('board');
    expect(board).not.toBe(before);
    expect(world.children.indexOf(board as Object3D)).toBe(index);
    expect(board?.children.map((c) => c.name)).toEqual(before?.children.map((c) => c.name));
    const grass = board?.getObjectByName('grass') as Mesh;
    const parameters = (grass.geometry as BoxGeometry).parameters;
    expect(parameters.width).toBe(12);
    expect(parameters.depth).toBe(9);
  });

  it('frees the old board and leaves every other child alone', () => {
    const world = buildWorld(sampleLayout);
    const others = new Map(world.children.filter((c) => c.name !== 'board').map((c) => [c.name, c]));
    const dropped: Mesh[] = [];
    world.getObjectByName('board')?.traverse((n) => (n as Mesh).isMesh && dropped.push(n as Mesh));
    const freed = new Set<unknown>();
    for (const mesh of dropped) mesh.geometry.addEventListener('dispose', () => freed.add(mesh.geometry));
    rebuildTable(world, small);
    expect(dropped.length).toBeGreaterThan(0);
    for (const mesh of dropped) expect(freed.has(mesh.geometry)).toBe(true);
    for (const [name, child] of others) expect(world.getObjectByName(name)).toBe(child);
  });

  it('puts the shipped size back exactly', () => {
    const world = buildWorld(sampleLayout);
    rebuildTable(world, small);
    rebuildTable(world, sampleLayout);
    expect(world.position.toArray()).toEqual([-20, 0, -12]);
  });
});

describe('fitSun', () => {
  const sunOf = (): DirectionalLight => {
    const sun = createLights(size).find((l): l is DirectionalLight => l instanceof DirectionalLight);
    if (!sun) throw new Error('no sun');
    return sun;
  };

  it('widens the shadow camera to the new half-diagonal and keeps the far plane past the sun', () => {
    const sun = sunOf();
    fitSun(sun, { width: 80, depth: 48 });
    const camera = sun.shadow.camera as OrthographicCamera;
    const half = Math.hypot(80, 48) / 2;
    expect(camera.right - camera.left).toBeGreaterThanOrEqual(2 * half);
    expect(camera.top - camera.bottom).toBeGreaterThanOrEqual(2 * half);
    expect(camera.far).toBeGreaterThan(sun.position.length());
    expect(sun.name).toBe(SUN_NAME);
  });

  it('keeps the sun on its current direction while changing its distance', () => {
    const sun = sunOf();
    sun.position.set(30, 5, -10);
    const direction = sun.position.clone().normalize();
    const length = sun.position.length();
    fitSun(sun, { width: 80, depth: 48 });
    expect(sun.position.clone().normalize().distanceTo(direction)).toBeLessThan(1e-9);
    expect(sun.position.length()).not.toBeCloseTo(length, 3);
  });
});

describe('rebuildStations', () => {
  const dots = (group: Object3D): number => {
    let n = 0;
    group.traverse((o) => {
      if (o instanceof InstancedMesh && o.name.startsWith('letters')) n += o.count;
    });
    return n;
  };
  const renamed = (name: string): Layout => ({ ...sampleLayout, structures: (sampleLayout.structures ?? []).map((s) => (s.id === 'station-1' ? { ...s, name } : s)) });

  it('swaps only the stations child, in the same place among the children', () => {
    const world = buildWorld(sampleLayout);
    const stations = must(world.getObjectByName('stations'));
    const track = world.getObjectByName('track');
    const road = world.getObjectByName('road');
    const index = world.children.indexOf(stations);
    rebuildStations(world, renamed('Hilltop'));
    expect(world.getObjectByName('stations')).not.toBe(stations);
    expect(world.getObjectByName('track')).toBe(track);
    expect(world.getObjectByName('road')).toBe(road);
    expect(world.children.indexOf(must(world.getObjectByName('stations')))).toBe(index);
  });

  it('draws the renamed sign like a fresh build and unlike the old one', () => {
    const world = buildWorld(sampleLayout);
    const before = dots(must(world.getObjectByName('stations')));
    rebuildStations(world, renamed('Hilltop Halt'));
    const after = dots(must(world.getObjectByName('stations')));
    expect(after).toBe(dots(must(buildWorld(renamed('Hilltop Halt')).getObjectByName('stations'))));
    expect(after).not.toBe(before);
  });
});

describe('buildTrack on raised track', () => {
  it('stands the shipped hump on an embankment spanning columns 14 to 20 of row 22', () => {
    const track = buildTrack(sampleLayout);
    const bank = must(track.getObjectByName('embankment')) as Mesh;
    const box = new Box3().setFromObject(bank);
    expect(box.min.x).toBeGreaterThanOrEqual(14 - 1e-9);
    expect(box.max.x).toBeLessThanOrEqual(20 + 1e-9);
    expect(box.max.x - box.min.x).toBeCloseTo(6, 6);
    expect(box.min.z).toBeGreaterThanOrEqual(22 - 1e-9);
    expect(box.max.z).toBeLessThanOrEqual(23 + 1e-9);
    expect(box.max.y).toBeCloseTo(0.15, 6);
    expect(box.min.y).toBeCloseTo(0, 6);
    const rails = new Box3().setFromObject(must(track.getObjectByName('rails')));
    expect(rails.max.y).toBeCloseTo(0.15 + RAIL_TOP, 6);
  });

  it('draws no embankment for a flat layout', () => {
    expect(buildTrack(makeLayout(circle(0, 0), 3, 3)).getObjectByName('embankment')).toBeUndefined();
  });
});

describe('raised road', () => {
  it('stands on a road-embankment inside its squares and lifts the asphalt over it', () => {
    const road = buildRoad(roadHumpLayout());
    const bank = new Box3().setFromObject(find(road, 'road-embankment'));
    expect(bank.max.y).toBeCloseTo(0.05, 6);
    expect(bank.min.x).toBeGreaterThanOrEqual(4 - 1e-6);
    expect(bank.max.x).toBeLessThanOrEqual(8 + 1e-6);
    const asphalt = new Box3().setFromObject(find(road, 'asphalt'));
    expect(asphalt.max.y).toBeCloseTo(0.05 + 0.015, 6);
    expect(road.children[0]?.name).toBe('road-embankment');
  });

  it('draws the shipped road without a bank', () => {
    const road = buildRoad(sampleLayout);
    expect(road.getObjectByName('road-embankment')).toBeUndefined();
    expect(new Box3().setFromObject(find(road, 'asphalt')).max.y).toBeCloseTo(0.015, 9);
  });
});
