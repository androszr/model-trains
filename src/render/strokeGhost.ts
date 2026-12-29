import type { Group } from 'three';
import type { Layer } from '../edit/edit';
import type { StrokePreview } from '../edit/strokePreview';
import { buildGhost } from './ghost';
import { disposeTree, type EditablePart, rebuildEditable } from './world';

/**
 * What a held Paint stroke does to the drawn world, kept in one place so the app and its tests run the
 * same code: the see-through pieces on top, the replaced pieces taken out of the solid part under them
 * (only when that set changes), and the track layer's buffer beams hidden while the stroke is held.
 */
export interface StrokeGhost {
  /** Draws the stroke as the preview says, replacing whatever the last call drew. */
  show(preview: StrokePreview, layer: Layer): void;
  /**
   * Takes the see-through pieces away. Returns the solid part the stroke disturbed — to be rebuilt
   * from the draft when nothing else redraws it — or `null` when the solid drawing is as it was.
   */
  drop(): EditablePart | null;
}

export function createStrokeGhost(world: Group): StrokeGhost {
  let ghost: Group | null = null;
  let replacedKey = '';
  let disturbed: EditablePart | null = null;
  const removeGhost = (): void => {
    if (!ghost) return;
    world.remove(ghost);
    disposeTree(ghost);
    ghost = null;
  };
  return {
    show(preview, layer) {
      const part: EditablePart = layer === 'track' ? 'track' : 'road';
      const key = preview.replaced.join('|');
      if (key !== replacedKey) {
        rebuildEditable(world, preview.under, [part]);
        replacedKey = key;
        disturbed = part;
      }
      if (layer === 'track') {
        // The ghost line runs straight through the beam at the loose end it extends from.
        const beams = world.getObjectByName('track')?.getObjectByName('buffer-stops');
        if (beams) {
          beams.visible = false;
          disturbed = part;
        }
      }
      removeGhost();
      ghost = buildGhost(preview.ghost, preview.result.layout);
      world.add(ghost);
    },
    drop() {
      removeGhost();
      const part = disturbed;
      disturbed = null;
      replacedKey = '';
      return part;
    },
  };
}
