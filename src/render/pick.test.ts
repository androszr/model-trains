import { PerspectiveCamera, Vector3 } from 'three';
import { sampleLayout } from '../layouts/sample';
import { stationsOf } from '../track/stations';
import { describe, expect, it } from 'vitest';
import { junction, makeLayout, oval, passingLoop } from '../track/testLayouts';
import { boardSize, cellCenter } from '../track/geometry';
import { pickCell, pickHill, pickStation, pickTurnout } from './pick';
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

describe('pickCell', () => {
  const offsetOf = (layout: ReturnType<typeof makeLayout>) => {
    const { width, depth } = boardSize(layout);
    return { x: -width / 2, z: -depth / 2 };
  };

  it('finds the centre cell from straight above the board', () => {
    const layout = makeLayout([], 5, 5);
    expect(pickCell(above(layout, 2, 2), { x: 0, y: 0 }, layout, offsetOf(layout))).toEqual({ col: 2, row: 2 });
  });

  it('gives every cell back from an oblique camera, by projecting its centre', () => {
    const layout = makeLayout([], 3, 3);
    const offset = offsetOf(layout);
    const camera = new PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(4, 6, 7);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const centre = cellCenter(col, row);
        const ndc = new Vector3(centre.x + offset.x, 0, centre.z + offset.z).project(camera);
        expect(pickCell(camera, { x: ndc.x, y: ndc.y }, layout, offset)).toEqual({ col, row });
      }
    }
  });

  it('is null when the ray goes above the horizon', () => {
    const layout = makeLayout([], 3, 3);
    const camera = new PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 1, 6);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    expect(pickCell(camera, { x: 0, y: 0.99 }, layout, offsetOf(layout))).toBeNull();
  });

  it('is null past the board edge', () => {
    const layout = makeLayout([], 3, 3);
    const camera = above(layout, 1, 1);
    expect(pickCell(camera, { x: 0.95, y: 0.95 }, layout, offsetOf(layout))).toBeNull();
  });
});

describe('pickStation', () => {
  it('finds every station of the sample layout under a ray at its centre', () => {
    const world = buildWorld(sampleLayout);
    const stations = world.getObjectByName('stations');
    expect(stations).toBeDefined();
    const named = stationsOf(sampleLayout).filter((station) => stations?.children.some((child) => child.name === station.id));
    expect(named.length).toBeGreaterThan(0);
    for (const station of named) {
      const holder = stations?.children.find((child) => child.name === station.id);
      if (!holder) throw new Error(station.id);
      const centre = holder.getWorldPosition(new Vector3());
      const camera = new PerspectiveCamera(40, 1, 0.1, 100);
      camera.position.set(centre.x, 12, centre.z);
      camera.up.set(0, 0, -1);
      camera.lookAt(centre.x, 0, centre.z);
      camera.updateMatrixWorld();
      expect(pickStation(camera, { x: 0, y: 0 }, world)).toBe(station.id);
    }
  });

  it('finds nothing in a world without stations', () => {
    const plain = makeLayout(oval(0, 0, 3), 5, 2);
    expect(pickStation(above(plain, 1, 1), { x: 0, y: 0 }, buildWorld(plain))).toBeNull();
  });
});

describe('pickHill', () => {
  const hill = sampleLayout.hill;
  if (!hill) throw new Error('the sample has a hill');
  const { col, row } = hill.footprint;

  it('finds the hill square under the ray', () => {
    const world = buildWorld(sampleLayout);
    expect(pickHill(above(sampleLayout, col + 1, row + 1), { x: 0, y: 0 }, world, sampleLayout.board)).toEqual({ col: col + 1, row: row + 1 });
  });

  it('finds nothing over open grass', () => {
    const world = buildWorld(sampleLayout);
    expect(pickHill(above(sampleLayout, col + 10, row + 1), { x: 0, y: 0 }, world, sampleLayout.board)).toBeNull();
  });

  it('finds nothing in a layout without a hill', () => {
    const bare = { ...sampleLayout, hill: undefined };
    const world = buildWorld(bare);
    expect(pickHill(above(bare, col + 1, row + 1), { x: 0, y: 0 }, world, bare.board)).toBeNull();
  });
});
