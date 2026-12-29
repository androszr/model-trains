import { InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { must } from '../track/testLayouts';
import { planTown } from '../track/town';
import { stationsOf } from '../track/stations';
import { CELL_SIZE, FENCE_HEIGHT } from '../track/constants';
import { fenceLine, fencePosts } from '../track/geometry';
import type { FurnitureItem, Layout, TrackPiece } from '../track/types';
import { crowdOf } from './crowd';
import { collectGlow } from './daylight';
import { hashUnit } from './hash';
import { BoxSurfaceMaterial } from './look/boxSurface';
import { freeStuff, useRung } from './look/stuff';
import { buildTown, POP_SECONDS, popScale, SAILS_NAME, TOWN_CROWD_NAME, TOWN_NAME } from './town';
import { disposeTree } from './world';

const straight = (col: number): TrackPiece => ({ id: `straight-${col}`, kind: 'straight', col, row: 4, rotation: 0 });
const table: Layout = {
  version: 1,
  name: 'town',
  board: { cols: 20, rows: 12 },
  pieces: [4, 5, 6].map(straight),
  scenery: [],
  structures: [{ id: 'station-1', kind: 'station', name: 'North', pieceIds: ['straight-4', 'straight-5', 'straight-6'], side: 'S' }],
};
const rig = (count: number) => buildTown([planTown(table, must(stationsOf(table)[0]), count)]);
type Town = ReturnType<typeof rig>['group'];
/** How many are drawn under this name: one for a thing on its own, every instance for those drawn together. */
const named = (group: Town, name: string): number => {
  let found = 0;
  group.traverse((o) => {
    if (o.name === name) found += o instanceof InstancedMesh ? o.count : 1;
  });
  return found;
};
const crowdIn = (group: Town) => must(crowdOf(group.getObjectByName(TOWN_CROWD_NAME)));

describe('buildTown', () => {
  it('draws one house, then two, then two and a windmill', () => {
    expect(rig(0).group.children).toHaveLength(0);
    expect(rig(1).group.name).toBe(TOWN_NAME);
    expect(named(rig(1).group, 'walls')).toBe(1);
    expect(named(rig(2).group, 'walls')).toBe(2);
    const three = rig(3).group;
    expect(named(three, 'walls')).toBe(2);
    expect(named(three, 'tower')).toBe(1);
    expect(named(three, SAILS_NAME)).toBe(1);
  });

  it('draws a Big Town with everything in it, its windows and lamps lit at night', () => {
    const { group, brought } = rig(10);
    for (const [name, count] of [['walls', 4], ['timber', 4], ['head', 4], ['heads', 4], ['car-1', 1], ['car-2', 1], ['board', 1], ['tower', 1]] as const) {
      expect([name, named(group, name) >= count]).toEqual([name, true]);
    }
    const lit = new Set(collectGlow(group).map((part) => part.name));
    expect(lit).toContain('window');
    expect(lit).toContain('head');
    expect(named(group, 'window')).toBeGreaterThanOrEqual(4 * 4);
    expect(brought('station-1', 9)).toHaveLength(2);
    expect(brought('station-1', 4)).toHaveLength(4);
    expect(brought('station-2', 1)).toEqual([]);
    // Each pops up where it stands, not about the table's middle.
    for (const thing of brought('station-1', 5)) expect(Math.hypot(thing.position.x, thing.position.z)).toBeGreaterThan(1);
  });

  it('pops a new house on its own, then draws it with the rest', () => {
    const { group, brought, settle } = rig(10);
    const walls = named(group, 'walls');
    const copies = brought('station-1', 1);
    expect(copies).toHaveLength(1);
    const house = must(copies[0]);
    expect(house.parent).toBe(group);
    expect(named(group, 'walls')).toBe(walls);
    // Asked twice, the same copy.
    expect(brought('station-1', 1)[0]).toBe(house);
    settle();
    expect(house.parent).toBeNull();
    expect(named(group, 'walls')).toBe(walls);
    expect(crowdIn(group).has(house.name)).toBe(true);
  });

  it('pops a house with the bricks it has once it has joined, in the photographed look', () => {
    useRung('laptop');
    try {
      const { group, brought, settle } = rig(1);
      const block = must(group.getObjectByName('walls')) as InstancedMesh;
      const matrix = new Matrix4();
      block.getMatrixAt(0, matrix);
      const joined = new Vector3().setFromMatrixScale(matrix);
      const walls = must(must(brought('station-1', 1)[0]).getObjectByName('walls')) as Mesh;
      // The same brick, in the house's own colour.
      expect(walls.material).toBeInstanceOf(BoxSurfaceMaterial);
      expect(block.material).toBeInstanceOf(BoxSurfaceMaterial);
      // The surface measures the picture on the shape for a lone mesh, on the stretched shape in a crowd.
      expect(walls.scale.toArray()).toEqual([1, 1, 1]);
      walls.geometry.computeBoundingBox();
      const size = must(walls.geometry.boundingBox).getSize(new Vector3());
      for (const axis of ['x', 'y', 'z'] as const) expect(size[axis]).toBeCloseTo(joined[axis], 6);
      let freed = 0;
      walls.geometry.addEventListener('dispose', () => (freed += 1));
      settle();
      expect(freed).toBe(1);
    } finally {
      useRung('plain');
      freeStuff();
    }
  });

  it('gives its things ids no hand-planted house or tree has', () => {
    const ids = crowdIn(rig(10).group).ids();
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id.startsWith('town-')).toBe(true);
  });

  it('turns the sails with the time', () => {
    const town = rig(3);
    const sails = must(town.group.getObjectByName(SAILS_NAME));
    town.place(0);
    const at = sails.rotation.z;
    town.place(1);
    expect(sails.rotation.z).not.toBe(at);
  });

  it('frees its shapes and materials when the group is disposed', () => {
    const { group } = rig(10);
    const spies: ReturnType<typeof vi.spyOn>[] = [];
    group.traverse((o) => {
      if (o instanceof Mesh) spies.push(vi.spyOn(o.geometry, 'dispose'));
      // The figures' own instance buffers, beside their geometry.
      if (o instanceof InstancedMesh) spies.push(vi.spyOn(o, 'dispose'));
    });
    disposeTree(group);
    expect(spies.length).toBeGreaterThan(20);
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('popScale', () => {
  it('goes from nothing, a little past full, to 1', () => {
    expect(popScale(-1)).toBe(0);
    expect(popScale(0)).toBe(0);
    expect(popScale(POP_SECONDS * 0.7)).toBeGreaterThan(1);
    expect(popScale(POP_SECONDS)).toBe(1);
    expect(popScale(10)).toBe(1);
  });
});

/** Six stations along two lines of a wide table, each a Big Town. */
const wide: Layout = (() => {
  const cols = [3, 16, 29];
  const rows = [5, 17];
  const pieces = rows.flatMap((row) => cols.flatMap((col) => [0, 1, 2].map((n): TrackPiece => ({ id: `s-${col + n}-${row}`, kind: 'straight', col: col + n, row, rotation: 0 }))));
  const structures = rows.flatMap((row, r) =>
    cols.map((col, c) => ({ id: `station-${r * 3 + c + 1}`, kind: 'station' as const, name: `Mill ${r * 3 + c + 1}`, pieceIds: [0, 1, 2].map((n) => `s-${col + n}-${row}`), side: 'S' as const })),
  );
  return { version: 1, name: 'wide', board: { cols: 40, rows: 24 }, pieces, scenery: [], structures };
})();

describe('a town drawn together', () => {
  it('keeps every place and size it had when each thing was drawn alone', () => {
    const plans = stationsOf(wide).map((station) => planTown(wide, station, 10));
    const items = plans.flatMap((plan) => plan.items);
    const together = items.filter((item) => ['house', 'tree', 'fence', 'lamp'].includes(item.kind));
    expect(together.length).toBeGreaterThanOrEqual(50);
    const { group } = buildTown(plans);

    const expected: string[] = [];
    const at = (part: string, x: number, y: number, z: number, size: readonly number[] = [1, 1, 1]): void => {
      expected.push([part, x, y, z, ...size].map((v) => (typeof v === 'number' ? v.toFixed(4) : v)).join(' '));
    };
    for (const item of together) {
      /** A point `dx`, `dz` from the thing, turned as the thing is. */
      const turned = (yaw: number, dx: number, dz: number): [number, number] => [item.x + dx * Math.cos(yaw) + dz * Math.sin(yaw), item.z - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
      if (item.kind === 'house') {
        const width = (0.45 + 0.2 * hashUnit(item.id, 1)) * CELL_SIZE;
        const depth = (0.35 + 0.15 * hashUnit(item.id, 2)) * CELL_SIZE;
        const height = 0.25 + 0.2 * hashUnit(item.id, 3);
        at('walls', item.x, height / 2, item.z, [width, height, depth]);
        at('roof', item.x, height, item.z, [width + 0.04, 0.15 + 0.08 * hashUnit(item.id, 4), depth + 0.04]);
        for (const face of [1, -1]) {
          for (const side of [-1, 1]) {
            const [x, z] = turned(item.yaw, (side * width) / 4, face * (depth / 2 + 0.005));
            at('window', x, height * 0.45 + 0.045, z);
          }
        }
      } else if (item.kind === 'tree') {
        const scale = 0.7 + 0.6 * hashUnit(item.id, 1);
        const variant = Math.floor(hashUnit(item.id, 6) * 3);
        const trunk = ([0.18, 0.24, 0.25][variant] ?? 0) * scale;
        at('trunk', item.x, trunk / 2, item.z, [scale, trunk, scale]);
        if (variant === 1) at('ball', item.x, trunk + 0.22 * scale * 0.8, item.z, [0.22 * scale, 0.22 * scale, 0.22 * scale]);
        else if (variant === 2) {
          at('cone', item.x, trunk + 0.175 * scale, item.z, [0.16 * scale, 0.35 * scale, 0.16 * scale]);
          at('cone', item.x, trunk + 0.35 * scale * 0.6 + 0.15 * scale, item.z, [0.12 * scale, 0.3 * scale, 0.12 * scale]);
        } else at('cone', item.x, trunk + 0.275 * scale, item.z, [0.2 * scale, 0.55 * scale, 0.2 * scale]);
      } else if (item.kind === 'lamp') {
        at('stem', item.x, 0.15, item.z);
        at('head', item.x, 0.3175, item.z);
      } else {
        const fence: FurnitureItem = { id: item.id, kind: 'fence', col: item.col, row: item.row, side: item.side ?? 'N' };
        for (const post of fencePosts(fence)) at('timber', post.x, FENCE_HEIGHT / 2, post.z, [0.012, FENCE_HEIGHT, 0.012]);
        const { from, to } = fenceLine(fence);
        for (const share of [0.45, 0.85]) at('timber', (from.x + to.x) / 2, FENCE_HEIGHT * share, (from.z + to.z) / 2, [Math.hypot(to.x - from.x, to.z - from.z), 0.008, 0.006]);
      }
    }

    const drawn: string[] = [];
    const matrix = new Matrix4();
    for (const block of must(group.getObjectByName(TOWN_CROWD_NAME)).children as InstancedMesh[]) {
      for (let n = 0; n < block.count; n += 1) {
        block.getMatrixAt(n, matrix);
        const position = new Vector3().setFromMatrixPosition(matrix);
        const size = new Vector3().setFromMatrixScale(matrix);
        drawn.push([block.name, ...[position.x, position.y, position.z, size.x, size.y, size.z].map((v) => v.toFixed(4))].join(' '));
      }
    }
    expect(drawn.sort()).toEqual(expected.sort());

    // What stands on its own stands where its plan says, turned as it says.
    for (const item of items.filter((i) => !together.includes(i))) {
      const holder = must(group.getObjectByName(item.id));
      expect([holder.position.x, holder.position.y, holder.position.z, holder.rotation.y]).toEqual([item.x, 0, item.z, item.yaw]);
    }
  });
});
