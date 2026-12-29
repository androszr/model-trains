import { Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from './palette';
import { buildStopMarks, placeStopMarks, STOP_MARK, STOP_MARK_POOL, STOP_MARKS_NAME, type StopMarks } from './stopMarks';

/** A straight as far as 2, then a curve turning, and the end of the rails at 4. */
const poseAt = (distance: number) => {
  const d = Math.min(distance, 4);
  const turn = Math.max(0, d - 2) / 2;
  return { point: { x: Math.min(d, 2) + Math.sin(turn), z: 1 - Math.cos(turn) }, tangent: { x: Math.cos(turn), z: Math.sin(turn) }, heading: -turn };
};

const dash = (distance: number, gold = false) => ({ distance, gold });
const shown = (marks: StopMarks): Mesh[] => marks.group.children.filter((child): child is Mesh => child.visible) as Mesh[];
const colour = (tile: Mesh): number => (tile.material as MeshStandardMaterial).color.getHex();

describe('the stop marks', () => {
  it('are a hidden pool until placed', () => {
    const marks = buildStopMarks();
    expect(marks.group.name).toBe(STOP_MARKS_NAME);
    expect(marks.group.children).toHaveLength(STOP_MARK_POOL);
    expect(shown(marks)).toHaveLength(0);
    expect(marks.group.children.every((c) => !c.castShadow && !c.receiveShadow)).toBe(true);
  });

  it('lie along a straight and a curve, turned with the track, pale or gold', () => {
    const marks = buildStopMarks();
    placeStopMarks(marks, [dash(0.5), dash(1.5), dash(2.5, true), dash(3.5, true)], poseAt, 0.075);
    const tiles = shown(marks);
    expect(tiles).toHaveLength(4);
    expect(tiles.map(colour)).toEqual([PALETTE.signBoard, PALETTE.signBoard, PALETTE.stationSpot, PALETTE.stationSpot]);
    expect(tiles[0]?.position.y).toBeCloseTo(0.075 - STOP_MARK.height / 2);
    expect(tiles[1]?.rotation.y).toBeCloseTo(0);
    expect(tiles[3]?.rotation.y).toBeCloseTo(-0.75);
  });

  it('hides a dash whose pose repeats at the end of the rails, and empties again', () => {
    const marks = buildStopMarks();
    placeStopMarks(marks, [dash(3.6), dash(4), dash(4.4), dash(4.8)], poseAt, 0.075);
    expect(shown(marks)).toHaveLength(2);
    placeStopMarks(marks, [], poseAt, 0.075);
    expect(shown(marks)).toHaveLength(0);
  });
});
