import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { must } from '../track/testLayouts';
import { BLOCK_SQUARES, createCrowd, type Crowd, type CrowdParts, type Thing } from './crowd';
import { collectGlow } from './daylight';
import { PALETTE } from './palette';
import { disposeTree } from './world';

const PARTS: CrowdParts = {
  body: { coloured: true, geometry: () => new BoxGeometry(1, 1, 1), material: (color) => new MeshStandardMaterial({ color }) },
  lamp: { geometry: () => new BoxGeometry(1, 1, 1), material: () => new MeshStandardMaterial(), glow: { day: 0, dusk: 1 } },
};
const thing = (x: number, z: number, lamps = 1, colour: number = PALETTE.wall): Thing => ({
  place: { x, y: 0, z, yaw: 0 },
  pieces: [
    { name: 'body', part: 'body', at: [0, 0.5, 0], colour },
    ...Array.from({ length: lamps }, (_, n) => ({ name: `lamp-${n + 1}`, part: 'lamp', at: [n + 1, 0, 0] as [number, number, number] })),
  ],
});

const blocks = (crowd: Crowd): InstancedMesh[] => crowd.group.children as InstancedMesh[];

/** Every instance drawn, as `part x z colour`, in no order. */
function drawn(crowd: Crowd): string[] {
  const at = new Vector3();
  const matrix = new Matrix4();
  return blocks(crowd)
    .flatMap((mesh) =>
      Array.from({ length: mesh.count }, (_, n) => {
        mesh.getMatrixAt(n, matrix);
        at.setFromMatrixPosition(matrix);
        const colour = mesh.instanceColor ? [...mesh.instanceColor.array.slice(n * 3, n * 3 + 3)].map((c) => c.toFixed(3)).join(',') : '';
        return `${mesh.name} ${at.x.toFixed(3)} ${at.z.toFixed(3)} ${colour}`;
      }),
    )
    .sort();
}

/** What a crowd holding exactly these, added one by one, draws. */
function fresh(things: ReadonlyMap<string, Thing>): string[] {
  const crowd = createCrowd(PARTS);
  for (const [id, of] of things) crowd.add(id, of);
  return drawn(crowd);
}

