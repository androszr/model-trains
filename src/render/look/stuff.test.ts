import { afterEach, describe, expect, it } from 'vitest';
import { Group, Mesh, MeshStandardMaterial } from 'three';
import { sampleLayout } from '../../layouts/sample';
import { PALETTE } from '../palette';
import { setHillSeeThrough } from '../hill';
import { buildGhost } from '../ghost';
import { buildSceneryGhost } from '../sceneryGhost';
import { buildWorld, disposeTree, rebuildAll } from '../world';
import { BoxSurfaceMaterial } from './boxSurface';
import { flatCopy, freeStuff, isShared, restuff, stuff, stuffTextureCount, useRung } from './stuff';

afterEach(() => {
  freeStuff();
  useRung('plain');
});

const meshes = (root: Group, name: string): Mesh[] => {
  const found: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh && node.name === name) found.push(node);
  });
  return found;
};
const worn = (root: Group, name: string): MeshStandardMaterial => meshes(root, name)[0]?.material as MeshStandardMaterial;

/** How often `material` was freed from here on. */
const freed = (material: MeshStandardMaterial): { times: number } => {
  const count = { times: 0 };
  material.addEventListener('dispose', () => (count.times += 1));
  return count;
};

describe('stuff', () => {
  it('gives the same material for the same name, colour and rung', () => {
    const grass = stuff('grass', PALETTE.grass);
    expect(stuff('grass', PALETTE.grass)).toBe(grass);
    expect(stuff('brick', PALETTE.wall)).not.toBe(stuff('brick', PALETTE.stationWall));
    useRung('laptop');
    expect(stuff('grass', PALETTE.grass)).not.toBe(grass);
  });

  it('has a flat twin with the colour and roughness of before', () => {
    for (const [name, colour, roughness] of [['grass', PALETTE.grass, 1], ['ballast', PALETTE.ballast, 1], ['brick', PALETTE.wall, 0.9], ['concrete', PALETTE.platformStone, 1]] as const) {
      const flat = stuff(name, colour, { roughness });
      expect(flat).not.toBeInstanceOf(BoxSurfaceMaterial);
      expect([flat.color.getHex(), flat.roughness, flat.metalness, flat.map]).toEqual([colour, roughness, 0, null]);
    }
  });

  it('dresses the other rungs in a surface of the same colour, which a copy keeps and a flat copy drops', () => {
    useRung('full');
    const brick = stuff('brick', PALETTE.wall) as BoxSurfaceMaterial;
    expect(brick).toBeInstanceOf(BoxSurfaceMaterial);
    expect(brick.color.getHex()).toBe(PALETTE.wall);
    const faded = brick.clone();
    expect(faded.surface).toBe(brick.surface);
    expect(isShared(faded)).toBe(false);
    expect(flatCopy(brick)).not.toBeInstanceOf(BoxSurfaceMaterial);
  });

  it('lays grass and ballast from the table centre, which growing does not move, and brick on the house', () => {
    useRung('laptop');
    const from = (name: 'grass' | 'ballast' | 'brick'): string => (stuff(name, PALETTE.grass) as BoxSurfaceMaterial).lay.from;
    expect([from('grass'), from('ballast'), from('brick')]).toEqual(['world', 'world', 'local']);
  });

  it('keeps what it shares through ten rebuilds, with the same count of pictures', () => {
    useRung('laptop');
    const world = buildWorld(sampleLayout);
    const grass = worn(world, 'grass');
    const stone = worn(world, 'platform');
    const counts = [freed(grass), freed(stone)];
    const pictures = stuffTextureCount();
    expect(pictures).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) rebuildAll(world, sampleLayout);
    expect(stuffTextureCount()).toBe(pictures);
    expect(worn(world, 'platform')).toBe(stone);
    disposeTree(world);
    expect(counts.map((c) => c.times)).toEqual([0, 0]);
    freeStuff();
    expect(counts.map((c) => c.times)).toEqual([1, 1]);
    expect(stuffTextureCount()).toBe(0);
  });

  it('is copied by the ghosts, which fade, and by a station seen through', () => {
    useRung('laptop');
    const world = buildWorld(sampleLayout);
    const ballast = worn(world, 'ballast');
    const wall = worn(world, 'walls');
    const ghost = buildGhost(sampleLayout);
    const planted = buildSceneryGhost(sampleLayout.scenery);
    for (const material of [worn(ghost, 'ballast'), worn(planted, 'walls')]) {
      expect(isShared(material)).toBe(false);
      expect([material.transparent, material.toneMapped]).toEqual([true, false]);
    }
    const stations = world.getObjectByName('stations') as Group;
    setHillSeeThrough(stations, true);
    expect([ballast.transparent, wall.transparent]).toEqual([false, false]);
    expect(worn(stations, 'walls').opacity).toBeLessThan(1);
    setHillSeeThrough(stations, false);
    expect(worn(stations, 'walls').transparent).toBe(false);
  });

  it('moves a whole table to a plainer rung, parts seen through included', () => {
    useRung('laptop');
    const world = buildWorld(sampleLayout);
    const stations = world.getObjectByName('stations') as Group;
    setHillSeeThrough(stations, true);
    useRung('plain');
    restuff(world);
    setHillSeeThrough(stations, false);
    for (const name of ['grass', 'ballast', 'walls', 'platform']) expect(worn(world, name), name).not.toBeInstanceOf(BoxSurfaceMaterial);
  });
});
