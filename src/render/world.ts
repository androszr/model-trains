import { Group } from 'three';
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
