import { type Camera, type Object3D, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { type Cell, cellAt } from '../track/geometry';
import type { Layout, Point2 } from '../track/types';
import { TURNOUT_NAME_PREFIX } from './turnout';

const raycaster = new Raycaster();

/**
 * The id of the turnout under `ndc` (normalised device coordinates, see
 * `pointerToNdc`), or `null`. Only the `turnouts` group's children are
 * intersected, so scenery, a hill or the engine never hides a turnout.
 */
export function pickTurnout(camera: Camera, ndc: { x: number; y: number }, world: Object3D): string | null {
  const turnouts = world.children.find((child) => child.name === 'turnouts');
  if (!turnouts || turnouts.children.length === 0) return null;
  world.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  const hits = raycaster.intersectObjects(turnouts.children, true);
  for (const hit of hits) {
    for (let node: Object3D | null = hit.object; node && node !== world; node = node.parent) {
      if (node.name.startsWith(TURNOUT_NAME_PREFIX)) return node.name.slice(TURNOUT_NAME_PREFIX.length);
    }
  }
  return null;
}

const GRASS = new Plane(new Vector3(0, 1, 0), 0);

/**
 * The board-space point on the grass plane (`y = 0`) under `ndc`, or `null` above the horizon. The
 * paint stroke reads it to tell how far inside a square the pointer is. `worldOffset` is the world
 * group's position; subtracting it moves the hit back into board space.
 */
export function pickBoardPoint(camera: Camera, ndc: { x: number; y: number }, worldOffset: { x: number; z: number }): Point2 | null {
  camera.updateMatrixWorld();
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  const hit = raycaster.ray.intersectPlane(GRASS, new Vector3());
  if (!hit) return null;
  return { x: hit.x - worldOffset.x, z: hit.z - worldOffset.z };
}

/**
 * The board square under `ndc`, or `null` off the board or above the horizon.
 * The ray meets the flat grass plane (`y = 0`) on purpose: a tap over the hill
 * lands on the ground under the ray, and a tree's crown never hides its square.
 * `worldOffset` is the world group's position; subtracting it moves the hit
 * back into board space.
 */
export function pickCell(camera: Camera, ndc: { x: number; y: number }, layout: Pick<Layout, 'board'>, worldOffset: { x: number; z: number }): Cell | null {
  const point = pickBoardPoint(camera, ndc, worldOffset);
  return point ? cellAt(point, layout.board) : null;
}

/**
 * The id of the station under `ndc`, or `null`. Only the `stations` group's
 * children are intersected; each child is one station named by its id, so
 * the platform, building, canopy, sign, benches and lamps all count.
 */
export function pickStation(camera: Camera, ndc: { x: number; y: number }, world: Object3D): string | null {
  const stations = world.children.find((child) => child.name === 'stations');
  if (!stations || stations.children.length === 0) return null;
  world.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  const hits = raycaster.intersectObjects(stations.children, true);
  for (const hit of hits) {
    for (let node: Object3D | null = hit.object; node && node !== world; node = node.parent) {
      if (node.parent === stations) return node.name;
    }
  }
  return null;
}

/**
 * The board square under the ray's first hit on the drawn hill (the mound, a
 * portal or the lining), or `null` when the ray misses it or the layout has
 * none. Against the drawn mound on purpose: from an oblique view the grass
 * square under a finger on the hill's top can lie behind it.
 */
export function pickHill(camera: Camera, ndc: { x: number; y: number }, world: Object3D, board: Layout['board']): Cell | null {
  const hill = world.children.find((child) => child.name === 'hill');
  if (!hill || hill.children.length === 0) return null;
  world.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  const hit = raycaster.intersectObjects(hill.children, true)[0];
  if (!hit) return null;
  return cellAt({ x: hit.point.x - world.position.x, z: hit.point.z - world.position.z }, board);
}
