/**
 * The one-drag bridge, made in code through the pieces the page composes: the real `attachDrag` on a fake canvas,
 * the canvas's `pickBoardPoint` raycast (a camera straight above the square the finger is on), the stroke steps
 * `strokeCellAt` / `extendStroke`, `previewPaintStroke`, the see-through `createStrokeGhost`, the red pads of
 * `buildHighlights`, and `finishStroke`'s release and cancel as `src/app.ts` writes them. What it cannot make is how
 * the see-through bridge reads on a real screen and under a real mouse or finger; that is left for a person.
 */
import { type Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { canLeaveEditing, checkLayout, type Layer } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { extendStroke, strokeCellAt } from './edit/paint';
import { bridgeShortNote } from './edit/slope';
import { describeStrokePreview, previewPaintStroke, type StrokePreview } from './edit/strokePreview';
import { GHOST_NAME } from './render/ghost';
import { buildHighlights, REFUSED_PREFIX } from './render/highlight';
import { pickBoardPoint } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { sampleLayout } from './layouts/sample';
import { boardSize, type Cell } from './track/geometry';
import { endLevels } from './track/grade';
import { cellKey } from './track/pieces';
import { bridgeEight, must, roadOverRoad } from './track/testLayouts';
import type { Layout } from './track/types';

const eightGap = (): Layout => {
  const eight = bridgeEight();
  return { ...eight, pieces: eight.pieces.filter((p) => !p.id.startsWith('b8-up-')) };
};
const roadGap = (): Layout => {
  const eight = roadOverRoad();
  return { ...eight, road: (eight.road ?? []).filter((p) => !p.id.startsWith('rr-up-')) };
};

function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** The Paint drag as `src/app.ts` wires it: grab, move square by square, end on release or cancel. */
function editor(start: Layout, layer: Layer) {
  const world = buildWorld(start);
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(start) as EditHistory,
    draft: start,
    note: '' as string,
    refused: [] as Cell[],
    stroke: null as { start: Layout; cells: readonly Cell[]; preview: StrokePreview } | null,
  };
  let camera = above(start, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  const apply = (begin: Layout, cells: readonly Cell[]): void => {
    const preview = previewPaintStroke(begin, cells, layer, s.draft);
    s.stroke = { start: begin, cells, preview };
    s.refused = [...preview.refused];
    ghost.show(preview, layer);
    s.note = describeStrokePreview(preview);
  };
  attachDrag(target, {
    grab() {
      if (s.stroke) return false;
      const point = pickBoardPoint(camera, ndc, world.position);
      const cell = point ? strokeCellAt(point, undefined, s.draft.board) : null;
      if (!cell) return false;
      apply(s.draft, [cell]);
      return true;
    },
    move() {
      if (!s.stroke) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const cell = point ? strokeCellAt(point, s.stroke.cells[s.stroke.cells.length - 1], s.draft.board) : null;
      if (!cell) return;
      const cells = extendStroke(s.stroke.cells, cell);
      if (cells !== s.stroke.cells) apply(s.stroke.start, cells);
    },
    end(how: DragEnd) {
      if (!s.stroke) return;
      const { start: begin, preview } = s.stroke;
      s.stroke = null;
      s.refused = [];
      const disturbed = ghost.drop();
      if (how === 'release' && preview.result.layout !== begin) {
        s.history = pushEdit(s.history, preview.result.layout);
        s.draft = preview.result.layout;
        rebuildEditable(world, s.draft, ['road', 'track']);
      } else if (disturbed) rebuildEditable(world, begin, [disturbed]);
    },
  });
  const pointer = (type: string, cell?: Cell, id = 1): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  /** Finger down at the first square and moved square by square to the last. */
  const drag = (cells: readonly Cell[]): void => {
    pointer('pointerdown', cells[0]);
    for (const c of cells.slice(1)) pointer('pointermove', c);
  };
  return { world, s, pointer, drag };
}

const column = (col: number, from: number, to: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col, row: from + i }));

describe('one Paint drag builds a bridge', () => {
  it('shows see-through ramps and a deck rising over the line while the finger is down', () => {
    const e = editor(eightGap(), 'track');
    e.drag(column(11, 1, 21));
    const held = must(e.world.getObjectByName(GHOST_NAME));
    const bridges = held.getObjectByName('ghost-track')?.getObjectByName('bridges') as Group | undefined;
    expect(bridges?.children).toHaveLength(1);
    const ghostPieces = must(e.s.stroke).preview.ghost.pieces.slice().sort((a, b) => a.row - b.row);
    expect(ghostPieces).toHaveLength(21);
    const levels = ghostPieces.map((p) => endLevels(p));
    expect(levels.slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, r) => [r, r + 1]));
    expect(levels[10]).toEqual([10, 10]);
    expect(levels.slice(11)).toEqual(Array.from({ length: 10 }, (_, i) => [10 - i, 9 - i]));
    expect(e.s.refused).toEqual([]);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.s.note).toBe('Laying 21 pieces, rising to a bridge 10 steps up.');
  });

  it('letting go builds the bridge solid as one step that passes the check, and one undo takes it away', () => {
    const start = eightGap();
    const e = editor(start, 'track');
    e.drag(column(11, 1, 21));
    const held = must(e.s.stroke).preview.result.layout;
    e.pointer('pointerup');
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.draft).toBe(held);
    const bridges = must(e.world.getObjectByName('track')?.getObjectByName('bridges')) as Group;
    expect(bridges.children).toHaveLength(1);
    expect(must(bridges.children[0]).children.map((c) => c.name)).toEqual(['deck', 'parapet-left', 'parapet-right', 'abutment-near', 'abutment-far']);
    const check = checkLayout(e.s.draft);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    expect(undo(e.s.history).present).toBe(start);
  });

  it('a drag too short lights the crossing square red and leaves it unbuilt', () => {
    const e = editor(eightGap(), 'track');
    e.drag(column(11, 5, 17));
    const lit = buildHighlights([], () => 0, e.s.refused);
    expect(lit.getObjectByName(`${REFUSED_PREFIX}${cellKey(11, 11)}`)).toBeDefined();
    expect(e.s.note).toContain(bridgeShortNote(10));
    e.pointer('pointerup');
    expect(e.s.draft.pieces.filter((p) => p.col === 11 && p.row === 11)).toHaveLength(1);
    expect(e.s.history.past).toHaveLength(1);
  });

  it('a second finger throws the stroke away', () => {
    const start = eightGap();
    const e = editor(start, 'track');
    e.drag(column(11, 1, 21));
    e.pointer('pointerdown', undefined, 2);
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.draft).toBe(start);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.s.stroke).toBeNull();
  });

  it('a road dragged across a road rises over it on a road bridge', () => {
    const e = editor(roadGap(), 'road');
    e.drag(column(6, 1, 11));
    const held = must(e.world.getObjectByName(GHOST_NAME));
    const bridges = held.getObjectByName('ghost-road')?.getObjectByName('road-bridges') as Group | undefined;
    expect(bridges?.children).toHaveLength(1);
    e.pointer('pointerup');
    const deck = must(e.s.draft.road?.find((p) => p.col === 6 && p.row === 6 && p.rotation === 1));
    expect(endLevels(deck)).toEqual([5, 5]);
    expect(checkLayout(e.s.draft).issues).toEqual([]);
  });
});

