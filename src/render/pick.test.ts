import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { junction, makeLayout, oval, passingLoop } from '../track/testLayouts';
import { boardSize } from '../track/geometry';
import { pickTurnout } from './pick';
import { buildWorld } from './world';

/** A camera straight above board cell (col, row) of `layout`, looking down. */
function above(layout: ReturnType<typeof makeLayout>, col: number, row: number) {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(col + 0.5 - width / 2, 12, row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(col + 0.5 - width / 2, 0, row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

describe('pickTurnout', () => {
  const layout = makeLayout(junction(), 5, 4);

  it('finds the turnout under the ray', () => {
    const world = buildWorld(layout);
    expect(pickTurnout(above(layout, 1, 1), { x: 0, y: 0 }, world)).toBe('j-t');
  });

  it('finds nothing above a plain straight', () => {
    const world = buildWorld(layout);
    expect(pickTurnout(above(layout, 2, 1), { x: 0, y: 0 }, world)).toBeNull();
  });

  it('finds nothing in a world without turnouts', () => {
    const plain = makeLayout(oval(0, 0, 3), 5, 2);
    expect(pickTurnout(above(plain, 1, 1), { x: 0, y: 0 }, buildWorld(plain))).toBeNull();
  });

  it('picks the turnout under the ray when there are two', () => {
    const two = makeLayout(passingLoop(0, 0, 2), 4, 6);
    const world = buildWorld(two);
    expect(pickTurnout(above(two, 3, 1), { x: 0, y: 0 }, world)).toBe('pl-t-n');
    expect(pickTurnout(above(two, 3, 4), { x: 0, y: 0 }, world)).toBe('pl-t-s');
  });
});
