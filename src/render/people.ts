import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { PLATFORM_EDGE_OFFSET } from '../track/constants';
import { platformFootprint } from '../track/geometry';
import {
  COAT_COUNT,
  headingToRotation,
  idleYaw,
  pavementForecourt,
  type Obstacle,
  type PersonPlacement,
  planPeople,
  type StationFurniture,
  walkerPose,
} from '../track/people';
import { forecourtClear, forecourtHasStreet, stationRun, stationsOf } from '../track/stations';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';
import { SIDEWALK_TOP } from './road';
import { BENCH, benchPositions, CANOPY, CANOPY_NEAR, LAMP, PLATFORM_DEPTH, PLATFORM_TOP, SIGN, type StationOptions } from './station';

/** The height of the bare forecourt ground the walkers stand on; on a pavement they stand at `SIDEWALK_TOP`. */
export const FORECOURT_GROUND_Y = 0;

export const FIGURE = { legHeight: 0.085, legWidth: 0.05, legDepth: 0.03, torsoHeight: 0.07, torsoWidth: 0.06, torsoDepth: 0.035, headSize: 0.035 };

export const COATS = [PALETTE.coatBlue, PALETTE.coatRed, PALETTE.coatYellow, PALETTE.coatGreen, PALETTE.coatGrey];
export const TROUSERS = [PALETTE.trousersDark, PALETTE.trousersLight];

/** True when the coat list is as long as the placement maths indexes into. */
export function coatCount(): number {
  return COATS.length === COAT_COUNT ? COAT_COUNT : COATS.length;
}

/** The station's furniture the people must keep clear of, in its local frame. */
export function furnitureFor(length: number, nearEdge: number, farEdge: number, clear: boolean, street = false): StationFurniture {
  const benches = benchPositions(nearEdge).map((b) => ({ x: b.x, z: b.z, length: BENCH.length, depth: BENCH.depth }));
  const lampX = length / 2 - LAMP.fromEnd;
  const postX = CANOPY.length / 2 - CANOPY.postInset;
  const nearPost = nearEdge + CANOPY_NEAR + CANOPY.postInset;
  const farPost = nearEdge + CANOPY_NEAR + CANOPY.depth - CANOPY.postInset;
  const obstacles: Obstacle[] = [
    ...benches.map((b) => ({ x: b.x, z: b.z - b.depth / 2, radius: 0.22 })),
    { x: -lampX, z: nearEdge + LAMP.across, radius: 0.08 },
    { x: lampX, z: nearEdge + LAMP.across, radius: 0.08 },
    { x: length / 2 - SIGN.fromEnd, z: nearEdge + SIGN.across, radius: 0.3 },
    ...[-postX, postX].flatMap((x) => [nearPost, farPost].map((z) => ({ x, z, radius: 0.06 }))),
  ];
  return {
    length,
    nearEdge,
    farEdge,
    benches,
    obstacles,
    forecourt: clear && street ? pavementForecourt(length, farEdge, PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH) : clear ? { minX: -length / 2 + 0.2, maxX: length / 2 - 0.2, minZ: farEdge + 0.2, maxZ: farEdge + 1.0 } : undefined,
  };
}

export interface PeopleRig {
  group: Group;
  people: { stationId: string; placements: PersonPlacement[] }[];
  /** Poses everyone for `seconds` since the page opened. */
  place(seconds: number): void;
}

interface StationPeople {
  /** The height the walkers' feet stand at. */
  groundY: number;
  placements: PersonPlacement[];
  legs: InstancedMesh;
  torsos: InstancedMesh;
  heads: InstancedMesh;
}

/** One instanced part: a unit box per person, tinted by instance colour. */
export function buildPart(name: string, colours: number[]): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.9 }), colours.length);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  colours.forEach((colour, i) => mesh.setColorAt(i, new Color(colour)));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

const UP = new Vector3(0, 1, 0);
const figure = new Matrix4();
const local = new Matrix4();
const turn = new Quaternion();
const unit = new Vector3(1, 1, 1);

