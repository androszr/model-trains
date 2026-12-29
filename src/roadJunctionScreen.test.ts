/**
 * The manual check `manual-check/2026-12-13-road-junctions/check.md`, made in code through the pieces the page composes:
 * the real `attachDrag` on a fake canvas, the canvas's `pickBoardPoint` raycast (a camera straight above the square the
 * pointer is on), the stroke steps `strokeCellAt` / `extendStroke`, Paint's `previewPaintStroke` with the see-through
 * `createStrokeGhost`, Erase's `eraseStroke` applied as it goes, the red pads of `buildHighlights`, and the release as
 * `src/app.ts` writes it. The table is cleared and a road painted edge to edge first, so the problem list starts empty.
 * What it cannot make is how the see-through junction and the healed road read on a real screen under a real mouse
 * and finger; that is left for a person.
 */
import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { checkLayout } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit } from './edit/history';
import { CURVE_JUNCTION_NOTE, eraseStroke, extendStroke, strokeCellAt } from './edit/paint';
import { describeStrokePreview, previewPaintStroke } from './edit/strokePreview';
import { sampleLayout } from './layouts/sample';
import { GHOST_NAME } from './render/ghost';
import { buildHighlights, REFUSED_PREFIX } from './render/highlight';
import { pickBoardPoint } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { cellKey, roadPortsOf } from './track/pieces';
import { must } from './track/testLayouts';
import type { Layout, RoadPiece } from './track/types';

type Tool = 'paint' | 'erase';

function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** The road editor as `src/app.ts` wires a Paint or Erase stroke: grab, move square by square, record on release. */
function editor(start: Layout) {
  const world = buildWorld(start);
  const ghost = createStrokeGhost(world);
  const s = {
    tool: 'paint' as Tool,
    history: createHistory(start) as EditHistory,
    draft: start,
    shown: start,
    note: '' as string,
    refused: [] as Cell[],
    stroke: null as { start: Layout; cells: readonly Cell[]; result: Layout } | null,
  };
  let camera = above(start, { col: 0, row: 0 });
  let pointerType = 'mouse';
  const ndc = { x: 0, y: 0 };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  const apply = (begin: Layout, cells: readonly Cell[]): void => {
    if (s.tool === 'erase') {
      const outcome = eraseStroke(begin, cells, 'road');
      s.stroke = { start: begin, cells, result: outcome.layout };
      s.refused = [...outcome.refused];
      if (outcome.layout !== s.shown) {
        s.shown = outcome.layout;
        rebuildEditable(world, outcome.layout, ['road']);
      }
      return;
    }
    const preview = previewPaintStroke(begin, cells, 'road', s.draft);
    s.stroke = { start: begin, cells, result: preview.result.layout };
    s.refused = [...preview.refused];
    ghost.show(preview, 'road');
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
      const { start: begin, result } = s.stroke;
      s.stroke = null;
      s.refused = [];
      ghost.drop();
      if (how === 'release' && result !== begin) {
        s.history = pushEdit(s.history, result);
        s.draft = result;
      }
      s.shown = s.draft;
      rebuildEditable(world, s.draft, ['road', 'track']);
    },
  });
  const pointer = (type: string, cell?: Cell, id = 1): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType } as unknown as PointerEvent);
  };
  /** Pressed at the first square and moved square by square to the last; not let go. */
  const drag = (cells: readonly Cell[]): void => {
    pointer('pointerdown', cells[0]);
    for (const c of cells.slice(1)) pointer('pointermove', c);
  };
  const stroke = (cells: readonly Cell[]): void => {
    drag(cells);
    pointer('pointerup');
  };
  const use = (tool: Tool, kind: 'mouse' | 'touch' = 'mouse'): void => {
    s.tool = tool;
    pointerType = kind;
  };
  return { world, s, pointer, drag, stroke, use };
}

const line = (from: Cell, to: Cell): Cell[] => {
  const cells: Cell[] = [];
  const dc = Math.sign(to.col - from.col);
  const dr = Math.sign(to.row - from.row);
  for (let c = from.col, r = from.row; ; c += dc, r += dr) {
    cells.push({ col: c, row: r });
    if (c === to.col && r === to.row) return cells;
  }
};
const roadAt = (layout: Layout, cell: Cell): RoadPiece | undefined => (layout.road ?? []).find((r) => r.col === cell.col && r.row === cell.row);
const ports = (piece: RoadPiece | undefined): string[] => (piece ? [...roadPortsOf(piece)].sort() : []);

