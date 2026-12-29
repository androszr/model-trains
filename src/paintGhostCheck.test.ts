/**
 * The Paint ghost's manual check (manual-check/2026-12-13-paint-ghost-preview), step by step, made in code:
 * the editor keys, the real `attachDrag` fed pointer events (one finger, then a second mid-stroke), the
 * real `createStrokeGhost` the app draws the held stroke with, the red pads, the count sentence, release
 * as one undo step and Undo. The stroke glue below is `applyStroke`/`finishStroke` from `src/app.ts`,
 * Paint branch, with the camera ray replaced by the square each event names. What only a real screen
 * shows — how translucent track looks under a real pointer — is left for a person.
 */
import type { Material, Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import type { Layer, Tool } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { editActionForKey } from './edit/keys';
import { extendStroke } from './edit/paint';
import { describeStrokePreview, previewPaintStroke } from './edit/strokePreview';
import { GHOST_NAME, GHOST_OPACITY } from './render/ghost';
import { buildHighlights, REFUSED_PREFIX } from './render/highlight';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import type { Cell } from './track/geometry';
import { cellKey } from './track/pieces';
import { makeLayout } from './track/testLayouts';
import type { Layout } from './track/types';

type Listener = (event: PointerEvent) => void;

/** A canvas stand-in: listeners by type, and `fire` hands them a pointer event naming a board square. */
function fakeCanvas() {
  const listeners = new Map<string, Listener[]>();
  const target: DragTarget = {
    addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: (type, listener) => listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== listener)),
  };
  const fire = (type: string, pointerId: number, cell?: Cell): void => {
    for (const listener of listeners.get(type) ?? []) listener({ pointerId, cell } as unknown as PointerEvent);
  };
  return { target, fire };
}

/** Everything the screen shows of a held stroke, run through the same pieces `startApp` wires together. */
function editorOn(start: Layout) {
  const world = buildWorld(start);
  const canvas = fakeCanvas();
  const ghost = createStrokeGhost(world);
  const state = {
    editing: false,
    tool: 'straight' as Tool,
    layer: 'track' as Layer,
    draft: start,
    history: createHistory(start) as EditHistory,
    note: null as string | null,
    refused: [] as readonly Cell[],
  };
  let stroke: { start: Layout; cells: readonly Cell[]; layer: Layer; result: Layout; note: string | null } | null = null;
  const press = (key: string): void => {
    const action = editActionForKey({ key } as KeyboardEvent);
    if (action?.type === 'toggle') {
      state.editing = !state.editing;
      if (state.editing) state.tool = 'paint'; // Paint is chosen when editing opens
    } else if (action?.type === 'tool') state.tool = action.tool;
    else if (action?.type === 'layer') state.layer = state.layer === 'track' ? 'road' : 'track';
  };
  const apply = (cells: readonly Cell[]): void => {
    if (!stroke) return;
    const preview = previewPaintStroke(stroke.start, cells, stroke.layer, start);
    stroke = { ...stroke, cells, result: preview.result.layout, note: preview.result.note };
    state.refused = [...preview.refused];
    ghost.show(preview, stroke.layer);
    state.note = describeStrokePreview(preview);
  };
  const finish = (how: DragEnd): void => {
    if (!stroke) return;
    const { start: from, result, note } = stroke;
    stroke = null;
    state.refused = [];
    const disturbed = ghost.drop();
    if (how === 'release' && result !== from) {
      state.history = pushEdit(state.history, result);
      state.note = note;
      state.draft = result;
      rebuildEditable(world, result);
      return;
    }
    state.note = how === 'release' ? note : null;
    if (disturbed) rebuildEditable(world, from, [disturbed]);
  };
  attachDrag(canvas.target, {
    grab(event) {
      const cell = (event as unknown as { cell?: Cell }).cell;
      if (!state.editing || state.tool !== 'paint' || !cell) return false;
      stroke = { start: state.draft, cells: [], layer: state.layer, result: state.draft, note: null };
      apply([cell]);
      return true;
    },
    move(event) {
      const cell = (event as unknown as { cell?: Cell }).cell;
      if (!stroke || !cell) return;
      const cells = extendStroke(stroke.cells, cell);
      if (cells !== stroke.cells) apply(cells);
    },
    end: finish,
  });
  const undoOnce = (): void => {
    state.history = undo(state.history);
    state.draft = state.history.present;
    rebuildEditable(world, state.draft);
  };
  return { world, canvas, state, press, undoOnce, held: () => stroke !== null };
}

/** Every material under `root`. */
function materialsOf(root: Object3D): Material[] {
  const out: Material[] = [];
  root.traverse((node) => {
    const m = (node as Partial<Mesh>).material;
    if (m) out.push(...(Array.isArray(m) ? m : [m]));
  });
  return out;
}

/** What the solid track draws, piece by piece: the ids its buffer beams name and its mesh count. */
const trackShape = (world: Object3D) => {
  const track = world.getObjectByName('track') as Object3D;
  const names: string[] = [];
  track.traverse((n) => names.push(`${n.name}:${n.visible}`));
  return names.sort().join(',');
};

