import { Group, type InstancedMesh, Vector3 } from 'three';
import { PLATFORM_EDGE_OFFSET } from '../track/constants';
import { platformFootprint } from '../track/geometry';
import { idleYaw, type PersonPlacement, planPeople, planWaiting } from '../track/people';
import { forecourtClear, stationRun, stationsOf } from '../track/stations';
import type { Layout } from '../track/types';
import { PALETTE } from './palette';
import { buildPart, COATS, FIGURE, furnitureFor, partMatrix, TROUSERS } from './people';
import { PLATFORM_DEPTH, PLATFORM_TOP, type StationOptions } from './station';

export interface WaitingRig {
  /** A `'waiting'` group with a child per station, holding legs, torsos and heads. */
  group: Group;
  /** The most people any one station can show. */
  capacity: number;
  /**
   * Shows exactly `count` of the waiting people (clamped to `0 .. capacity`): at every station, or, given
   * `stationId`, at that station only while every other station shows none.
   */
  setCount(count: number, stationId?: string): void;
  /** Poses everyone for `seconds` since the page opened (the same idle sway as the others). */
  place(seconds: number): void;
}

interface StationWaiting {
  stationId: string;
  placements: PersonPlacement[];
  parts: InstancedMesh[];
}

/**
 * The people the timetable says are waiting, as a pool of standing figures per
 * station of which the first `n` show. They stand among the platform's always-
 * present people (`buildPeople`) and never on top of them.
 */
export function buildWaiting(layout: Layout, capacity: number, options: StationOptions = {}): WaitingRig {
  const group = new Group();
  group.name = 'waiting';
  const entries: StationWaiting[] = [];

  for (const station of stationsOf(layout)) {
    if (options.yardIds?.includes(station.id)) continue;
    const run = stationRun(layout, station);
    if (!run) continue;
    const footprint = platformFootprint(run, station.side, PLATFORM_EDGE_OFFSET, PLATFORM_EDGE_OFFSET + PLATFORM_DEPTH);
    const furniture = furnitureFor(footprint.length, -footprint.width / 2, footprint.width / 2, forecourtClear(layout, station));
    const placements = planWaiting(station.id, furniture, capacity, planPeople(station.id, furniture));
    if (placements.length === 0) continue;
    const legs = buildPart('legs', placements.map((p) => TROUSERS[p.trousers] ?? PALETTE.trousersDark));
    const torsos = buildPart('torsos', placements.map((p) => COATS[p.coat] ?? PALETTE.coatGrey));
    const heads = buildPart('heads', placements.map(() => PALETTE.skin));
    const holder = new Group();
    holder.name = `waiting-${station.id}`;
    holder.position.set(footprint.centre.x, 0, footprint.centre.z);
    holder.rotation.y = footprint.angle;
    holder.add(legs, torsos, heads);
    group.add(holder);
    entries.push({ stationId: station.id, placements, parts: [legs, torsos, heads] });
  }

  const place = (seconds: number): void => {
    const f = FIGURE;
    for (const entry of entries) {
      const [legs, torsos, heads] = entry.parts as [InstancedMesh, InstancedMesh, InstancedMesh];
      entry.placements.forEach((person, i) => {
        const origin = new Vector3(person.x, PLATFORM_TOP, person.z);
        const rotation = idleYaw(person.yaw, person.idlePhase, seconds);
        legs.setMatrixAt(i, partMatrix(origin, rotation, new Vector3(0, f.legHeight / 2, 0), new Vector3(f.legWidth, f.legHeight, f.legDepth)));
        torsos.setMatrixAt(i, partMatrix(origin, rotation, new Vector3(0, f.legHeight + f.torsoHeight / 2, 0), new Vector3(f.torsoWidth, f.torsoHeight, f.torsoDepth)));
        heads.setMatrixAt(
          i,
          partMatrix(origin, rotation, new Vector3(0, f.legHeight + f.torsoHeight + f.headSize / 2, 0), new Vector3(f.headSize, f.headSize, f.headSize)),
        );
      });
      for (const mesh of entry.parts) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  };

  const setCount = (count: number, stationId?: string): void => {
    const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    for (const entry of entries) {
      const shown = stationId === undefined || entry.stationId === stationId ? n : 0;
      for (const mesh of entry.parts) mesh.count = Math.min(shown, entry.placements.length);
    }
  };

  place(0);
  setCount(0);
  return { group, capacity, setCount, place };
}
