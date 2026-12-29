/**
 * The Slope tool's success criterion, made in code on the shipped map the app opens with. The press and the
 * stretch's end are the same `pickCell` / `pickBoardPoint` raycasts the canvas runs, through a camera straight
 * above a chosen square; the drag goes through the real `attachDrag` listener with the page's grab/move/end
 * rules (grab only with Slope chosen and on the table, the stretch worked out from the press-start layout, the
 * see-through drawing through `createStrokeGhost`, one undo step on release, a second finger, a broken-off press
 * or Escape changes nothing). What it cannot make — a real mouse or finger, how the heights read on the drawn
 * table — is left for a person.
 */
import { type BufferGeometry, InstancedMesh, type Mesh, type Object3D, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { clampedCellAt } from './edit/bulldoze';
import { attachDrag, type DragEnd, type DragTarget } from './edit/dragListener';
import { applyTool, checkLayout, canLeaveEditing, type Tool } from './edit/edit';
import { editActionForKey } from './edit/keys';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { describeSlopePreview, previewSlope, type SlopeMode } from './edit/slope';
import { changePlatformLength, placeStation, SLOPED_STATION_NOTE, stationTap } from './edit/station';
import type { StrokePreview } from './edit/strokePreview';
import { goodsRun, sampleLayout, southRise } from './layouts/sample';
import { GHOST_NAME } from './render/ghost';
import { buildHighlights, hillLift, REFUSED_PREFIX } from './render/highlight';
import { pickBoardPoint, pickCell } from './render/pick';
import { createStrokeGhost } from './render/strokeGhost';
import { buildWorld, rebuildEditable } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { endLevels, isRaised } from './track/grade';
import { cellKey } from './track/pieces';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const yardIds = [goodsRun.yardId];
const SOUTHMOOR = 'station-3';
const ROW = 22;
const WEST_FOOT = { col: 14, row: ROW };
const EAST_FOOT = { col: 19, row: ROW };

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

/** A size that follows the drawn pieces: every vertex and every instance under the root. */
function weight(root: Object3D | undefined): number {
  let total = 0;
  root?.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    if (mesh.geometry) total += ((mesh.geometry as BufferGeometry).getAttribute('position')?.count ?? 0) + ((node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 0);
  });
  return total;
}

