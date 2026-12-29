import type { Group, Material, Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { previewBrush } from '../edit/sceneryBrush';
import { makeLayout } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { crowdOf } from './crowd';
import { GHOST_OPACITY } from './ghost';
import { buildSceneryGhost, createSceneryGhost, SCENERY_GHOST_NAME } from './sceneryGhost';
import { buildWorld } from './world';

const start = (): Layout => makeLayout([], 20, 20, [{ id: 'tree-1', kind: 'tree', col: 2, row: 2 }, { id: 'building-1', kind: 'building', col: 3, row: 2 }]);
const row = (n: number, r = 8) => Array.from({ length: n }, (_, i) => ({ col: 4 + i, row: r }));
const names = (group: Object3D | undefined): string[] => (group?.children ?? []).map((c) => c.name);
/** What stands in the solid scenery, by id. */
const solidIds = (world: Object3D): string[] => crowdOf(world.getObjectByName('scenery'))?.ids() ?? [];

describe('buildSceneryGhost', () => {
  it('names the group, holds one holder per item by id, and every mesh is see-through, depth-free and shadow-free', () => {
    const preview = previewBrush(start(), row(3), 'building', 'small');
    const ghost = buildSceneryGhost(preview.planted);
    expect(ghost.name).toBe(SCENERY_GHOST_NAME);
    expect(names(ghost)).toEqual(preview.planted.map((p) => p.id));
    let meshes = 0;
    ghost.traverse((node) => {
      const mesh = node as Partial<Mesh>;
      if (!mesh.material) return;
      meshes++;
      expect(node.castShadow).toBe(false);
      expect(node.receiveShadow).toBe(false);
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const material: Material = m;
        expect(material.transparent).toBe(true);
        expect(material.opacity).toBe(GHOST_OPACITY);
        expect(material.depthWrite).toBe(false);
      }
    });
    expect(meshes).toBeGreaterThan(0);
  });

  it('draws only the items it is given, not the layout\'s own scenery', () => {
    const ghost = buildSceneryGhost([{ id: 'tree-9', kind: 'tree', col: 1, row: 1 }]);
    expect(names(ghost)).toEqual(['tree-9']);
  });
});

describe('createSceneryGhost', () => {
  it('a longer planted list keeps the first holders (same objects) and adds the new ones', () => {
    const world = buildWorld(start());
    const ghost = createSceneryGhost(world);
    ghost.show(previewBrush(start(), row(2), 'tree', 'small'), start());
    const first = world.getObjectByName(SCENERY_GHOST_NAME) as Group;
    const kept = [...first.children];
    ghost.show(previewBrush(start(), row(4), 'tree', 'small'), start());
    const again = world.getObjectByName(SCENERY_GHOST_NAME) as Group;
    expect(again).toBe(first);
    expect(again.children).toHaveLength(4);
    expect(again.children.slice(0, 2)).toEqual(kept);
    expect(again.children[0]).toBe(kept[0]);
    ghost.drop();
  });

  it('an unrelated list rebuilds the ghost', () => {
    const world = buildWorld(start());
    const ghost = createSceneryGhost(world);
    ghost.show(previewBrush(start(), row(3), 'tree', 'small'), start());
    const first = world.getObjectByName(SCENERY_GHOST_NAME);
    ghost.show(previewBrush(start(), row(2, 12), 'tree', 'small'), start());
    const second = world.getObjectByName(SCENERY_GHOST_NAME);
    expect(second).not.toBe(first);
    expect(world.children.filter((c) => c.name === SCENERY_GHOST_NAME)).toHaveLength(1);
    expect(names(second)).toHaveLength(2);
    ghost.drop();
  });

  it('plant mode: the solid scenery is untouched, drop returns null and leaves no ghost', () => {
    const world = buildWorld(start());
    const solid = world.getObjectByName('scenery');
    const ghost = createSceneryGhost(world);
    ghost.show(previewBrush(start(), row(3), 'tree', 'small'), start());
    expect(world.getObjectByName('scenery')).toBe(solid);
    expect(ghost.drop()).toBeNull();
    expect(world.getObjectByName(SCENERY_GHOST_NAME)).toBeUndefined();
  });

  it('erase mode takes the removed items out of the solid scenery, and drop returns scenery', () => {
    const world = buildWorld(start());
    const ghost = createSceneryGhost(world);
    const preview = previewBrush(start(), [{ col: 2, row: 2 }], 'erase', 'medium');
    expect(preview.removed).toHaveLength(2);
    expect(solidIds(world)).toEqual(['tree-1', 'building-1']);
    ghost.show(preview, start());
    expect(solidIds(world)).toEqual([]);
    expect(names(world.getObjectByName(SCENERY_GHOST_NAME))).toEqual(['tree-1', 'building-1']);
    expect(ghost.drop()).toBe('scenery');
    expect(world.getObjectByName(SCENERY_GHOST_NAME)).toBeUndefined();
    // A second drop has nothing left to report.
    expect(ghost.drop()).toBeNull();
  });

  it('a stroke that shows nothing draws no group', () => {
    const world = buildWorld(start());
    const ghost = createSceneryGhost(world);
    ghost.show(previewBrush(start(), [{ col: 15, row: 15 }], 'erase', 'small'), start());
    expect(world.getObjectByName(SCENERY_GHOST_NAME)).toBeUndefined();
    expect(ghost.drop()).toBeNull();
  });
});
