import type { Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { HoverMark, HoverPreview } from '../edit/hoverPreview';
import { makeLayout } from '../track/testLayouts';
import type { Layout, SceneryItem } from '../track/types';
import { GHOST_NAME } from './ghost';
import { HOVER_NAME, HOVER_OUTLINE_PREFIX, HOVER_PAD_PREFIX, buildHoverPreview } from './hoverPreview';
import { PALETTE } from './palette';
import { SCENERY_GHOST_NAME } from './sceneryGhost';

const draft = makeLayout([], 8, 6);
const preview = (mark: HoverMark, extra: Partial<HoverPreview> = {}): HoverPreview => ({ cell: { col: 2, row: 2 }, mark, ghost: null, planted: [], marked: [], note: null, ...extra });
const pads = (group: ReturnType<typeof buildHoverPreview>): Mesh[] => group.children.filter((c): c is Mesh => c.name.startsWith(HOVER_PAD_PREFIX));
const colour = (mesh: Mesh): number => (mesh.material as MeshBasicMaterial).color.getHex();

describe('buildHoverPreview', () => {
  it('names the group and colours the pad by mark', () => {
    const wanted: [HoverMark, number][] = [['act', PALETTE.hoverAct], ['refused', PALETTE.problem]];
    for (const [mark, hex] of wanted) {
      const group = buildHoverPreview(preview(mark), draft);
      expect(group.name).toBe(HOVER_NAME);
      expect(pads(group)).toHaveLength(1);
      expect(colour(pads(group)[0] as Mesh)).toBe(hex);
    }
  });

  it('draws one pad per marked square too', () => {
    const group = buildHoverPreview(preview('act', { marked: [{ col: 3, row: 2 }, { col: 4, row: 2 }] }), draft);
    expect(pads(group)).toHaveLength(3);
  });

  it('draws only a thin outline for idle', () => {
    const group = buildHoverPreview(preview('idle'), draft);
    expect(pads(group)).toHaveLength(0);
    expect(group.children.filter((c) => c.name.startsWith(HOVER_OUTLINE_PREFIX))).toHaveLength(4);
  });

  it('has a ghost child only when there is a ghost and a scenery ghost only when something is planted', () => {
    const plain = buildHoverPreview(preview('act'), draft);
    expect(plain.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(plain.getObjectByName(SCENERY_GHOST_NAME)).toBeUndefined();
    const ghost: Layout = { ...draft, pieces: [{ id: 's-1', kind: 'straight', col: 2, row: 2, rotation: 0 }] };
    const tree: SceneryItem = { id: 'tree-1', kind: 'tree', col: 2, row: 2 };
    const full = buildHoverPreview(preview('act', { ghost, planted: [tree] }), draft);
    expect(full.getObjectByName(GHOST_NAME)).toBeDefined();
    expect(full.getObjectByName(SCENERY_GHOST_NAME)).toBeDefined();
  });
});