/** The editor as the page holds it on the shipped map with a tool chosen: the world, the history, the pick, the real drag listener. */
function editor(tool: Tool = 'slope', mode: SlopeMode = 'raise', from: Layout = sampleLayout) {
  const world = buildWorld(from, { yardIds });
  const ghost = createStrokeGhost(world);
  const s = {
    history: createHistory(from) as EditHistory,
    draft: from,
    tool,
    mode,
    orbit: true,
    note: null as string | null,
    changed: false,
    refused: [] as Cell[],
    slope: null as { start: Layout; from: Cell; to: Cell; preview: StrokePreview } | null,
  };
  let camera = above(from, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const show = (): void => {
    if (!s.slope) return;
    s.refused = [...s.slope.preview.refused];
    ghost.show(s.slope.preview, 'track');
    s.note = describeSlopePreview(s.slope.preview, s.mode);
  };
  const finish = (how: DragEnd): void => {
    if (!s.slope) return;
    const { start, preview } = s.slope;
    s.slope = null;
    s.refused = [];
    s.orbit = true;
    const disturbed = ghost.drop();
    if (how === 'release' && preview.result.layout !== start) {
      s.changed = true;
      s.history = pushEdit(s.history, preview.result.layout);
      s.draft = preview.result.layout;
      rebuildEditable(world, s.draft, ['track']);
      s.note = null;
      return;
    }
    s.note = how === 'release' ? preview.result.note : null;
    if (disturbed) rebuildEditable(world, start, [disturbed]);
  };
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  attachDrag(target, {
    grab() {
      if (s.slope || s.tool !== 'slope') return false;
      const press = pickCell(camera, ndc, s.draft, world.position);
      if (!press) return false;
      s.orbit = false;
      s.slope = { start: s.draft, from: press, to: press, preview: previewSlope(s.draft, press, press, s.mode) };
      show();
      return true;
    },
    move() {
      if (!s.slope) return;
      const point = pickBoardPoint(camera, ndc, world.position);
      const to = point ? clampedCellAt(point, s.draft.board) : null;
      if (!to || (to.col === s.slope.to.col && to.row === s.slope.to.row)) return;
      s.slope = { ...s.slope, to, preview: previewSlope(s.slope.start, s.slope.from, to, s.mode) };
      show();
    },
    end: finish,
  });
  const pointer = (type: string, id = 1, cell?: Cell): void => {
    if (cell) camera = above(s.draft, cell);
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  /** Escape, as the page's `onCancelDrag` runs it: the stretch goes, and the press still held must not become a tap. */
  const escape = (): void => {
    if (!s.slope) return;
    finish('cancel');
    s.changed = true;
  };
  /** One whole drag from `from` to `to`. */
  const drag = (from: Cell, to: Cell): void => {
    pointer('pointerdown', 1, from);
    pointer('pointermove', 1, to);
    pointer('pointerup', 1);
  };
  const solid = (): number => weight(world.getObjectByName('track'));
  const pads = (): string[] => buildHighlights([], hillLift(s.draft), s.refused).children.map((c) => c.name).filter((n) => n.startsWith(REFUSED_PREFIX)).map((n) => n.slice(REFUSED_PREFIX.length));
  const ghostGroup = (): Object3D | undefined => world.getObjectByName(GHOST_NAME);
  return { world, s, pointer, escape, drag, solid, pads, ghostGroup };
}

/** The heights along the hump's row, west to east: both ends of every piece. */
function heights(layout: Layout): number[] {
  const ids = southRise.pieceIds;
  const pieces = ids.map((id) => must(layout.pieces.find((p) => p.id === id)));
  return [...pieces.map((p) => must(endLevels(p)[0])), must(endLevels(must(pieces.at(-1)))[1])];
}

describe('the Slope tool on a real screen, made in code', () => {
  it('step 1: a press grabs with Slope chosen, not with Paint, and not off the table', () => {
    const paint = editor('paint');
    paint.pointer('pointerdown', 1, WEST_FOOT);
    expect(paint.s.slope).toBeNull();
    expect(paint.s.orbit).toBe(true);
    const off = editor();
    off.pointer('pointerdown', 1, { col: 45, row: 5 });
    expect(off.s.slope).toBeNull();
    expect(off.s.orbit).toBe(true);
    const bulldoze = editor('bulldoze');
    bulldoze.pointer('pointerdown', 1, WEST_FOOT);
    expect(bulldoze.s.slope).toBeNull();
    const on = editor();
    on.pointer('pointerdown', 1, WEST_FOOT);
    expect(on.s.slope).not.toBeNull();
    expect(on.s.orbit).toBe(false);
    on.pointer('pointerup', 1);
    expect(on.s.orbit).toBe(true);
  });

  it('step 2: dragging with Lower shows the stretch see-through at its new heights before letting go', () => {
    const e = editor('slope', 'lower');
    const before = e.solid();
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, EAST_FOOT);
    expect(e.ghostGroup()).toBeDefined();
    expect(weight(e.ghostGroup())).toBeGreaterThan(0);
    // The old pieces are out of the solid drawing under their ghost.
    expect(e.solid()).toBeLessThan(before);
    expect(e.s.note).toBe('Lowering 2 pieces — the top will be 2 steps up.');
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    e.pointer('pointerup', 1);
  });

  it('step 3: a drag onto the platform lights its squares red, says why, and letting go changes nothing', () => {
    const e = editor('slope', 'lower');
    const before = e.solid();
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, { col: 12, row: ROW });
    expect(e.s.slope?.preview.refused).toEqual([{ col: 12, row: ROW }, { col: 13, row: ROW }]);
    expect(e.pads()).toEqual([cellKey(12, ROW), cellKey(13, ROW)]);
    expect(e.s.note).toBe("2 squares can't slope: A platform's track must stay flat.");
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solid()).toBe(before);
    expect(e.pads()).toEqual([]);
    expect(e.s.note).toBe("A platform's track must stay flat.");
  });

  it('step 4: letting go builds exactly what was shown as one step; the railway passes the check; three Lower drags flatten it; a Raise builds a plain hump; Undo gives back the same objects', () => {
    const e = editor('slope', 'lower');
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, EAST_FOOT);
    const shown = must(e.s.slope).preview.result.layout;
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(shown);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.s.history.past[0]).toBe(sampleLayout);
    expect(e.s.orbit).toBe(true);
    expect(e.ghostGroup()).toBeUndefined();
    expect(heights(e.s.draft)).toEqual([0, 1, 2, 2, 2, 1, 0]);
    const check = checkLayout(e.s.draft);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    // The solid drawing again holds every piece.
    expect(e.solid()).toBeGreaterThan(0);

    e.drag(WEST_FOOT, EAST_FOOT);
    e.drag(WEST_FOOT, EAST_FOOT);
    expect(heights(e.s.draft)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    for (const id of southRise.pieceIds) {
      const piece = must(e.s.draft.pieces.find((p) => p.id === id));
      expect(isRaised(piece)).toBe(false);
      expect('level' in piece || 'rise' in piece).toBe(false);
    }
    expect(e.s.history.past).toHaveLength(3);

    e.s.mode = 'raise';
    e.drag(EAST_FOOT, WEST_FOOT);
    expect(heights(e.s.draft)).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect(canLeaveEditing(checkLayout(e.s.draft))).toBe(true);

    let history = e.s.history;
    const objects: Layout[] = [];
    while (history.past.length > 0) {
      history = undo(history);
      objects.push(history.present);
    }
    expect(objects.at(-1)).toBe(sampleLayout);
  });

  it('step 5: the Station tool will not build on the raised track, and Southmoor cannot grow onto it', () => {
    const e = editor('slope', 'raise');
    e.drag(WEST_FOOT, EAST_FOOT);
    const after = e.s.draft;
    expect(heights(after).some((h) => h > 0)).toBe(true);
    const tapped = stationTap(after, { col: 16, row: ROW }, null);
    expect(tapped.layout).toBe(after);
    expect(tapped.note).toBe(SLOPED_STATION_NOTE);
    expect(placeStation(after, { col: 16, row: ROW }).layout.structures).toBe(after.structures);
    // However often Longer is pressed, the platform grows away from the hump, never onto it.
    let grown = after;
    for (let i = 0; i < 6; i += 1) grown = changePlatformLength(grown, SOUTHMOOR, 1).layout;
    const station = must((grown.structures ?? []).find((st) => st.id === SOUTHMOOR));
    for (const id of southRise.pieceIds) expect(station.pieceIds).not.toContain(id);
    expect(station.pieceIds.length).toBeGreaterThan(8);
    // A tap with the tool itself changes nothing and never lifts the track.
    expect(applyTool(after, 'slope', { col: 16, row: ROW }).layout).toBe(after);
  });

  it('step 6: a second finger throws the stretch away: layout and history unchanged, the ghost gone, the solid drawing as it was', () => {
    const e = editor('slope', 'lower');
    const before = e.solid();
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, EAST_FOOT);
    expect(e.solid()).toBeLessThan(before);
    e.pointer('pointerdown', 2, EAST_FOOT);
    expect(e.s.slope).toBeNull();
    expect(e.s.orbit).toBe(true);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solid()).toBe(before);
    e.pointer('pointerup', 1);
    e.pointer('pointerup', 2);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
  });

  it('step 7: a cancelled press, and Escape then letting go, change nothing', () => {
    const e = editor('slope', 'lower');
    const before = e.solid();
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, EAST_FOOT);
    e.pointer('pointercancel', 1);
    expect(e.s.slope).toBeNull();
    expect(e.solid()).toBe(before);

    const f = editor('slope', 'lower');
    f.pointer('pointerdown', 1, WEST_FOOT);
    f.pointer('pointermove', 1, EAST_FOOT);
    f.escape();
    expect(f.s.slope).toBeNull();
    expect(f.ghostGroup()).toBeUndefined();
    expect(f.solid()).toBe(before);
    f.pointer('pointermove', 1, { col: 3, row: ROW });
    f.pointer('pointerup', 1);
    expect(f.s.draft).toBe(sampleLayout);
    expect(f.s.history.past).toHaveLength(0);
    // The press's release counts as a changed drag, so the page skips its tap.
    expect(f.s.changed).toBe(true);
  });

  it('step 8: what is saved after a slope loads back with the same heights', () => {
    const e = editor('slope', 'lower');
    e.drag(WEST_FOOT, EAST_FOOT);
    const decoded = decodeSavedLayout(encodeSavedLayout(e.s.draft));
    expect(decoded.kind).toBe('layout');
    if (decoded.kind === 'layout') {
      expect(decoded.layout).toEqual(e.s.draft);
      expect(heights(decoded.layout)).toEqual(heights(e.s.draft));
    }
  });

  it('step 9: a press on a flat stretch away from the stations and a slide along it builds a small hump, and a drag over grass with no track refuses', () => {
    const e = editor('slope', 'raise');
    // Three flat straights on the south line west of Southmoor's platform, between a curve and the platform.
    e.pointer('pointerdown', 1, { col: 3, row: ROW });
    e.pointer('pointermove', 1, { col: 5, row: ROW });
    expect(e.s.note).toBe('Raising 3 pieces — the top will be 1 step up.');
    expect(e.pads()).toEqual([]);
    e.pointer('pointerup', 1);
    expect(e.s.history.past).toHaveLength(1);
    expect(checkLayout(e.s.draft).issues).toEqual([]);

    const grass = editor('slope', 'raise');
    grass.pointer('pointerdown', 1, { col: 0, row: 0 });
    grass.pointer('pointermove', 1, { col: 4, row: 0 });
    expect(grass.s.slope?.preview.refused.length).toBe(5);
    expect(grass.s.note).toMatch(/can't slope: There is no track there to slope\./);
    grass.pointer('pointerup', 1);
    expect(grass.s.history.past).toHaveLength(0);
  });
});