/** Steps 1–2: Edit layout, Clear board, Road; one Paint stroke lays a straight road from the west edge to the east edge. */
function withRoad(kind: 'mouse' | 'touch' = 'mouse') {
  const start = emptyLayout(sampleLayout);
  const { cols, rows } = start.board;
  const row = Math.floor(rows / 2);
  const mid = Math.floor(cols / 2);
  const e = editor(start);
  e.use('paint', kind);
  e.stroke(line({ col: 0, row }, { col: cols - 1, row }));
  expect((e.s.draft.road ?? []).filter((r) => r.row === row && r.kind === 'straight')).toHaveLength(cols);
  expect(checkLayout(e.s.draft).issues).toEqual([]);
  const joint = { col: mid, row };
  const side = line({ col: mid, row: row + 3 }, { col: mid, row: row + 1 });
  return { e, joint, side, sideDrag: [...side, joint], road: e.s.draft };
}

describe('manual check, made in code: a road painted into the side of another makes a tee', () => {
  it('step 3: a mouse drag from grass three squares away to the road shows a see-through junction and side road', () => {
    const { e, joint, sideDrag, road } = withRoad();
    e.drag(sideDrag);
    expect(e.s.draft).toBe(road);
    const ghost = must(e.world.getObjectByName(GHOST_NAME));
    expect(ghost.getObjectByName('ghost-road')).toBeDefined();
    expect(e.s.refused).toEqual([]);
    expect(e.s.note).toBe('Laying 4 pieces.');
    const held = must(e.s.stroke).result;
    expect(roadAt(held, joint)?.kind).toBe('tee');
    expect(ports(roadAt(held, joint))).toEqual(['E', 'S', 'W']);
  });

  it('step 4: letting go builds them solid and the problem list stays empty', () => {
    const { e, joint, sideDrag } = withRoad();
    e.drag(sideDrag);
    const held = must(e.s.stroke).result;
    e.pointer('pointerup');
    expect(e.world.getObjectByName(GHOST_NAME)).toBeUndefined();
    expect(e.s.draft).toBe(held);
    expect(roadAt(e.s.draft, joint)?.kind).toBe('tee');
    expect(e.s.history.past).toHaveLength(2);
    expect(checkLayout(e.s.draft).issues).toEqual([]);
  });

  it('step 5: Erase dragged along the side road turns the junction back into plain straight road, problems empty', () => {
    const { e, joint, side, sideDrag, road } = withRoad();
    e.stroke(sideDrag);
    e.use('erase');
    e.stroke(side);
    expect(roadAt(e.s.draft, joint)?.kind).toBe('straight');
    expect(ports(roadAt(e.s.draft, joint))).toEqual(['E', 'W']);
    expect(e.s.draft.road).toHaveLength(must(road.road).length);
    expect(checkLayout(e.s.draft).issues).toEqual([]);
  });

  it('step 6: a road painted into the outside of a bend lights that square red with the straight-stretch sentence', () => {
    const start = emptyLayout(sampleLayout);
    const { cols, rows } = start.board;
    const row = Math.floor(rows / 2);
    const mid = Math.floor(cols / 2);
    const e = editor(start);
    e.use('paint');
    // A road from the west edge to the middle, turning there and running north to the top edge.
    e.stroke([...line({ col: 0, row }, { col: mid, row }), ...line({ col: mid, row: row - 1 }, { col: mid, row: 0 })]);
    const bend = { col: mid, row };
    expect(roadAt(e.s.draft, bend)?.kind).toBe('curve');
    expect(checkLayout(e.s.draft).issues).toEqual([]);
    const before = e.s.draft;
    // From the grass east of the bend, into its outside.
    e.drag(line({ col: mid + 3, row }, bend));
    expect(e.s.refused).toEqual([bend]);
    const lit = buildHighlights([], () => 0, e.s.refused);
    expect(lit.getObjectByName(`${REFUSED_PREFIX}${cellKey(bend.col, bend.row)}`)).toBeDefined();
    expect(e.s.note).toContain(CURVE_JUNCTION_NOTE);
    e.pointer('pointerup');
    expect(roadAt(e.s.draft, bend)).toBe(roadAt(before, bend));
  });

  it('step 7: one finger slid from grass into the road\'s side shows the junction following it, lifting builds it', () => {
    const { e, joint, sideDrag } = withRoad('touch');
    e.drag(sideDrag.slice(0, 3));
    expect(must(e.s.stroke).cells).toHaveLength(3);
    expect(roadAt(must(e.s.stroke).result, joint)?.kind).toBe('straight');
    e.pointer('pointermove', joint);
    expect(must(e.world.getObjectByName(GHOST_NAME)).getObjectByName('ghost-road')).toBeDefined();
    expect(roadAt(must(e.s.stroke).result, joint)?.kind).toBe('tee');
    e.pointer('pointerup');
    expect(roadAt(e.s.draft, joint)?.kind).toBe('tee');
    expect(checkLayout(e.s.draft).issues).toEqual([]);
  });
});
