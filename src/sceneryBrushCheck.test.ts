/**
 * The Scenery brush's manual check (manual-check/2026-12-13-scenery-brush), step by step and in its order, made in
 * code on the shipped map: the editor keys and the brush rows through `attachEditControls`' own render rules (in
 * `controls.test.ts`), the held stroke through the real `attachDrag` fed one square at a time, the see-through items
 * through `createSceneryGhost`, the red squares through `buildHighlights`, Undo through the history, and the six
 * buttons' size and pressed look from the shipped stylesheet. The stroke glue mirrors `startApp`'s `showBrush` /
 * `finishBrushDrag`, with the camera ray replaced by the square each event names. What only a real screen shows —
 * how the see-through trees read, how a thumb finds the buttons — is left for a person.
 */
import { readFileSync } from 'node:fs';
import type { Material, Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import type { Tool } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { editActionForKey } from './edit/keys';
import { type BrushMode, type BrushPreview, type BrushSize, brushFootprint, describeBrushPreview, extendBrush, previewBrush, sceneryBlock } from './edit/sceneryBrush';
import { goodsRun, sampleLayout } from './layouts/sample';
import { GHOST_OPACITY } from './render/ghost';
import { buildHighlights, hillLift, REFUSED_PREFIX } from './render/highlight';
import { crowdOf } from './render/crowd';
import { createSceneryGhost, SCENERY_GHOST_NAME } from './render/sceneryGhost';
import { buildWorld, rebuildEditable } from './render/world';
import type { Cell } from './track/geometry';
import { cellKey } from './track/pieces';
import type { Layout } from './track/types';

const css = readFileSync(new URL('../styles/controls.css', import.meta.url), 'utf8');

type Listener = (event: PointerEvent) => void;

/** The editor as `startApp` wires it for the brush, with each pointer event naming the square under it. */
function editor(start: Layout) {
  const world = buildWorld(start, { yardIds: [goodsRun.yardId] });
  const ghost = createSceneryGhost(world);
  const listeners = new Map<string, Listener[]>();
  const target: DragTarget = {
    addEventListener: (type, l) => listeners.set(type, [...(listeners.get(type) ?? []), l as Listener]),
    removeEventListener: (type, l) => listeners.set(type, (listeners.get(type) ?? []).filter((x) => x !== l)),
  };
  const s = {
    editing: false,
    tool: 'straight' as Tool,
    mode: 'tree' as BrushMode,
    size: 'medium' as BrushSize,
    draft: start,
    history: createHistory(start) as EditHistory,
    orbit: true,
    note: null as string | null,
    refused: [] as Cell[],
    brush: null as { start: Layout; centres: Cell[]; preview: BrushPreview } | null,
  };
  const show = (): void => {
    if (!s.brush) return;
    s.refused = [...s.brush.preview.refused];
    ghost.show(s.brush.preview, s.brush.start);
    s.note = describeBrushPreview(s.brush.preview, s.mode);
  };
  const finish = (how: DragEnd): void => {
    if (!s.brush) return;
    const { start: from, preview } = s.brush;
    s.brush = null;
    s.refused = [];
    s.orbit = true;
    const disturbed = ghost.drop();
    if (how === 'release' && preview.result !== from) {
      s.history = pushEdit(s.history, preview.result);
      s.draft = preview.result;
      rebuildEditable(world, s.draft);
      s.note = null;
      return;
    }
    s.note = how === 'release' ? describeBrushPreview(preview, s.mode) : null;
    if (disturbed) rebuildEditable(world, from, [disturbed]);
  };
  attachDrag(target, {
    grab(event) {
      const cell = (event as unknown as { cell?: Cell }).cell;
      if (!s.editing || s.brush || s.tool !== 'scenery' || !cell) return false;
      s.orbit = false;
      s.brush = { start: s.draft, centres: [cell], preview: previewBrush(s.draft, [cell], s.mode, s.size) };
      show();
      return true;
    },
    move(event) {
      const cell = (event as unknown as { cell?: Cell }).cell;
      if (!s.brush || !cell) return;
      const centres = extendBrush(s.brush.centres, cell);
      if (centres.length === s.brush.centres.length) return;
      s.brush = { start: s.brush.start, centres, preview: previewBrush(s.brush.start, centres, s.mode, s.size) };
      show();
    },
    end: finish,
  });
  const fire = (type: string, pointerId: number, cell?: Cell): void => {
    for (const l of listeners.get(type) ?? []) l({ type, pointerId, isPrimary: pointerId === 1, button: 0, pointerType: 'touch', cell } as unknown as PointerEvent);
  };
  const press = (key: string): void => {
    const action = editActionForKey({ key } as KeyboardEvent);
    if (action?.type === 'toggle') s.editing = !s.editing;
    else if (action?.type === 'tool') s.tool = action.tool;
  };
  const undoOnce = (): void => {
    s.history = undo(s.history);
    s.draft = s.history.present;
    rebuildEditable(world, s.draft);
  };
  /** A slow drag: one move per square along the way. */
  const slowDrag = (path: readonly Cell[], release = true): void => {
    fire('pointerdown', 1, path[0]);
    for (const cell of path.slice(1)) fire('pointermove', 1, cell);
    if (release) fire('pointerup', 1);
  };
  const solidIds = (): string[] => crowdOf(world.getObjectByName('scenery'))?.ids() ?? [];
  const ghostGroup = (): Object3D | undefined => world.getObjectByName(SCENERY_GHOST_NAME);
  const pads = (): string[] =>
    buildHighlights([], hillLift(s.draft), s.refused).children.map((c) => c.name).filter((n) => n.startsWith(REFUSED_PREFIX)).map((n) => n.slice(REFUSED_PREFIX.length));
  return { world, s, fire, press, undoOnce, slowDrag, solidIds, ghostGroup, pads };
}

const rowPath = (row: number, from: number, to: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: from + i, row }));

