/**
 * The dashes between the rails that show where a stop counts: pale along the stretch, gold where it earns
 * the flag star. A fixed pool placed from the route's poses every frame, since the route window moves.
 * Mobile and desktop share this one tree.
 */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { StopDash } from '../drive/starReasons';
import type { Pose } from '../track/path';
import { keepColour } from './look/exactColour';
import { PALETTE } from './palette';

export const STOP_MARKS_NAME = 'stop-marks';
export const STOP_MARK_POOL = 64;
/** A tile's length along the track, thickness, and width between the rails. */
export const STOP_MARK = { length: 0.2, height: 0.012, width: 0.12 };

export interface StopMarks {
  readonly group: Group;
  readonly pale: MeshStandardMaterial;
  readonly gold: MeshStandardMaterial;
}

// They glow a little of their own colour, so they read at night too.
const glowing = (color: number): MeshStandardMaterial => new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45 });

export function buildStopMarks(): StopMarks {
  const group = new Group();
  group.name = STOP_MARKS_NAME;
  const geometry = new BoxGeometry(STOP_MARK.length, STOP_MARK.height, STOP_MARK.width);
  const pale = glowing(PALETTE.signBoard);
  const gold = glowing(PALETTE.stationSpot);
  // Its colour says "stop here": the real look's tone mapping would wash it out to the pale dashes'.
  keepColour(gold, PALETTE.goldMark);
  for (let i = 0; i < STOP_MARK_POOL; i += 1) {
    const tile = new Mesh(geometry, pale);
    tile.visible = false;
    group.add(tile);
  }
  return { group, pale, gold };
}

/**
 * Lays one tile per dash with its top level with `trackTop`, the rail height. A dash whose pose repeats
 * the one before (the route stops at the end of the rails) is left out, as is anything beyond the pool.
 */
export function placeStopMarks(marks: StopMarks, dashes: readonly StopDash[], poseAt: (distance: number) => Pose, trackTop: number): void {
  let before: Pose | null = null;
  marks.group.children.forEach((child, i) => {
    const dash = dashes[i];
    if (!dash) {
      child.visible = false;
      return;
    }
    const pose = poseAt(dash.distance);
    const repeat = before !== null && Math.hypot(pose.point.x - before.point.x, pose.point.z - before.point.z) < 1e-4;
    before = pose;
    child.visible = !repeat;
    child.position.set(pose.point.x, (pose.y ?? 0) + trackTop - STOP_MARK.height / 2, pose.point.z);
    child.rotation.set(0, pose.heading, pose.pitch ?? 0, 'YZX');
    (child as Mesh).material = dash.gold ? marks.gold : marks.pale;
  });
}
