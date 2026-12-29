/**
 * The area-bulldoze real-screen check (manual-check/2026-12-13-area-bulldoze), made in code on the shipped map
 * the app opens with. The press and the box corners are the same `pickCell` / `pickBoardPoint` raycasts the
 * canvas runs, through a camera straight above a chosen square; the drag goes through the real `attachDrag`
 * listener with the page's grab/move/end rules (grab only with Bulldoze chosen and on the table, the box
 * worked out from the press-start layout, one undo step on release, a second finger, a broken-off press or
 * Escape puts nothing away). What it cannot make — a real mouse or finger, how the orange reads on the drawn
 * table — is left for a person.
 */
import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { areaRect, bulldozeArea, clampedCellAt, describeArea, previewArea, type AreaPreview } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { applyTool, type Tool } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, redo, undo } from './edit/history';
import { goodsRun, sampleLayout } from './layouts/sample';
import { BULLDOZE_AREA_NAME, BULLDOZE_NAME, BULLDOZE_PAD_PREFIX, buildBulldozePreview } from './render/highlight';
import { pickBoardPoint, pickCell } from './render/pick';
import { buildWorld } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { cellKey } from './track/pieces';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { stationCells, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const yardIds = [goodsRun.yardId];
const EASTGATE = 'station-2';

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

/** The editor as the page holds it on the shipped map with a tool chosen: the world, the history, the pick, the real drag listener. */
function editor(tool: Tool = 'bulldoze') {
  const world = buildWorld(sampleLayout, { yardIds });
  const s = {
    history: createHistory(sampleLayout) as EditHistory,
    draft: sampleLayout,
    tool,
    orbit: true,
    note: null as string | null,
    changed: false,
    area: null as { start: Layout; from: Cell; to: Cell; preview: AreaPreview } | null,
  };
  let camera = above(sampleLayout, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const dropPreview = (): void => {
    const old = world.getObjectByName(BULLDOZE_NAME);
    if (old) world.remove(old);
  };
  const show = (): void => {
    dropPreview();
    if (!s.area) return;
    world.add(buildBulldozePreview(s.area.preview.rect, s.area.preview.marked));
    s.note = describeArea(s.area.preview);
  };
  const finish = (how: DragEnd): void => {
    if (!s.area) return;
    const { start, preview } = s.area;
    s.area = null;
    s.orbit = true;
    dropPreview();
    if (how === 'release') {
      const out = bulldozeArea(start, preview.rect);
      if (out.layout !== start) {
        s.changed = true;
        s.history = pushEdit(s.history, out.layout);
        s.draft = out.layout;
        s.note = null;
      } else s.note = out.note;
      return;
    }
    s.note = null;
  };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  attachDrag(target, {
    grab() {
      if (s.area || s.tool !== 'bulldoze') return false;
      const from = pickCell(camera, ndc, s.draft, world.position);
      if (!from) return false;
      s.orbit = false;
      s.area = { start: s.draft, from, to: from, preview: previewArea(s.draft, areaRect(from, from, s.draft.board)) };
      show();
      return true;
    },
    move() {
      if (!s.area) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const to = point ? clampedCellAt(point, s.draft.board) : null;
      if (!to || (to.col === s.area.to.col && to.row === s.area.to.row)) return;
      s.area = { ...s.area, to, preview: previewArea(s.area.start, areaRect(s.area.from, to, s.draft.board)) };
      show();
    },
    end: finish,
  });
  const pointer = (type: string, id = 1, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  /** Escape, as the page's `onCancelDrag` runs it: the box goes, and the press still held must not become a tap. */
  const escape = (): void => {
    if (!s.area) return;
    finish('cancel');
    s.changed = true;
  };
  const pads = (): string[] => (world.getObjectByName(BULLDOZE_NAME)?.children ?? []).filter((c) => c.name.startsWith(BULLDOZE_PAD_PREFIX)).map((c) => c.name.slice(BULLDOZE_PAD_PREFIX.length));
  return { world, s, pointer, escape, pads };
}

/** Press on the grass south-west of Eastgate's platform and drag to the grass beyond its east end: the box takes half the platform and some trees and a building. */
const FROM = { col: 31, row: 2 };
const TO = { col: 36, row: 5 };
const platform = (layout: Layout): string[] => stationCells(layout, must(stationsOf(layout).find((st) => st.id === EASTGATE))).map((c) => cellKey(c.col, c.row));

describe('area bulldoze on a real screen, made in code', () => {
  it('step 1: a press grabs with Bulldoze chosen, not with Paint, and not off the table', () => {
    const paint = editor('paint');
    paint.pointer('pointerdown', 1, FROM);
    expect(paint.s.area).toBeNull();
    expect(paint.s.orbit).toBe(true);
    const off = editor();
    off.pointer('pointerdown', 1, { col: 45, row: 5 });
    expect(off.s.area).toBeNull();
    expect(off.s.orbit).toBe(true);
    const on = editor();
    on.pointer('pointerdown', 1, FROM);
    expect(on.s.area).not.toBeNull();
    expect(on.s.orbit).toBe(false);
    on.pointer('pointerup', 1);
    expect(on.s.orbit).toBe(true);
  });

  it('step 2: dragging over part of Eastgate lights its whole platform and the trees and building, and the note counts them', () => {
    const e = editor();
    e.pointer('pointerdown', 1, FROM);
    e.pointer('pointermove', 1, TO);
    const box = areaRect(FROM, TO, sampleLayout.board);
    expect(e.s.area?.preview.rect).toEqual(box);
    const lit = e.pads();
    for (const key of platform(sampleLayout)) expect(lit).toContain(key);
    expect(lit).toContain(cellKey(33, 4));
    expect(lit).toContain(cellKey(31, 5));
    expect(e.world.getObjectByName(BULLDOZE_NAME)?.getObjectByName(BULLDOZE_AREA_NAME)).toBeDefined();
    expect(e.s.note).toBe(describeArea(previewArea(sampleLayout, box)));
    expect(e.s.note).toMatch(/3 trees, 1 building and 1 station will be removed\./);
    // Nothing is lifted while the box is held.
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    e.pointer('pointerup', 1);
  });

  it('step 3: letting go removes exactly what was lit as one step, and Undo gives back the very same layout, Redo clears it again', () => {
    const e = editor();
    e.pointer('pointerdown', 1, FROM);
    e.pointer('pointermove', 1, TO);
    const lit = e.pads();
    expect(lit.length).toBeGreaterThan(8);
    e.pointer('pointerup', 1);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.history.past[0]).toBe(sampleLayout);
    expect(e.s.orbit).toBe(true);
    expect(e.world.getObjectByName(BULLDOZE_NAME)).toBeUndefined();
    const after = e.s.draft;
    expect(stationsOf(after).map((st) => st.id)).not.toContain(EASTGATE);
    // The station's track outside the box stays.
    expect(after.pieces).toBe(sampleLayout.pieces);
    expect(after.scenery.length).toBe(sampleLayout.scenery.length - 4);
    expect(e.s.note).toBeNull();
    const undone = undo(e.s.history);
    expect(undone.present).toBe(sampleLayout);
    expect(redo(undone).present).toBe(after);
  });

  it('step 4: a second finger throws the box away: layout and history unchanged, the view free again', () => {
    const e = editor();
    e.pointer('pointerdown', 1, FROM);
    e.pointer('pointermove', 1, TO);
    e.pointer('pointerdown', 2, TO);
    expect(e.s.area).toBeNull();
    expect(e.s.orbit).toBe(true);
    expect(e.world.getObjectByName(BULLDOZE_NAME)).toBeUndefined();
    e.pointer('pointerup', 1);
    e.pointer('pointerup', 2);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
  });

  it('step 5: Escape then letting go changes nothing and the stale box is not committed, nor tapped', () => {
    const e = editor();
    e.pointer('pointerdown', 1, FROM);
    e.pointer('pointermove', 1, TO);
    e.escape();
    expect(e.s.area).toBeNull();
    expect(e.s.orbit).toBe(true);
    expect(e.world.getObjectByName(BULLDOZE_NAME)).toBeUndefined();
    e.pointer('pointermove', 1, { col: 20, row: 20 });
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    // The press's release counts as a changed drag, so the page skips its tap.
    expect(e.s.changed).toBe(true);
  });

  it('step 6: a box over the hill lights no square under it, and letting go keeps the hill and its tunnel', () => {
    const hill = must(sampleLayout.hill);
    const e = editor();
    e.pointer('pointerdown', 1, { col: hill.footprint.col - 1, row: hill.footprint.row - 1 });
    e.pointer('pointermove', 1, { col: hill.footprint.col + hill.footprint.cols, row: hill.footprint.row + hill.footprint.rows });
    for (const key of e.pads()) {
      const [col, row] = key.split(',').map(Number) as [number, number];
      const under = col >= hill.footprint.col && col < hill.footprint.col + hill.footprint.cols && row >= hill.footprint.row && row < hill.footprint.row + hill.footprint.rows;
      expect(under, key).toBe(false);
    }
    e.pointer('pointerup', 1);
    expect(e.s.draft.hill).toBe(sampleLayout.hill);
    const left = new Set(e.s.draft.pieces.map((p) => p.id));
    for (const id of hill.tunnel.pieceIds) expect(left.has(id), id).toBe(true);
  });

  it('step 7: moving past the table edge pins the box to the edge square', () => {
    const e = editor();
    e.pointer('pointerdown', 1, { col: 36, row: 20 });
    e.pointer('pointermove', 1, { col: 60, row: 40 });
    expect(e.s.area?.to).toEqual({ col: 39, row: 23 });
    expect(e.s.area?.preview.rect).toEqual({ col: 36, row: 20, cols: 4, rows: 4 });
    e.pointer('pointerup', 1);
  });

  it('step 9: a box over the station street lights every road square in it and the touched platform; letting go clears them and keeps the track outside, Undo puts it all back', () => {
    const from = { col: 14, row: 4 };
    const to = { col: 16, row: 8 };
    const box = areaRect(from, to, sampleLayout.board);
    const inBox = (c: Cell): boolean => c.col >= box.col && c.col < box.col + box.cols && c.row >= box.row && c.row < box.row + box.rows;
    const roadInBox = (sampleLayout.road ?? []).filter(inBox);
    expect(roadInBox.length).toBeGreaterThan(0);
    const touched = stationsOf(sampleLayout).filter((st) => stationCells(sampleLayout, st).some(inBox));
    expect(touched.length).toBeGreaterThan(0);

    const e = editor();
    e.pointer('pointerdown', 1, from);
    e.pointer('pointermove', 1, to);
    const lit = e.pads();
    for (const piece of roadInBox) expect(lit, piece.id).toContain(cellKey(piece.col, piece.row));
    for (const st of touched) for (const c of stationCells(sampleLayout, st)) expect(lit, st.id).toContain(cellKey(c.col, c.row));
    expect(e.s.note).toMatch(/road pieces/);
    expect(e.s.draft).toBe(sampleLayout);

    e.pointer('pointerup', 1);
    const after = e.s.draft;
    const roadLeft = new Set((after.road ?? []).map((p) => p.id));
    for (const piece of roadInBox) expect(roadLeft.has(piece.id), piece.id).toBe(false);
    const leftStations = stationsOf(after).map((st) => st.id);
    for (const st of touched) expect(leftStations).not.toContain(st.id);
    // A touched station's own track outside the box stays on the board.
    const piecesLeft = new Set(after.pieces.map((p) => p.id));
    for (const piece of sampleLayout.pieces) if (!inBox(piece)) expect(piecesLeft.has(piece.id), piece.id).toBe(true);
    expect(e.s.history.past).toHaveLength(1);
    expect(undo(e.s.history).present).toBe(sampleLayout);
  });

  it('step 8: a box over empty grass removes nothing, adds no step and says so; the layout saved after a clear loads back the same', () => {
    const e = editor();
    e.pointer('pointerdown', 1, { col: 0, row: 0 });
    expect(e.s.note).toBe('Nothing to clear there.');
    e.pointer('pointerup', 1);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.note).toBe('Nothing to clear there.');
    // The tap that follows a release which changed nothing is the same 1 x 1 answer.
    expect(applyTool(sampleLayout, 'bulldoze', { col: 0, row: 0 }).layout).toBe(sampleLayout);

    const f = editor();
    f.pointer('pointerdown', 1, FROM);
    f.pointer('pointermove', 1, TO);
    f.pointer('pointerup', 1);
    const decoded = decodeSavedLayout(encodeSavedLayout(f.s.draft));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind === 'layout') expect(decoded.layout).toEqual(f.s.draft);
  });
});
