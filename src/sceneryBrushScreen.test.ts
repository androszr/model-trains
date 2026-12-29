/**
 * The Scenery brush's success criterion, made in code on the shipped map the app opens with. The press and the
 * brush's later squares are the same `pickCell` / `pickBoardPoint` raycasts the canvas runs, through a camera
 * straight above a chosen square; the drag goes through the real `attachDrag` listener with the page's grab / move /
 * end rules (grab only with Scenery chosen and on the table, the stroke worked out again from the press-start layout,
 * the see-through scenery through `createSceneryGhost`, the red squares through `buildHighlights`, one undo step on
 * release, a second finger, a broken-off press or Escape changes nothing), and the save goes through `saveLayout` and
 * `loadSavedLayout` over an in-memory store. What it cannot make (a real mouse or finger, how the see-through trees
 * read on the drawn table) is left for a person.
 */
import { type Object3D, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { loadSavedLayout, saveLayout, SAVED_LAYOUT_KEY } from './drive/layoutStore';
import type { StorageLike } from './drive/remembered';
import { clampedCellAt } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { checkLayout, type Tool } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { type BrushMode, type BrushPreview, type BrushSize, describeBrushPreview, extendBrush, previewBrush, sceneryBlock } from './edit/sceneryBrush';
import { goodsRun, sampleLayout } from './layouts/sample';
import { buildHighlights, hillLift, REFUSED_PREFIX } from './render/highlight';
import { pickBoardPoint, pickCell } from './render/pick';
import { crowdOf } from './render/crowd';
import { createSceneryGhost, SCENERY_GHOST_NAME } from './render/sceneryGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { cellKey } from './track/pieces';
import { forecourtCells, stationCells, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const yardIds = [goodsRun.yardId];

/** A camera straight above board square (col, row), looking down: the pointer at NDC (0, 0) is on that square. */
function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** The editor as the page holds it on the shipped map with the brush chosen: the world, the history, the pick, the real drag listener. */
function editor(tool: Tool = 'scenery', mode: BrushMode = 'tree', size: BrushSize = 'medium', from: Layout = sampleLayout) {
  const world = buildWorld(from, { yardIds });
  const ghost = createSceneryGhost(world);
  const s = {
    history: createHistory(from) as EditHistory,
    draft: from,
    tool,
    mode,
    size,
    orbit: true,
    note: null as string | null,
    changed: false,
    refused: [] as Cell[],
    brush: null as { start: Layout; centres: Cell[]; preview: BrushPreview } | null,
  };
  let camera = above(from, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const show = (): void => {
    if (!s.brush) return;
    s.refused = [...s.brush.preview.refused];
    ghost.show(s.brush.preview, s.brush.start);
    s.note = describeBrushPreview(s.brush.preview, s.mode);
  };
  const finish = (how: DragEnd): void => {
    if (!s.brush) return;
    const { start, preview } = s.brush;
    s.brush = null;
    s.refused = [];
    s.orbit = true;
    const disturbed = ghost.drop();
    if (how === 'release' && preview.result !== start) {
      s.changed = true;
      s.history = pushEdit(s.history, preview.result);
      s.draft = preview.result;
      rebuildEditable(world, s.draft, ['scenery']);
      s.note = null;
      return;
    }
    s.note = how === 'release' ? describeBrushPreview(preview, s.mode) : null;
    if (disturbed) rebuildEditable(world, start, [disturbed]);
  };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  attachDrag(target, {
    grab() {
      if (s.brush || s.tool !== 'scenery') return false;
      const press = pickCell(camera, ndc, s.draft, world.position);
      if (!press) return false;
      s.orbit = false;
      s.brush = { start: s.draft, centres: [press], preview: previewBrush(s.draft, [press], s.mode, s.size) };
      show();
      return true;
    },
    move() {
      if (!s.brush) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const cell = point ? clampedCellAt(point, s.draft.board) : null;
      if (!cell) return;
      const centres = extendBrush(s.brush.centres, cell);
      if (centres.length === s.brush.centres.length) return;
      s.brush = { start: s.brush.start, centres, preview: previewBrush(s.brush.start, centres, s.mode, s.size) };
      show();
    },
    end: finish,
  });
  const pointer = (type: string, id = 1, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  /** Escape, as the page's `onCancelDrag` runs it: the stroke goes, and the press still held must not become a tap. */
  const escape = (): void => {
    if (!s.brush) return;
    finish('cancel');
    s.changed = true;
  };
  const drag = (from: Cell, to: Cell): void => {
    pointer('pointerdown', 1, from);
    pointer('pointermove', 1, to);
    pointer('pointerup', 1);
  };
  const solidIds = (): string[] => crowdOf(world.getObjectByName('scenery'))?.ids() ?? [];
  const pads = (): string[] => buildHighlights([], hillLift(s.draft), s.refused).children.map((c) => c.name).filter((n) => n.startsWith(REFUSED_PREFIX)).map((n) => n.slice(REFUSED_PREFIX.length));
  const ghostGroup = (): Object3D | undefined => world.getObjectByName(SCENERY_GHOST_NAME);
  return { world, s, pointer, escape, drag, solidIds, pads, ghostGroup };
}

/** A stretch of the shipped map the test finds by scanning: a medium stroke along a row that plants at least ten trees and has some squares it wanted but the railway blocks. */
function findStretch(): { from: Cell; to: Cell } {
  for (let row = 2; row < sampleLayout.board.rows - 2; row++) {
    for (let col = 2; col + 6 < sampleLayout.board.cols - 2; col++) {
      const from = { col, row };
      const to = { col: col + 6, row };
      const preview = previewBrush(sampleLayout, extendBrush([from], to), 'tree', 'medium');
      if (preview.planted.length >= 10 && preview.refused.length >= 2) return { from, to };
    }
  }
  throw new Error('no stretch beside the railway found');
}

const blockedSquares = (layout: Layout): Set<string> => {
  const out = new Set<string>();
  for (const p of layout.pieces) out.add(cellKey(p.col, p.row));
  for (const p of layout.road ?? []) out.add(cellKey(p.col, p.row));
  for (const st of stationsOf(layout)) for (const c of [...stationCells(layout, st), ...forecourtCells(layout, st)]) out.add(cellKey(c.col, c.row));
  return out;
};

describe('the Scenery brush on a real screen, made in code', () => {
  const { from, to } = findStretch();

  it('step 1: a press grabs with Scenery chosen, not with another tool, and not off the table', () => {
    const paint = editor('paint');
    paint.pointer('pointerdown', 1, from);
    expect(paint.s.brush).toBeNull();
    expect(paint.s.orbit).toBe(true);
    const off = editor();
    off.pointer('pointerdown', 1, { col: 45, row: 5 });
    expect(off.s.brush).toBeNull();
    const on = editor();
    on.pointer('pointerdown', 1, from);
    expect(on.s.brush).not.toBeNull();
    expect(on.s.orbit).toBe(false);
    on.pointer('pointerup', 1);
    expect(on.s.orbit).toBe(true);
  });

  it('step 2: dragging shows see-through trees equal to the preview, red squares only where the railway is, and the solid scenery unchanged', () => {
    const e = editor();
    const solid = e.solidIds();
    e.pointer('pointerdown', 1, from);
    e.pointer('pointermove', 1, to);
    const preview = must(e.s.brush).preview;
    expect(preview.planted.length).toBeGreaterThanOrEqual(10);
    expect(e.ghostGroup()?.children.map((c) => c.name)).toEqual(preview.planted.map((p) => p.id));
    expect(e.pads().sort()).toEqual(preview.refused.map((c) => cellKey(c.col, c.row)).sort());
    expect(e.pads().length).toBeGreaterThan(0);
    for (const cell of preview.refused) expect(sceneryBlock(sampleLayout, cell)).not.toBeNull();
    expect(e.solidIds()).toEqual(solid);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.s.note).toMatch(/^Planting \d+ trees — \d+ squares? can't take one: /);
    e.pointer('pointerup', 1);
  });

  it('step 3: letting go makes exactly those trees solid as one step, none on track, road, platform or forecourt, the ghost gone (success criterion)', () => {
    const e = editor();
    e.pointer('pointerdown', 1, from);
    e.pointer('pointermove', 1, to);
    const shown = must(e.s.brush).preview;
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(shown.result);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.history.past[0]).toBe(sampleLayout);
    expect(e.s.orbit).toBe(true);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.pads()).toEqual([]);
    for (const item of shown.planted) expect(e.solidIds()).toContain(item.id);
    expect(e.s.draft.scenery).toHaveLength(sampleLayout.scenery.length + shown.planted.length);
    const blocked = blockedSquares(sampleLayout);
    for (const item of shown.planted) expect(blocked.has(cellKey(item.col, item.row))).toBe(false);
    const hill = sampleLayout.hill?.footprint;
    for (const item of shown.planted) if (hill) expect(item.col >= hill.col && item.col < hill.col + hill.cols && item.row >= hill.row && item.row < hill.row + hill.rows).toBe(false);
  });

  it('step 4: one Undo takes the whole stroke away and gives back the start object', () => {
    const e = editor();
    e.drag(from, to);
    expect(e.s.history.past).toHaveLength(1);
    const back = undo(e.s.history);
    expect(back.present).toBe(sampleLayout);
  });

  it('step 5: the railway passes the check with nothing new, and a save then a reload gives the same scenery (success criterion)', () => {
    const e = editor();
    e.drag(from, to);
    const check = checkLayout(e.s.draft);
    expect(check.issues).toEqual(checkLayout(sampleLayout).issues);
    const map = new Map<string, string>();
    const store: StorageLike = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
    expect(saveLayout(store, e.s.draft)).toBe(true);
    expect(map.has(SAVED_LAYOUT_KEY)).toBe(true);
    const loaded = loadSavedLayout(store);
    expect(loaded.kind).toBe('saved');
    if (loaded.kind === 'saved') expect(loaded.layout.scenery).toEqual(e.s.draft.scenery);
  });

  it('step 6: a second finger, a broken-off press and Escape each leave the table as it was, with no history step', () => {
    const second = editor();
    const solid = second.solidIds();
    second.pointer('pointerdown', 1, from);
    second.pointer('pointermove', 1, to);
    second.pointer('pointerdown', 2, to);
    expect(second.s.brush).toBeNull();
    expect(second.s.orbit).toBe(true);
    expect(second.ghostGroup()).toBeUndefined();
    second.pointer('pointerup', 1);
    second.pointer('pointerup', 2);
    expect(second.s.draft).toBe(sampleLayout);
    expect(second.s.history.past).toHaveLength(0);
    expect(second.solidIds()).toEqual(solid);

    const cancelled = editor();
    cancelled.pointer('pointerdown', 1, from);
    cancelled.pointer('pointermove', 1, to);
    cancelled.pointer('pointercancel', 1);
    expect(cancelled.s.brush).toBeNull();
    expect(cancelled.ghostGroup()).toBeUndefined();
    expect(cancelled.s.history.past).toHaveLength(0);

    const esc = editor();
    esc.pointer('pointerdown', 1, from);
    esc.pointer('pointermove', 1, to);
    esc.escape();
    esc.pointer('pointermove', 1, { col: from.col, row: from.row + 1 });
    esc.pointer('pointerup', 1);
    expect(esc.s.brush).toBeNull();
    expect(esc.ghostGroup()).toBeUndefined();
    expect(esc.s.draft).toBe(sampleLayout);
    expect(esc.s.history.past).toHaveLength(0);
    expect(esc.solidIds()).toEqual(solid);
    expect(esc.s.changed).toBe(true);
  });

  it('step 7: Erase over the planted patch removes the trees in one step and leaves track, road and stations as they were', () => {
    const e = editor();
    e.drag(from, to);
    const planted = e.s.draft;
    e.s.mode = 'erase';
    e.pointer('pointerdown', 1, from);
    e.pointer('pointermove', 1, to);
    const preview = must(e.s.brush).preview;
    expect(preview.removed.length).toBeGreaterThanOrEqual(10);
    // The items about to go are see-through, and out of the solid drawing.
    expect(e.ghostGroup()?.children.map((c) => c.name)).toEqual(preview.removed.map((r) => r.id));
    for (const gone of preview.removed) expect(e.solidIds()).not.toContain(gone.id);
    e.pointer('pointerup', 1);
    expect(e.s.history.past).toHaveLength(2);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.s.draft.pieces).toBe(planted.pieces);
    expect(e.s.draft.road).toBe(planted.road);
    expect(e.s.draft.structures).toBe(planted.structures);
    for (const gone of preview.removed) expect(e.s.draft.scenery.some((s) => s.id === gone.id)).toBe(false);
    expect(describeBrushPreview(preview, 'erase')).toMatch(/will be removed\.$/);
  });

  it('step 8: the same drag on fresh copies gives deep-equal layouts, and Buildings scatter the same way', () => {
    const a = editor();
    const b = editor();
    a.drag(from, to);
    b.drag(from, to);
    expect(a.s.draft).toEqual(b.s.draft);
    const c = editor('scenery', 'building', 'large');
    c.drag(from, to);
    expect(c.s.draft.scenery.filter((s) => s.kind === 'building').length).toBeGreaterThan(sampleLayout.scenery.filter((s) => s.kind === 'building').length);
    expect(c.s.history.past).toHaveLength(1);
  });
});
