import { Group, type Material, type Mesh, type Object3D } from 'three';
import type { Layout } from '../track/types';
import { asGuide } from './look/guide';
import { buildRoad } from './road';
import { buildTrack } from './track';
import { disposeTree } from './world';

/** The name of the see-through group; the real parts are `track` and `road`, never this. */
export const GHOST_NAME = 'stroke-ghost';
/** How solid the pieces a Paint stroke will lay look while it is held. */
export const GHOST_OPACITY = 0.5;

/**
 * The see-through drawing of a stroke's ghost layout: the road and the track in their own colours,
 * no shadows, no buffer beams, not writing depth. Its children are renamed so a later swap of the
 * real `track` or `road` never finds them. `context` is the layout the ghost's pieces are judged in (a Slope
 * drag across a line previews a bridge, not a bank). Every build makes its own materials.
 */
export function buildGhost(layout: Layout, context: Layout = layout): Group {
  const road = buildRoad(layout, context);
  road.name = 'ghost-road';
  const track = buildTrack(layout, context);
  track.name = 'ghost-track';
  const beams = track.getObjectByName('buffer-stops');
  if (beams) {
    track.remove(beams);
    disposeTree(beams);
  }
  const group = new Group();
  group.name = GHOST_NAME;
  group.add(road, track);
  // Its own flat materials: the ghost is faded, and keeps its colours in the real look.
  asGuide(group);
  group.traverse((node: Object3D) => {
    const drawn = node as Partial<Mesh>;
    if (!drawn.material) return;
    node.castShadow = false;
    node.receiveShadow = false;
    for (const material of Array.isArray(drawn.material) ? drawn.material : [drawn.material]) {
      const m: Material = material;
      m.transparent = true;
      m.opacity = GHOST_OPACITY;
      m.depthWrite = false;
    }
  });
  return group;
}
