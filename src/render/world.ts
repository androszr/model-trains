import { BufferGeometry, Group, type Light, type Material, type Mesh, type Object3D, Texture } from 'three';
import { boardSize } from '../track/geometry';
import { buildLoopPath } from '../track/path';
import type { Layout } from '../track/types';
import { buildBoard } from './board';
import { buildCrossings } from './crossing';
import { buildHill } from './hill';
import { buildLocomotive, placeLocomotive } from './locomotive';
import { buildRoad } from './road';
import { buildScenery } from './scenery';
import { buildStations, type StationOptions } from './station';
import { buildTrack } from './track';
import { buildTurnouts } from './turnout';

/**
 * The whole map: board, road, track, hill, scenery, stations and — when the layout has a
 * loop — a locomotive standing at the start of it, shifted so the board's centre sits
 * on the world origin with y up. Children stay in board space.
 */
export function buildWorld(layout: Layout, options: StationOptions = {}): Group {
  const { width, depth } = boardSize(layout);
  const world = new Group();
  world.name = 'world';
  world.position.set(-width / 2, 0, -depth / 2);
  world.add(buildBoard(layout), buildRoad(layout), buildTrack(layout), buildTurnouts(layout), buildHill(layout), buildScenery(layout), buildStations(layout, { yardIds: options.yardIds }), buildCrossings(layout));
  const path = buildLoopPath(layout);
  if (path) world.add(placeLocomotive(buildLocomotive(), path.poseAt(0)));
  return world;
}

/**
 * Frees every geometry, material, texture and light shadow map under `root`, each
 * shared one once. Anything drawn counts — meshes, sprites, lines — not meshes alone.
 * A freed object that is drawn again is simply uploaded again, so a shared one is safe.
 */
export function disposeTree(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((node) => {
    const drawn = node as Partial<Mesh>;
    if (drawn.geometry instanceof BufferGeometry) geometries.add(drawn.geometry);
    const own = drawn.material;
    for (const material of Array.isArray(own) ? own : own ? [own] : []) materials.add(material);
    const light = node as Partial<Light>;
    if (light.isLight) light.dispose?.();
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

export type EditablePart = 'road' | 'track' | 'scenery' | 'hill';

const ALL_EDITABLE: readonly EditablePart[] = ['road', 'track', 'scenery', 'hill'];

/**
 * Swaps the named children (by default `road`, `track`, `scenery` and `hill`) for
 * fresh builds of `layout`, freeing the old ones; each new group takes its
 * predecessor's place among the children, so the order the world is built in is
 * kept. The board, stations, turnouts, crossings and the train are left alone:
 * the editor never changes what they are drawn from. A hill drag passes
 * `['hill']` to rebuild the mound alone.
 */
export function rebuildEditable(world: Group, layout: Layout, parts: readonly EditablePart[] = ALL_EDITABLE): void {
  const fresh: Record<EditablePart, () => Group> = { road: () => buildRoad(layout), track: () => buildTrack(layout), scenery: () => buildScenery(layout), hill: () => buildHill(layout) };
  for (const name of parts) {
    const old = world.getObjectByName(name);
    const index = old ? world.children.indexOf(old) : -1;
    if (old) {
      disposeTree(old);
      world.remove(old);
    }
    const next = fresh[name]();
    world.add(next);
    if (index >= 0) {
      // `add` appended it; move it back to where the old one stood.
      world.children.splice(world.children.indexOf(next), 1);
      world.children.splice(index, 0, next);
    }
  }
}