/** The matrix of a box `size` centred `offset` from a figure standing at `origin` turned `rotation` about +y. */
export function partMatrix(origin: Vector3, rotation: number, offset: Vector3, size: Vector3): Matrix4 {
  figure.compose(origin, turn.setFromAxisAngle(UP, rotation), unit);
  local.compose(offset, turn.identity(), size);
  return new Matrix4().multiplyMatrices(figure, local);
}

function setPose(entry: StationPeople, i: number, person: PersonPlacement, seconds: number): void {
  const f = FIGURE;
  let origin: Vector3;
  let rotation: number;
  let sitting = false;
  if (person.role === 'walking' && person.route) {
    const pose = walkerPose(person.route, seconds);
    origin = new Vector3(pose.x, entry.groundY, pose.z);
    rotation = headingToRotation(pose.yaw);
  } else if (person.role === 'sitting') {
    origin = new Vector3(person.x, PLATFORM_TOP + BENCH.height, person.z);
    rotation = person.yaw;
    sitting = true;
  } else {
    origin = new Vector3(person.x, PLATFORM_TOP, person.z);
    rotation = idleYaw(person.yaw, person.idlePhase, seconds);
  }

  const legs = sitting
    ? partMatrix(origin, rotation, new Vector3(0, f.legDepth / 2, f.torsoDepth / 2 + f.legHeight / 2), new Vector3(f.legWidth, f.legDepth, f.legHeight))
    : partMatrix(origin, rotation, new Vector3(0, f.legHeight / 2, 0), new Vector3(f.legWidth, f.legHeight, f.legDepth));
  const torsoBase = sitting ? 0 : f.legHeight;
  const torso = partMatrix(origin, rotation, new Vector3(0, torsoBase + f.torsoHeight / 2, 0), new Vector3(f.torsoWidth, f.torsoHeight, f.torsoDepth));
  const head = partMatrix(
    origin,
    rotation,
    new Vector3(0, torsoBase + f.torsoHeight + f.headSize / 2, 0),
    new Vector3(f.headSize, f.headSize, f.headSize),
  );
  entry.legs.setMatrixAt(i, legs);
  entry.torsos.setMatrixAt(i, torso);
  entry.heads.setMatrixAt(i, head);
}

/**
 * The people at every station that has someone: a `'people'` group with a
 * child per such station, holding three instanced meshes (legs, torsos, heads)
 * in the station's local frame. Children stay in board space like the rest of
 * the world; add the group beside it.
 */
export function buildPeople(layout: Layout, options: StationOptions = {}): PeopleRig {
  const group = new Group();
  group.name = 'people';
  const entries: StationPeople[] = [];
  const people: PeopleRig['people'] = [];

  for (const station of stationsOf(layout)) {
    if (options.yardIds?.includes(station.id)) continue;
    const run = stationRun(layout, station);
    if (!run) continue;
    const footprint = platformFootprint(run, station.side, PLATFORM_EDGE_OFFSET, PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH);
    const nearEdge = -footprint.width / 2;
    const farEdge = footprint.width / 2;
    const street = forecourtHasStreet(layout, station);
    const placements = planPeople(station.id, furnitureFor(footprint.length, nearEdge, farEdge, forecourtClear(layout, station), street));
    if (placements.length === 0) continue;

    const legs = buildPart('legs', placements.map((p) => TROUSERS[p.trousers] ?? PALETTE.trousersDark));
    const torsos = buildPart('torsos', placements.map((p) => COATS[p.coat] ?? PALETTE.coatGrey));
    const heads = buildPart('heads', placements.map(() => PALETTE.skin));
    const holder = new Group();
    holder.name = `people-${station.id}`;
    holder.position.set(footprint.centre.x, 0, footprint.centre.z);
    holder.rotation.y = footprint.angle;
    holder.add(legs, torsos, heads);
    group.add(holder);
    entries.push({ groundY: street ? SIDEWALK_TOP : FORECOURT_GROUND_Y, placements, legs, torsos, heads });
    people.push({ stationId: station.id, placements });
  }

  const place = (seconds: number): void => {
    for (const entry of entries) {
      entry.placements.forEach((person, i) => setPose(entry, i, person, seconds));
      for (const mesh of [entry.legs, entry.torsos, entry.heads]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  };
  place(0);
  return { group, people, place };
}
