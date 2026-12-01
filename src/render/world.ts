import { type BufferGeometry, Group, type Material, type Mesh, type Object3D } from 'three';
import { boardSize } from '../track/geometry';
import { buildLoopPath } from '../track/path';
import type { Layout } from '../track/types';
import { buildBoard } from './board';
import { buildCrossings } from './crossing';
import { buildHill } from './hill';
import { buildLocomotive, placeLocomotive } from './locomotive';
import { buildRoad } from './road';
import { buildScenery } from './scenery';
import { buildStations } from './station';
import { buildTrack } from './track';
import { buildTurnouts } from './turnout';

/**
 * The whole map: board, road, track, hill, scenery, stations and — when the layout has a
 * loop — a locomotive standing at the start of it, shifted so the board's centre sits
 * on the world origin with y up. Children stay in board space.
 */
export function buildWorld(layout: Layout): Group {
  const { width, depth } = boardSize(layout);
  const world = new Group();
  world.name = 'world';
  world.position.set(-width / 2, 0, -depth / 2);
  world.add(buildBoard(layout), buildRoad(layout), buildTrack(layout), buildTurnouts(layout), buildHill(layout), buildScenery(layout), buildStations(layout), buildCrossings(layout));
  const path = buildLoopPath(layout);
  if (path) world.add(placeLocomotive(buildLocomotive(), path.poseAt(0)));
  return world;
}

/** Frees every geometry and material under `root`, each shared one once. */
export function disposeTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

/**
 * Swaps the `track` and `scenery` children for fresh builds of `layout`,
 * freeing the old ones. The board, road, hill, stations, turnouts, crossings and
 * the train are left alone: the editor never changes what they are drawn from.
 */
export function rebuildEditable(world: Group, layout: Layout): void {
  const fresh: Record<'track' | 'scenery', () => Group> = { track: () => buildTrack(layout), scenery: () => buildScenery(layout) };
  for (const name of ['track', 'scenery'] as const) {
    const old = world.getObjectByName(name);
    if (old) {
      disposeTree(old);
      world.remove(old);
    }
    world.add(fresh[name]());
  }
}