describe('createCrowd', () => {
  it('draws each part once for a block of squares, and finds things by id', () => {
    const crowd = createCrowd(PARTS);
    crowd.add('a', thing(1, 1));
    crowd.add('b', thing(2, 2));
    crowd.add('c', thing(1 + BLOCK_SQUARES, 1));
    expect(blocks(crowd).map((mesh) => [mesh.name, mesh.count]).sort()).toEqual([['body', 1], ['body', 2], ['lamp', 1], ['lamp', 2]]);
    expect(crowd.ids()).toEqual(['a', 'b', 'c']);
    expect([crowd.has('b'), crowd.has('z')]).toEqual([true, false]);
    expect(crowd.objectOf('z')).toBeNull();
    expect(must(crowd.objectOf('b')).position.toArray()).toEqual([2, 0, 2]);
  });

  it('removes, hides, shows and moves one thing, leaving the others where they are', () => {
    const crowd = createCrowd(PARTS);
    const things = new Map([['a', thing(1, 1, 4)], ['b', thing(2, 2, 4, PALETTE.roof)], ['c', thing(3, 3, 4)]]);
    for (const [id, of] of things) crowd.add(id, of);
    crowd.remove('a');
    things.delete('a');
    expect(drawn(crowd)).toEqual(fresh(things));
    crowd.hide('b', true);
    expect(drawn(crowd)).toEqual(fresh(new Map([['c', must(things.get('c'))]])));
    expect(crowd.has('b')).toBe(true);
    crowd.hide('b', false);
    expect(drawn(crowd)).toEqual(fresh(things));
    crowd.place('c', { x: 20, y: 0, z: 1, yaw: 0 });
    things.set('c', thing(20, 1, 4));
    expect(drawn(crowd)).toEqual(fresh(things));
  });

  it('keeps each block bounds up to date after a change', () => {
    const crowd = createCrowd(PARTS);
    crowd.add('a', thing(1, 1, 0));
    const [mesh] = blocks(crowd);
    must(mesh).computeBoundingSphere();
    crowd.add('b', thing(7, 7, 0));
    expect(mesh?.boundingSphere).toBeNull();
  });

  it('matches a plain list through 500 random changes', () => {
    const crowd = createCrowd(PARTS);
    const things = new Map<string, Thing>();
    const hidden = new Set<string>();
    let seed = 7;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    const some = (): Thing => thing(next(30), next(20), next(5), [PALETTE.wall, PALETTE.roof, PALETTE.foliage][next(3)]);
    for (let step = 1; step <= 500; step += 1) {
      const id = `t-${next(60)}`;
      const what = next(5);
      if (what === 0) {
        crowd.remove(id);
        things.delete(id);
        hidden.delete(id);
      } else if (what === 1 && things.has(id)) {
        const on = next(2) === 0;
        crowd.hide(id, on);
        if (on) hidden.add(id);
        else hidden.delete(id);
      } else if (what === 2 && things.has(id)) {
        const place = { x: next(30), y: 0, z: next(20), yaw: 0 };
        crowd.place(id, place);
        things.set(id, { ...must(things.get(id)), place });
      } else {
        const made = some();
        crowd.add(id, made);
        things.set(id, made);
        hidden.delete(id);
      }
      if (step % 25 === 0) {
        expect(drawn(crowd)).toEqual(fresh(new Map([...things].filter(([key]) => !hidden.has(key)))));
        expect(crowd.ids().sort()).toEqual([...things.keys()].sort());
        for (const mesh of blocks(crowd)) expect(mesh.count).toBeGreaterThan(0);
      }
    }
  });

  it('frees an emptied block once, and a grown one once', () => {
    const freed = vi.spyOn(InstancedMesh.prototype, 'dispose');
    try {
      const crowd = createCrowd(PARTS);
      for (let n = 0; n < 9; n += 1) crowd.add(`a${n}`, thing(1, 1, 0));
      expect(freed).toHaveBeenCalledTimes(1);
      const [mesh] = blocks(crowd);
      let geometry = 0;
      must(mesh).geometry.addEventListener('dispose', () => (geometry += 1));
      for (let n = 0; n < 9; n += 1) crowd.remove(`a${n}`);
      expect(blocks(crowd)).toEqual([]);
      expect(freed).toHaveBeenCalledTimes(2);
      expect(geometry).toBe(1);
      disposeTree(crowd.group);
      expect(freed).toHaveBeenCalledTimes(2);
    } finally {
      freed.mockRestore();
    }
  });

  it('brings itself into line, asking only for what is new or changed', () => {
    const crowd = createCrowd(PARTS);
    const make = vi.fn((x: number) => thing(x, 1));
    const wanted = (list: [string, number][]) => list.map(([id, x]) => ({ id, key: `${x}`, make: () => make(x) }));
    crowd.sync(wanted([['a', 1], ['b', 2]]));
    crowd.sync(wanted([['a', 1], ['b', 2], ['c', 3]]));
    expect(make).toHaveBeenCalledTimes(3);
    crowd.sync(wanted([['a', 4], ['c', 3]]));
    expect(make).toHaveBeenCalledTimes(4);
    expect(crowd.ids().sort()).toEqual(['a', 'c']);
  });

  it('lights a glowing part in every block, and a copy of a thing with it', () => {
    const crowd = createCrowd(PARTS);
    crowd.add('a', thing(1, 1));
    crowd.add('b', thing(30, 1));
    const lit = collectGlow(crowd.group);
    expect(lit.map((part) => part.name)).toEqual(['lamp', 'lamp']);
    const copy = must(crowd.objectOf('a'));
    const lamp = must(collectGlow(copy)[0]) as InstancedMesh;
    expect(lamp.material).toBe((lit[0] as InstancedMesh).material);
    const body = must(copy.getObjectByName('body')) as InstancedMesh;
    let freedBody = 0;
    (body.material as MeshStandardMaterial).addEventListener('dispose', () => (freedBody += 1));
    let freedLamp = 0;
    (lamp.material as MeshStandardMaterial).addEventListener('dispose', () => (freedLamp += 1));
    crowd.release(copy);
    expect([freedBody, freedLamp]).toEqual([1, 0]);
  });
});
