/**
 * A station that stands between the camera and the train turns see-through: its building, canopy, sign
 * and crane only, with the hill's own fade. The platform, benches and lamps stay solid.
 */
import { type Object3D, Raycaster, Vector3 } from 'three';
import { setHillSeeThrough } from './hill';

/** The parts of a station tall enough to hide a train. */
export const SEE_THROUGH_PARTS = ['building', 'canopy', 'sign', 'crane'] as const;

function parts(station: Object3D): Object3D[] {
  return station.children.filter((child) => (SEE_THROUGH_PARTS as readonly string[]).includes(child.name));
}

const raycaster = new Raycaster();

/**
 * The ids of the stations with a part between the camera and any of the train's points (world space,
 * matrices up to date). The ray runs from the point to the camera.
 */
export function hiddenStations(cameraPosition: Vector3, trainPoints: readonly Vector3[], stationsGroup: Object3D): Set<string> {
  const hidden = new Set<string>();
  for (const point of trainPoints) {
    const toward = new Vector3().subVectors(cameraPosition, point);
    const reach = toward.length();
    if (reach === 0) continue;
    raycaster.set(point, toward.divideScalar(reach));
    raycaster.far = reach;
    for (const station of stationsGroup.children) {
      if (!hidden.has(station.name) && raycaster.intersectObjects(parts(station), true).length > 0) hidden.add(station.name);
    }
  }
  return hidden;
}

export function setStationSeeThrough(stationGroup: Object3D, on: boolean): void {
  for (const part of parts(stationGroup)) setHillSeeThrough(part, on);
}
