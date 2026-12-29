import type { Group, Material, Mesh, Object3D } from 'three';
import type { BrushPreview } from '../edit/sceneryBrush';
import type { Layout, SceneryItem } from '../track/types';
import { GHOST_OPACITY } from './ghost';
import { asGuide } from './look/guide';
import { buildSceneryHolders } from './scenery';
import { disposeTree, type EditablePart, rebuildEditable } from './world';

/** The name of the see-through scenery group; the real one is `scenery`, never this. */
export const SCENERY_GHOST_NAME = 'scenery-ghost';

/**
 * The items drawn by `buildSceneryHolders` (so a ghost tree is exactly the tree that will be built) but see-through at
 * `GHOST_OPACITY`, casting no shadow and not writing depth. Every build makes its own materials.
 */
export function buildSceneryGhost(items: readonly SceneryItem[]): Group {
  const group = buildSceneryHolders(items);
  group.name = SCENERY_GHOST_NAME;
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

/** What a held scenery brush does to the drawn world: the see-through items, and in Erase the solid items taken out. */
export interface SceneryGhost {
  /** Draws the stroke as the preview says; a longer list than the last only adds the new items. */
  show(preview: BrushPreview, start: Layout): void;
  /** Takes the see-through group away; returns `'scenery'` when the solid scenery was disturbed (rebuild it), else `null`. */
  drop(): EditablePart | null;
}

export function createSceneryGhost(world: Group): SceneryGhost {
  let ghost: Group | null = null;
  let drawn: string[] = [];
  let removedKey = '';
  let disturbed = false;
  const removeGhost = (): void => {
    if (!ghost) return;
    world.remove(ghost);
    disposeTree(ghost);
    ghost = null;
    drawn = [];
  };
  return {
    show(preview, start) {
      const erasing = preview.removed.length > 0;
      const items = erasing ? preview.removed : preview.planted;
      if (erasing) {
        const key = preview.removed.map((item) => item.id).join('|');
        if (key !== removedKey) {
          const gone = new Set(preview.removed.map((item) => item.id));
          rebuildEditable(world, { ...start, scenery: start.scenery.filter((item) => !gone.has(item.id)) }, ['scenery']);
          removedKey = key;
          disturbed = true;
        }
      }
      const grows = ghost !== null && drawn.length <= items.length && drawn.every((id, i) => items[i]?.id === id);
      if (ghost && grows) {
        const fresh = items.slice(drawn.length);
        if (fresh.length > 0) {
          const more = buildSceneryGhost(fresh);
          for (const holder of [...more.children]) ghost.add(holder);
          drawn = items.map((item) => item.id);
        }
        return;
      }
      removeGhost();
      if (items.length === 0) return;
      ghost = buildSceneryGhost(items);
      drawn = items.map((item) => item.id);
      world.add(ghost);
    },
    drop() {
      removeGhost();
      const was = disturbed;
      disturbed = false;
      removedKey = '';
      return was ? 'scenery' : null;
    },
  };
}
