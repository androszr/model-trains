import { BufferGeometry, Group, InstancedMesh, type Light, type Material, type Mesh, type Object3D, Texture } from 'three';
import { boardSize } from '../track/geometry';
import { routeStartPose } from '../track/route';
import type { Layout } from '../track/types';
import { buildBoard } from './board';
import { buildCrossings } from './crossing';
import { buildFurniture, syncFurniture } from './furniture';
import { buildHill } from './hill';
import { buildLocomotive, placeLocomotive } from './locomotive';
import { isShared } from './look/stuff';
import { buildRoad } from './road';
import { buildScenery, syncScenery } from './scenery';
import { buildStations, type StationOptions } from './station';
import { buildTrack } from './track';
import { buildTurnouts } from './turnout';

/**
 * The whole map: board, road, track, hill, scenery, street furniture, stations and — when the train has a
 * place to start — a locomotive standing there, shifted so the board's centre sits
 * on the world origin with y up. Children stay in board space.
 */
export function buildWorld(layout: Layout, options: StationOptions = {}): Group {
  const { width, depth } = boardSize(layout);
  const world = new Group();
  world.name = 'world';
  world.position.set(-width / 2, 0, -depth / 2);
  world.add(buildBoard(layout), buildRoad(layout), buildTrack(layout), buildTurnouts(layout), buildHill(layout), buildScenery(layout), buildFurniture(layout), buildStations(layout, { yardIds: options.yardIds }), buildCrossings(layout));
  const pose = routeStartPose(layout);
  if (pose) world.add(placeLocomotive(buildLocomotive(), pose));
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
    // An instanced mesh holds its places and colours in buffers of its own, beside its geometry.
    if (node instanceof InstancedMesh) node.dispose();
    const light = node as Partial<Light>;
    if (light.isLight) light.dispose?.();
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
  }
  for (const geometry of geometries) geometry.dispose();
  // The look's stuffs are worn by the next build too: `freeStuff` frees them when the app goes.
  for (const material of materials) if (!isShared(material)) material.dispose();
  for (const texture of textures) texture.dispose();
}

export type EditablePart = 'road' | 'track' | 'scenery' | 'furniture' | 'hill';

const ALL_EDITABLE: readonly EditablePart[] = ['road', 'track', 'scenery', 'furniture', 'hill'];

/**
 * Swaps the child called `name` for `build()`, freeing the old one; the new group takes its
 * predecessor's place among the children, so the order the world is built in is kept.
 */
function swapChild(world: Group, name: string, build: () => Object3D): void {
  const old = world.getObjectByName(name);
  const index = old ? world.children.indexOf(old) : -1;
  if (old) {
    disposeTree(old);
    world.remove(old);
  }
  const next = build();
  world.add(next);
  if (index >= 0) {
    // `add` appended it; move it back to where the old one stood.
    world.children.splice(world.children.indexOf(next), 1);
    world.children.splice(index, 0, next);
  }
}

/**
 * Redraws the named children (by default `road`, `track`, `scenery`, `furniture` and `hill`)
 * from `layout`; each keeps its place among the children. Scenery and furniture are changed
 * where they differ and nowhere else; the others are swapped for fresh builds, the old freed. The board, stations, turnouts, crossings and the train are left alone:
 * an ordinary edit never changes what they are drawn from. A hill drag passes
 * `['hill']` to rebuild the mound alone.
 */
export function rebuildEditable(world: Group, layout: Layout, parts: readonly EditablePart[] = ALL_EDITABLE): void {
  const fresh: Record<EditablePart, () => Group> = { road: () => buildRoad(layout), track: () => buildTrack(layout), scenery: () => buildScenery(layout), furniture: () => buildFurniture(layout), hill: () => buildHill(layout) };
  const inPlace: Partial<Record<EditablePart, (old: Group | undefined) => boolean>> = {
    scenery: (old) => syncScenery(old, layout),
    furniture: (old) => syncFurniture(old, layout),
  };
  for (const name of parts) {
    if (!inPlace[name]?.(world.getObjectByName(name) as Group | undefined)) swapChild(world, name, fresh[name]);
  }
}

/** Swaps only the `stations` child for a fresh build of `layout`, freeing the old one; it keeps its place among the children. */
export function rebuildStations(world: Group, layout: Layout, options: StationOptions = {}): void {
  swapChild(world, 'stations', () => buildStations(layout, { yardIds: options.yardIds }));
}

/**
 * Swaps every drawn part but the board and the train: road, track, turnouts, hill, scenery, furniture,
 * stations and crossings. Used when a whole layout is replaced (clearing the table, or undoing
 * that), so nothing of the old one stays drawn.
 */
export function rebuildAll(world: Group, layout: Layout, options: StationOptions = {}): void {
  swapChild(world, 'road', () => buildRoad(layout));
  swapChild(world, 'track', () => buildTrack(layout));
  swapChild(world, 'turnouts', () => buildTurnouts(layout));
  swapChild(world, 'hill', () => buildHill(layout));
  swapChild(world, 'scenery', () => buildScenery(layout));
  swapChild(world, 'furniture', () => buildFurniture(layout));
  rebuildStations(world, layout, options);
  swapChild(world, 'crossings', () => buildCrossings(layout));
}

/**
 * Redraws the table at the size `layout` says: the world is re-centred on the origin and the
 * board is swapped for a fresh one in its own place, the old one freed. Nothing else is touched.
 */
export function rebuildTable(world: Group, layout: Layout): void {
  const { width, depth } = boardSize(layout);
  world.position.set(-width / 2, 0, -depth / 2);
  swapChild(world, 'board', () => buildBoard(layout));
}