function materialsOf(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((node) => {
    const m = (node as Partial<Mesh>).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
}

/** A row beside the railway: a Medium stroke along it covers grass and some rails. */
function besideRailway(): Cell[] {
  for (let row = 2; row < sampleLayout.board.rows - 2; row++) {
    for (let col = 2; col + 6 < sampleLayout.board.cols - 2; col++) {
      const path = rowPath(row, col, col + 6);
      const preview = previewBrush(sampleLayout, path, 'tree', 'medium');
      const onRails = preview.refused.filter((c) => sceneryBlock(sampleLayout, c) === 'track').length;
      if (preview.planted.length >= 6 && onRails >= 1) return path;
    }
  }
  throw new Error('no row beside the railway');
}

/** A short row whose whole Large brush lies on free, empty grass in `layout`. */
function emptyPatch(layout: Layout): Cell[] {
  const held = new Set(layout.scenery.map((i) => cellKey(i.col, i.row)));
  for (let row = 2; row < layout.board.rows - 2; row++) {
    for (let col = 2; col + 2 < layout.board.cols - 2; col++) {
      const path = rowPath(row, col, col + 2);
      const all = path.flatMap((c) => brushFootprint(c, 'large', layout.board));
      if (all.length > 0 && all.every((c) => sceneryBlock(layout, c) === null && !held.has(cellKey(c.col, c.row)))) return path;
    }
  }
  throw new Error('no empty patch');
}

describe('the Scenery brush check, step by step', () => {
  it('steps 1–7: Edit layout, Scenery, trees beside the railway, buildings on a patch, Erase, Undo twice', () => {
    const app = editor(sampleLayout);
    // 1. Edit layout. 2. Scenery by its key, Trees and Medium chosen (the rows' pressed state is controls.test.ts').
    app.press('b');
    app.press('c');
    expect(app.s.editing).toBe(true);
    expect(app.s.tool).toBe('scenery');
    expect([app.s.mode, app.s.size]).toEqual(['tree', 'medium']);

    // 3. A slow drag over the grass beside the railway: see-through trees on about half the free squares, none on rails,
    //    red squares on the rails, a count under the tools.
    const path = besideRailway();
    const solidBefore = app.solidIds();
    app.slowDrag(path, false);
    const preview = app.s.brush?.preview as BrushPreview;
    const ghost = app.ghostGroup() as Object3D;
    expect(ghost.children.map((c) => c.name)).toEqual(preview.planted.map((p) => p.id));
    for (const m of materialsOf(ghost)) {
      expect(m.transparent).toBe(true);
      expect(m.opacity).toBe(GHOST_OPACITY);
    }
    const held = new Set(sampleLayout.scenery.map((i) => cellKey(i.col, i.row)));
    const free = preview.covered.filter((c) => sceneryBlock(sampleLayout, c) === null && !held.has(cellKey(c.col, c.row)));
    const share = preview.planted.length / free.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.75);
    const rails = new Set(sampleLayout.pieces.map((p) => cellKey(p.col, p.row)));
    for (const tree of preview.planted) expect(rails.has(cellKey(tree.col, tree.row))).toBe(false);
    expect(app.pads().some((k) => rails.has(k))).toBe(true);
    expect(app.s.note).toMatch(new RegExp(`^Planting ${preview.planted.length} trees`));
    expect(app.solidIds()).toEqual(solidBefore);

    // 4. Let go: exactly those trees turn solid.
    app.fire('pointerup', 1);
    expect(app.ghostGroup()).toBeUndefined();
    expect(app.pads()).toEqual([]);
    expect(app.solidIds().filter((id) => !solidBefore.includes(id)).sort()).toEqual(preview.planted.map((p) => p.id).sort());
    const afterTrees = app.s.draft;

    // 5. Buildings + Large over an empty patch: houses show see-through, solid on release.
    app.s.mode = 'building';
    app.s.size = 'large';
    const patch = emptyPatch(afterTrees);
    app.slowDrag(patch, false);
    const houses = (app.s.brush?.preview as BrushPreview).planted;
    expect(houses.length).toBeGreaterThan(0);
    expect(houses.every((h) => h.kind === 'building')).toBe(true);
    expect(app.ghostGroup()?.children.map((c) => c.name)).toEqual(houses.map((h) => h.id));
    for (const h of houses) expect(app.solidIds()).not.toContain(h.id);
    app.fire('pointerup', 1);
    for (const h of houses) expect(app.solidIds()).toContain(h.id);
    expect(app.ghostGroup()).toBeUndefined();
    const afterHouses = app.s.draft;

    // 6. Erase over the houses: gone on release, the track stays.
    app.s.mode = 'erase';
    app.slowDrag(patch);
    for (const h of houses) {
      expect(app.solidIds()).not.toContain(h.id);
      expect(app.s.draft.scenery.some((i) => i.id === h.id)).toBe(false);
    }
    expect(app.s.draft.pieces).toBe(afterHouses.pieces);
    expect(app.ghostGroup()).toBeUndefined();

    // 7. Undo twice: the houses back, then the trees back to before.
    app.undoOnce();
    expect(app.s.draft).toBe(afterHouses);
    for (const h of houses) expect(app.solidIds()).toContain(h.id);
    app.undoOnce();
    expect(app.s.draft).toBe(afterTrees);
    expect(app.solidIds().sort()).toEqual(afterTrees.scenery.map((i) => i.id).sort());
    // And once more the table is as it opened.
    app.undoOnce();
    expect(app.s.draft).toBe(sampleLayout);
    expect(app.solidIds().sort()).toEqual(solidBefore.slice().sort());
  });

  it('step 8: one finger paints with the view held still; a second finger throws the stroke away', () => {
    const app = editor(sampleLayout);
    app.press('b');
    app.press('c');
    const path = besideRailway();
    app.slowDrag(path.slice(0, 4), false);
    expect(app.s.orbit).toBe(false);
    expect(app.ghostGroup()).toBeDefined();
    app.fire('pointerdown', 2, path[5]);
    expect(app.s.brush).toBeNull();
    expect(app.s.orbit).toBe(true);
    expect(app.ghostGroup()).toBeUndefined();
    app.fire('pointermove', 1, path[6]);
    app.fire('pointerup', 1);
    app.fire('pointerup', 2);
    expect(app.s.draft).toBe(sampleLayout);
    expect(app.s.history.past).toHaveLength(0);
  });

  it('step 9: the six brush buttons are at least 3rem square and the pressed one is lit, weighted and bordered', () => {
    const block = css.slice(0, css.indexOf('min-height: 3rem;', css.indexOf('#edit #edit-brush-tree')));
    const selectors = block.slice(block.lastIndexOf('}') + 1);
    for (const id of ['tree', 'building', 'erase', 'small', 'medium', 'large']) expect(selectors).toContain(`#edit #edit-brush-${id}`);
    expect(css).toMatch(/min-height: 3rem;\s*min-width: 3rem;/);
    const pressed = css.slice(css.indexOf('button[aria-pressed="true"] {'), css.indexOf('}', css.indexOf('button[aria-pressed="true"] {')));
    expect(pressed).toMatch(/background: var\(--lit-bg\)/);
    expect(pressed).toMatch(/font-weight: 600/);
    expect(pressed).toMatch(/border-color/);
  });
});
