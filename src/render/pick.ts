import { type Camera, type Object3D, Raycaster, Vector2 } from 'three';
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
