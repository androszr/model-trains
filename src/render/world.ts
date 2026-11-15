import { Group } from 'three';
import { boardSize } from '../track/geometry';
import type { Layout } from '../track/types';
import { buildBoard } from './board';
import { buildScenery } from './scenery';
import { buildStations } from './station';
import { buildTrack } from './track';

/**
 * The whole map: board, track, scenery and stations, shifted so the board's centre sits
 * on the world origin with y up. Children stay in board space.
 */
export function buildWorld(layout: Layout): Group {
  const { width, depth } = boardSize(layout);
  const world = new Group();
  world.name = 'world';
  world.position.set(-width / 2, 0, -depth / 2);
  world.add(buildBoard(layout), buildTrack(layout), buildScenery(layout), buildStations(layout));
  return world;
}
