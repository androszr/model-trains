import { Material, Mesh, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PLATFORM_EDGE_OFFSET } from '../track/constants';
import { makeLayout, oval } from '../track/testLayouts';
import { buildStations, PLATFORM_DEPTH } from './station';
import { hiddenStations, SEE_THROUGH_PARTS, setStationSeeThrough } from './stationSeeThrough';

const north = { id: 'north', kind: 'station' as const, name: 'N', pieceIds: ['o-top-1', 'o-top-2', 'o-top-3'], side: 'N' as const };
const south = { id: 'south', kind: 'station' as const, name: 'S', pieceIds: ['o-bottom-1', 'o-bottom-2', 'o-bottom-3'], side: 'S' as const };

function built(): Object3D {
  const stations = buildStations(makeLayout(oval(0, 1, 3), 6, 6, [], [north, south]));
  stations.updateMatrixWorld(true);
  return stations;
}

function child(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object named ${name}`);
  return found;
}

/** A point on the track beside a station: its platform is `toPlatform` (+1 south, -1 north) of it. */
function onTrack(stations: Object3D, id: string, toPlatform: 1 | -1): Vector3 {
  const { position } = child(stations, id);
  return new Vector3(position.x, 0.25, position.z - toPlatform * (PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH / 2));
}

/** A camera to the south of `point`, 30 degrees up. */
const cameraFrom = (point: Vector3): Vector3 => point.clone().add(new Vector3(0, 10 * Math.sin(Math.PI / 6), 10 * Math.cos(Math.PI / 6)));

const materials = (root: Object3D): Material[] => {
  const found: Material[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node.material as Material);
  });
  return found;
};

describe('hiddenStations', () => {
  it('returns the station whose platform is on the camera side of the train', () => {
    const stations = built();
    const point = onTrack(stations, 'south', 1);
    expect([...hiddenStations(cameraFrom(point), [point], stations)]).toEqual(['south']);
  });

  it('leaves a platform on the far side of the track alone', () => {
    const stations = built();
    const point = onTrack(stations, 'north', -1);
    expect(hiddenStations(cameraFrom(point), [point], stations).has('north')).toBe(false);
  });
});

describe('setStationSeeThrough', () => {
  it('fades only the tall parts and gives the very same materials back', () => {
    const station = child(built(), 'south');
    const solid = materials(station);
    const others = station.children.filter((part) => !(SEE_THROUGH_PARTS as readonly string[]).includes(part.name));
    const kept = others.flatMap(materials);
    setStationSeeThrough(station, true);
    for (const name of ['building', 'canopy', 'sign']) expect(materials(child(station, name)).every((m) => m.transparent), name).toBe(true);
    expect(others.flatMap(materials)).toEqual(kept);
    setStationSeeThrough(station, false);
    materials(station).forEach((material, i) => expect(material).toBe(solid[i]));
  });
});