/**
 * The autopilot's manual check (manual-check/2026-12-13-slope-tool/check.md), walked in its own order on one
 * editor, so each step starts from what the step before it left: the keys, Lower, a held drag, Escape, a
 * real drag, the platform refusal, Undo, then the touch steps on a flat straight. What only a real screen
 * and a real finger show — how it reads, how easy the buttons are to hit — stays with a person.
 */
describe('the Slope manual check, step by step in its own order', () => {
  it('steps 1–4 (mouse): G picks Slope with Raise, Lower shows the hump one step lower, Escape keeps it, a drag lowers it, the platform refuses, Undo brings it back', () => {
    // 1. Edit layout, then G: the Slope tool is chosen, and the page opens it on Raise.
    expect(editActionForKey({ key: 'g' } as KeyboardEvent)).toEqual({ type: 'tool', tool: 'slope' });
    const e = editor('slope', 'raise');
    const original = heights(sampleLayout);
    expect(Math.max(...original)).toBeGreaterThan(0);
    const before = e.solid();

    // 2. Press Lower, drag foot to foot without letting go: see-through, one step lower, a count line.
    e.s.mode = 'lower';
    e.pointer('pointerdown', 1, WEST_FOOT);
    e.pointer('pointermove', 1, EAST_FOOT);
    expect(weight(e.ghostGroup())).toBeGreaterThan(0);
    const shown = heights(must(e.s.slope).preview.result.layout);
    expect(Math.max(...shown)).toBe(Math.max(...original) - 1);
    expect(e.s.note).toMatch(/^Lowering \d+ pieces? — the top will be \d+ steps? up\.$/);
    expect(e.s.draft).toBe(sampleLayout);

    // 3. Escape, then let go: nothing changes.
    e.escape();
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(sampleLayout);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solid()).toBe(before);
    // Drag again and let go: the hump is one step lower, and solid.
    e.drag(WEST_FOOT, EAST_FOOT);
    expect(heights(e.s.draft)).toEqual(shown);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.solid()).toBeGreaterThan(0);
    const lowered = e.s.draft;

    // 4. Drag from the hump west into Southmoor's platform: the platform squares glow red; let go and nothing changes.
    e.pointer('pointerdown', 1, EAST_FOOT);
    e.pointer('pointermove', 1, { col: 12, row: ROW });
    expect(e.pads()).toEqual([cellKey(12, ROW), cellKey(13, ROW)]);
    const station = must((sampleLayout.structures ?? []).find((st) => st.id === SOUTHMOOR));
    for (const key of e.pads()) {
      const [col, row] = key.split(',').map(Number);
      const piece = must(sampleLayout.pieces.find((p) => p.col === col && p.row === row));
      expect(station.pieceIds).toContain(piece.id);
    }
    e.pointer('pointerup', 1);
    expect(e.s.draft).toBe(lowered);
    expect(e.s.history.past).toHaveLength(1);
    expect(e.pads()).toEqual([]);
    // Undo: the hump is back.
    e.s.history = undo(e.s.history);
    e.s.draft = e.s.history.present;
    expect(e.s.draft).toBe(sampleLayout);
    expect(heights(e.s.draft)).toEqual(original);
  });

  it('steps 5–6 (touch): Raise and one finger grow a see-through hump with the view held still; a second finger drops it; slide and lift builds it; Lower and slide flattens it', () => {
    const flat = [{ col: 3, row: ROW }, { col: 5, row: ROW }] as const;
    const pieceIds = [3, 4, 5].map((col) => must(sampleLayout.pieces.find((p) => p.col === col && p.row === ROW)).id);
    const raised = (layout: Layout): boolean => pieceIds.some((id) => isRaised(must(layout.pieces.find((p) => p.id === id))));
    const e = editor('slope', 'raise');
    const before = e.solid();
    expect(raised(sampleLayout)).toBe(false);

    // 5. One finger slides along the flat straight: a see-through hump grows, and the view does not turn.
    e.pointer('pointerdown', 1, flat[0]);
    expect(e.s.orbit).toBe(false);
    e.pointer('pointermove', 1, flat[1]);
    expect(weight(e.ghostGroup())).toBeGreaterThan(0);
    expect(raised(must(e.s.slope).preview.result.layout)).toBe(true);
    expect(e.s.orbit).toBe(false);
    expect(e.s.draft).toBe(sampleLayout);

    // 6. A second finger: the hump vanishes and the view is free again.
    e.pointer('pointerdown', 2, flat[1]);
    expect(e.s.slope).toBeNull();
    expect(e.ghostGroup()).toBeUndefined();
    expect(e.s.orbit).toBe(true);
    expect(e.solid()).toBe(before);
    e.pointer('pointerup', 1);
    e.pointer('pointerup', 2);
    expect(e.s.draft).toBe(sampleLayout);
    // Slide and lift: a solid hump.
    e.drag(flat[0], flat[1]);
    expect(raised(e.s.draft)).toBe(true);
    expect(e.ghostGroup()).toBeUndefined();
    expect(checkLayout(e.s.draft).issues).toEqual([]);
    // Lower and slide: it is flat again.
    e.s.mode = 'lower';
    e.drag(flat[0], flat[1]);
    expect(raised(e.s.draft)).toBe(false);
    expect(e.s.history.past).toHaveLength(2);
  });
});