/**
 * The manual check `manual-check/2026-12-13-paint-drag-bridge/check.md`, made in code from a cleared table: a line painted top to
 * bottom and let go, then a drag from about twelve squares left of it to about twelve beyond, Undo, and a drag begun three squares away.
 */
describe('manual check, made in code: one drag across a line on a cleared table', () => {
  const row = (r: number, from: number, to: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: from + i, row: r }));
  const cleared = (): Layout => emptyLayout(sampleLayout);

  /** Steps 1–2: Clear board, then one Paint stroke straight down the middle, let go. */
  const withLine = () => {
    const start = cleared();
    expect(start.pieces).toEqual([]);
    const { cols, rows } = start.board;
    const mid = Math.floor(cols / 2);
    const middle = Math.floor(rows / 2);
    expect(mid - 12).toBeGreaterThanOrEqual(0);
    expect(mid + 12).toBeLessThan(cols);
    const e = editor(start, 'track');
    e.drag(column(mid, 0, rows - 1));
    e.pointer('pointerup');
    expect(e.s.draft.pieces).toHaveLength(rows);
    expect(e.s.draft.pieces.every((p) => endLevels(p).every((l) => l === 0))).toBe(true);
    return { e, mid, middle, line: e.s.draft };
  };

  it('steps 3–4: holding shows a see-through bridge with its height, letting go builds it solid, Undo takes it away', () => {
    const { e, mid, middle, line } = withLine();
    e.drag(row(middle, mid - 12, mid + 12));
    // Held: nothing built yet, the see-through layer carries a bridge, the note says how high.
    expect(e.s.draft).toBe(line);
    const ghost = must(e.world.getObjectByName(GHOST_NAME));
    expect((ghost.getObjectByName('ghost-track')?.getObjectByName('bridges') as Group | undefined)?.children).toHaveLength(1);
    const deckHeld = must(must(e.s.stroke).preview.ghost.pieces.find((p) => p.col === mid && p.row === middle));
    expect(endLevels(deckHeld)).toEqual([10, 10]);
    expect(e.s.refused).toEqual([]);
    expect(e.s.note).toBe('Laying 25 pieces, rising to a bridge 10 steps up.');
    const held = must(e.s.stroke).preview.result.layout;
    // Let go: exactly the held layout becomes the draft, solid, one undo step, and it passes the check.
    e.pointer('pointerup');
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.draft).toBe(held);
    expect((e.world.getObjectByName('track')?.getObjectByName('bridges') as Group | undefined)?.children).toHaveLength(1);
    // Two open-ended lines on a bare table are stray track, which the check lists; nothing about the crossing is.
    const codes = new Set(checkLayout(e.s.draft).issues.map((i) => i.code));
    expect([...codes].filter((c) => c !== 'stray-piece')).toEqual([]);
    expect(e.s.history.past).toHaveLength(2);
    // Undo: the new line and its bridge are gone, the first line stands alone.
    expect(undo(e.s.history).present).toBe(line);
  });

  it('step 5: a drag begun three squares away lights the crossing red and says ten squares of ramp are needed', () => {
    const { e, mid, middle, line } = withLine();
    e.drag(row(middle, mid - 3, mid + 12));
    expect(e.s.refused).toEqual([{ col: mid, row: middle }]);
    const lit = buildHighlights([], () => 0, e.s.refused);
    expect(lit.getObjectByName(`${REFUSED_PREFIX}${cellKey(mid, middle)}`)).toBeDefined();
    expect(e.s.note).toContain(bridgeShortNote(10));
    expect(e.s.note).toContain('10 squares of ramp');
    expect(e.s.draft).toBe(line);
  });

  it('step 6: one finger shows the bridge, a second finger throws it away and builds nothing', () => {
    const { e, mid, middle, line } = withLine();
    e.drag(row(middle, mid - 12, mid + 12));
    expect(e.world.getObjectByName(GHOST_NAME)).toBeDefined();
    e.pointer('pointerdown', undefined, 2);
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.stroke).toBeNull();
    expect(e.s.draft).toBe(line);
    expect(e.s.history.past).toHaveLength(1);
  });
});
