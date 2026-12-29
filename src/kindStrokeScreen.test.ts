/**
 * A held kind Paint stroke thrown away, made in code through the pieces the page composes: the real `attachDrag` on a
 * fake canvas, the canvas's `pickBoardPoint` raycast, the stroke steps `strokeCellAt` / `extendStroke`,
 * `previewKindStroke` with the see-through `createStrokeGhost`, and the end of the press as `src/app.ts` writes it.
 */
import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit } from './edit/history';
import { extendStroke, strokeCellAt } from './edit/paint';
import { previewKindStroke } from './edit/kindPreview';
import { sampleLayout } from './layouts/sample';
import { crowdOf } from './render/crowd';
import { GHOST_NAME } from './render/ghost';
import { pickBoardPoint } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { must } from './track/testLayouts';
import type { Layout, SceneryItem } from './track/types';

function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** A Paint stroke as `src/app.ts` runs it. */
function editor(start: Layout) {
  const world = buildWorld(start);
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(start) as EditHistory,
    draft: start,
    stroke: null as { start: Layout; cells: readonly Cell[]; result: Layout; trees: number } | null,
  };
  let camera = above(start, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  const apply = (begin: Layout, cells: readonly Cell[]): void => {
    const preview = previewKindStroke(begin, cells, 'track', s.draft);
    s.stroke = { start: begin, cells, result: preview.result.layout, trees: preview.treesReplaced };
    ghost.show(preview, 'track');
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
      const { start: begin, result } = s.stroke;
      s.stroke = null;
      ghost.drop();
      if (how === 'release' && result !== begin) {
        s.history = pushEdit(s.history, result);
        s.draft = result;
      }
      rebuildEditable(world, s.draft, ['track', 'scenery']);
    },
  });
  const pointer = (type: string, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0, pointerType: 'mouse' } as unknown as PointerEvent);
  };
  const drag = (cells: readonly Cell[]): void => {
    pointer('pointerdown', cells[0]);
    for (const c of cells.slice(1)) pointer('pointermove', c);
  };
  const drawn = (): number => must(crowdOf(world.getObjectByName('scenery'))).ids().length;
  return { world, s, pointer, drag, drawn };
}

const row = (from: number, to: number, r: number): Cell[] => Array.from({ length: to - from + 1 }, (_, i) => ({ col: from + i, row: r }));

function withTrees() {
  const bare = emptyLayout(sampleLayout);
  const r = Math.floor(bare.board.rows / 2);
  const trees: SceneryItem[] = [4, 5, 7].map((col, i) => ({ id: `tree-${i + 1}`, kind: 'tree', col, row: r }));
  const start: Layout = { ...bare, scenery: trees };
  return { start, e: editor(start), cells: row(2, 9, r) };
}

describe('a cancelled kind stroke through trees', () => {
  it('leaves the layout, the trees and the Undo history as they were', () => {
    const { e, start, cells } = withTrees();
    const history = e.s.history;
    e.drag(cells);
    expect(must(e.s.stroke).result.pieces).toHaveLength(8);
    expect(must(e.s.stroke).trees).toBe(3);
    e.pointer('pointercancel');
    expect(e.s.draft).toBe(start);
    expect(e.s.draft.scenery).toHaveLength(3);
    expect(e.s.history).toBe(history);
    expect(e.drawn()).toBe(3);
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
  });
});
