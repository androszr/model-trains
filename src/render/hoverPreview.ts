import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { HoverMark, HoverPreview } from '../edit/hoverPreview';
import { CELL_SIZE } from '../track/constants';
import { type Cell, cellCenter } from '../track/geometry';
import { cellKey } from '../track/pieces';
import type { Layout } from '../track/types';
import { buildGhost } from './ghost';
import { BULLDOZE_Y, hillLift } from './highlight';
import { PALETTE } from './palette';
import { buildSceneryGhost } from './sceneryGhost';

/** The group's name; the app finds it by this to take it away again. */
export const HOVER_NAME = 'hover-preview';

/** The name prefix of a coloured box under the pointer (and, for a brush, on each square it clears). */
export const HOVER_PAD_PREFIX = 'hover-pad:';

/** The name prefix of one side of the faint outline shown where the tool has nothing to do. */
export const HOVER_OUTLINE_PREFIX = 'hover-outline:';

const PAD_COLOUR: Record<Exclude<HoverMark, 'idle'>, number> = {
  act: PALETTE.hoverAct,
  refused: PALETTE.problem,
};

/**
 * What the pointer would do, drawn: a coloured box per square (green acts, red is refused), the see-through pieces or scenery the click would lay on top, or a thin outline when there is nothing to do. The
 * solid drawing underneath is never touched. Holds no rule: the preview comes from `previewHover`. Every build makes its
 * own materials.
 */
export function buildHoverPreview(preview: HoverPreview, draft: Layout): Group {
  const group = new Group();
  group.name = HOVER_NAME;
  const lift = hillLift(draft);
  const y = (cell: Cell): number => BULLDOZE_Y + lift(cell);
  if (preview.mark === 'idle') {
    const material = new MeshBasicMaterial({ color: PALETTE.hoverIdle, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false });
    const half = CELL_SIZE * 0.46;
    const thin = CELL_SIZE * 0.04;
    const long = CELL_SIZE * 0.92;
    const centre = cellCenter(preview.cell.col, preview.cell.row);
    const sides: [string, number, number, number, number][] = [
      ['n', 0, -half, long, thin],
      ['s', 0, half, long, thin],
      ['w', -half, 0, thin, long],
      ['e', half, 0, thin, long],
    ];
    for (const [name, dx, dz, w, d] of sides) {
      const bar = new Mesh(new PlaneGeometry(w, d), material);
      bar.name = `${HOVER_OUTLINE_PREFIX}${name}`;
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(centre.x + dx, y(preview.cell), centre.z + dz);
      bar.castShadow = false;
      bar.receiveShadow = false;
      group.add(bar);
    }
    return group;
  }
  const material = new MeshBasicMaterial({ color: PAD_COLOUR[preview.mark], transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
  const geometry = new PlaneGeometry(CELL_SIZE * 0.92, CELL_SIZE * 0.92);
  for (const cell of [preview.cell, ...preview.marked]) {
    const pad = new Mesh(geometry, material);
    pad.name = `${HOVER_PAD_PREFIX}${cellKey(cell.col, cell.row)}`;
    pad.rotation.x = -Math.PI / 2;
    const centre = cellCenter(cell.col, cell.row);
    pad.position.set(centre.x, y(cell), centre.z);
    pad.castShadow = false;
    pad.receiveShadow = false;
    group.add(pad);
  }
  if (preview.ghost) group.add(buildGhost(preview.ghost, draft));
  if (preview.planted.length > 0) group.add(buildSceneryGhost(preview.planted));
  return group;
}
