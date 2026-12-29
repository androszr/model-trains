/**
 * One of each kind of thing that only appears while building: the see-through track, road and trees, the lit squares
 * and the grid. Their shaders are made with the first picture, so none stops the picture when a stroke begins. Drawn
 * once under the first picture, where nobody sees it, then freed (`look/steady.ts` keeps the shaders).
 */
import { Group } from 'three';
import type { Layout } from '../track/types';
import { buildGhost } from './ghost';
import { buildGrid } from './grid';
import { buildHighlights } from './highlight';
import { buildSceneryGhost } from './sceneryGhost';

const WARM: Layout = {
  version: 1,
  name: 'warm',
  board: { cols: 4, rows: 4 },
  pieces: [{ id: 'warm-track', kind: 'straight', col: 0, row: 0, rotation: 0 }],
  road: [{ id: 'warm-road', kind: 'straight', col: 0, row: 2, rotation: 0 }],
  scenery: [
    { id: 'warm-tree', kind: 'tree', col: 2, row: 2 },
    { id: 'warm-house', kind: 'building', col: 3, row: 2 },
  ],
};

export function buildWarmSet(): Group {
  const group = new Group();
  group.name = 'warm-shaders';
  group.add(buildGhost(WARM), buildSceneryGhost(WARM.scenery), buildHighlights([{ col: 0, row: 0 }]), buildGrid(WARM.board));
  return group;
}