const row = (r: number, from: number, to: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: from + i, row: r }));

describe('the Paint ghost check, step by step', () => {
  const start = makeLayout([], 14, 10, [{ id: 'building-1', kind: 'building', col: 6, row: 3 }]);

  it('steps 1–5: Edit layout, a held stroke over a building, letting go, Undo', () => {
    const app = editorOn(start);
    const shapeBefore = trackShape(app.world);
    // 1. Edit layout opens with Paint chosen.
    app.press('b');
    expect(app.state.editing).toBe(true);
    expect(app.state.tool).toBe('paint');
    // 2. Press on empty grass and drag five squares, then across the building.
    const cells = row(3, 1, 7);
    app.canvas.fire('pointerdown', 1, cells[0]);
    for (const cell of cells.slice(1)) app.canvas.fire('pointermove', 1, cell);
    expect(app.held()).toBe(true);
    // 3. The new track is see-through, the building's square glows red, the line reads the count.
    const ghost = app.world.getObjectByName(GHOST_NAME) as Object3D;
    expect(ghost).toBeDefined();
    const ghostMaterials = materialsOf(ghost);
    expect(ghostMaterials.length).toBeGreaterThan(0);
    for (const m of ghostMaterials) {
      expect(m.transparent).toBe(true);
      expect(m.opacity).toBe(GHOST_OPACITY);
    }
    expect(app.state.draft).toBe(start); // nothing built yet: the solid track is still the bare board's
    expect(trackShape(app.world).replaceAll(':false', ':true')).toBe(shapeBefore);
    const lit = buildHighlights([], () => 0, app.state.refused);
    expect(lit.getObjectByName(`${REFUSED_PREFIX}${cellKey(6, 3)}`)).toBeDefined();
    expect(app.state.note).toMatch(/^Laying \d+ pieces — 1 square can't be built/);
    // 4. Let go: the track turns solid, the ghost and the red square clear.
    app.canvas.fire('pointerup', 1);
    expect(app.held()).toBe(false);
    expect(app.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(app.state.draft).not.toBe(start);
    expect(app.state.draft.pieces.length).toBeGreaterThan(0);
    for (const m of materialsOf(app.world.getObjectByName('track') as Object3D)) expect(m.opacity).toBe(1);
    expect(buildHighlights([], () => 0, app.state.refused).getObjectByName(`${REFUSED_PREFIX}${cellKey(6, 3)}`)).toBeUndefined();
    // 5. Undo puts the table back.
    app.undoOnce();
    expect(app.state.draft).toBe(start);
    expect(trackShape(app.world)).toBe(shapeBefore);
  });

  it('step 6: a second finger mid-stroke drops the ghost and leaves the table as it was', () => {
    // A stub with loose ends, so the stroke also hides its buffer beams and replaces its end piece.
    const stub = makeLayout(
      [
        { id: 'straight-1', kind: 'straight', col: 2, row: 3, rotation: 0 },
        { id: 'straight-2', kind: 'straight', col: 3, row: 3, rotation: 0 },
      ],
      14,
      10,
    );
    const app = editorOn(stub);
    const shapeBefore = trackShape(app.world);
    expect(shapeBefore).toContain('buffer-stop');
    app.press('b');
    app.canvas.fire('pointerdown', 1, { col: 3, row: 3 });
    for (const cell of [...row(3, 4, 6), { col: 6, row: 4 }]) app.canvas.fire('pointermove', 1, cell);
    expect(app.world.getObjectByName(GHOST_NAME)).toBeDefined();
    expect(trackShape(app.world)).not.toBe(shapeBefore); // beams hidden while held
    app.canvas.fire('pointerdown', 2, { col: 8, row: 6 });
    expect(app.held()).toBe(false);
    expect(app.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(app.state.draft).toBe(stub);
    expect(app.state.history.past).toHaveLength(0);
    expect(trackShape(app.world)).toBe(shapeBefore);
  });

  it('step 7: T for road, a short stroke shows see-through road the same way', () => {
    const app = editorOn(start);
    app.press('b');
    app.press('t');
    expect(app.state.layer).toBe('road');
    app.canvas.fire('pointerdown', 1, { col: 1, row: 6 });
    for (const cell of row(6, 2, 4)) app.canvas.fire('pointermove', 1, cell);
    const ghost = app.world.getObjectByName(GHOST_NAME) as Object3D;
    const road = ghost.getObjectByName('ghost-road') as Object3D;
    const roadMaterials = materialsOf(road);
    expect(roadMaterials.length).toBeGreaterThan(0);
    for (const m of roadMaterials) expect(m.opacity).toBe(GHOST_OPACITY);
    expect(app.state.note).toMatch(/^Laying \d+ pieces\.$/);
    app.canvas.fire('pointerup', 1);
    expect(app.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect((app.state.draft.road ?? []).length).toBeGreaterThan(0);
  });
});
