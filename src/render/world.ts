import { Group } from 'three';
import { boardSize } from '../track/geometry';
import type { Layout } from '../track/types';
import { buildBoard } from './board';
import { buildRoad } from './road';
import { buildScenery } from './scenery';
import { buildTrack } from './track';

/**
 * The whole map: board, road, track and scenery, shifted so the board's centre sits
 * on the world origin with y up. Children stay in board space.
 */
export function buildWorld(layout: Layout): Group {
  const { width, depth } = boardSize(layout);
  const world = new Group();
  world.name = 'world';
  world.position.set(-width / 2, 0, -depth / 2);
  world.add(buildBoard(layout), buildRoad(layout), buildTrack(layout), buildScenery(layout));
  return world;
}
