/**
 * The move, flip and rename real-screen check (manual-check/2026-12-12-move-rename-flip-station), made in
 * code on the shipped map the app opens with. A click is the same `pickCell` + `pickStation` raycast the
 * canvas runs; the drag goes through the real `attachDrag` listener with the page's grab/move/end rules
 * (grab only on the picked station, each square worked out from the press-start layout, one undo step on
 * release, a second finger puts it back); the station row is the real `attachEditControls` on stand-in
 * elements (the suite has no DOM). What it cannot make — a real finger, the drawn lettering, a phone
 * keyboard — is left for a person.
 */
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentObjective } from './drive/objective';
import { planStationStops } from './drive/stationStops';
import { attachEditControls, type EditView } from './edit/controls';
import { attachDrag, type DragTarget } from './edit/dragListener';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { createHistory, type EditHistory, pushEdit, redo, undo } from './edit/history';
import { changePlatformLength, describeSelection, flipStation, keepSelection, moveStation, moveTap, platformLength, renameStation, selectedStation, type StationEdit, type StationSelection, stationAnchor, stationTap } from './edit/station';
import { goodsRun, sampleLayout } from './layouts/sample';
import { pickCell, pickStation } from './render/pick';
import { buildWorld, rebuildAll } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { walkMainRoute } from './track/mainRoute';
import { routeStart } from './track/route';
import { stationAt, stationRun, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles/controls.css', import.meta.url), 'utf8');
const reserved = [...goodsRun.stopIds, goodsRun.yardId];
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

/** A camera above the centre of a station's drawn group. */
function aboveDrawn(world: ReturnType<typeof buildWorld>, id: string): PerspectiveCamera {
  const holder = must(world.getObjectByName('stations')?.children.find((c) => c.name === id));
  const centre = holder.getWorldPosition(new Vector3());
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(centre.x, 12, centre.z);
  camera.up.set(0, 0, -1);
  camera.lookAt(centre.x, 0, centre.z);
  camera.updateMatrixWorld();
  return camera;
}

type Listener = (event: unknown) => void;
class Fake {
  readonly listeners = new Map<string, Listener>();
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly children: Fake[] = [];
  parent: Fake | null = null;
  submit: Fake | null = null;
  value = '';
  textContent = '';
  hidden = false;
  disabled = false;
  maxLength = -1;
  constructor(readonly tagName: string) {}
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(type: string, l: Listener): void {
    this.listeners.set(type, l);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  querySelector(selector: string): Fake | null {
    return selector === 'button[type="submit"]' ? this.submit : null;
  }
  querySelectorAll(): Fake[] {
    return [];
  }
  contains(): boolean {
    return false;
  }
  closest(): Fake | null {
    return null;
  }
  blur(): void {
    vi.stubGlobal('document', { activeElement: null });
  }
  focus(): void {
    vi.stubGlobal('document', { activeElement: this });
  }
}

beforeEach(() => {
  vi.stubGlobal('Element', Fake);
  vi.stubGlobal('HTMLElement', Fake);
  vi.stubGlobal('window', { addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal('document', { activeElement: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The editor as the page holds it on the shipped map with the Station tool chosen: the drawn world, the history,
 * the pick, Move armed or not, the orbit controls' switch, the real drag listener and the real station row.
 */
function editor() {
  const world = buildWorld(sampleLayout, { yardIds });
  const s = { history: createHistory(sampleLayout) as EditHistory, draft: sampleLayout, selected: null as StationSelection, moving: false, orbit: true, note: null as string | null };
  let camera = above(sampleLayout, { col: 0, row: 0 });
  const ndc = { x: 0, y: 0 };
  const show = (next: Layout): void => {
    if (next === s.draft) return;
    s.draft = next;
    rebuildAll(world, next, { yardIds });
  };
  // The station row: Move, Flip side, the rename form and its field.
  const row = { station: new Fake('DIV'), stationName: new Fake('OUTPUT'), moveStation: new Fake('BUTTON'), flipStation: new Fake('BUTTON'), platformShorter: new Fake('BUTTON'), platformLonger: new Fake('BUTTON'), platformLength: new Fake('OUTPUT'), renameForm: new Fake('FORM'), renameField: new Fake('INPUT') };
  row.renameForm.submit = new Fake('BUTTON');
  const render = (): void => {
    s.selected = keepSelection(s.draft, s.selected);
    if (s.selected === null) s.moving = false;
    const view: EditView = {
      editing: true, tool: 'station', layer: 'track', problems: '', note: s.note, canUndo: s.history.past.length > 0, canRedo: s.history.future.length > 0,
      hillHeight: null, confirming: false, boardSize: null, resizing: false, resize: null,
      stationName: selectedStation(s.draft, s.selected)?.name ?? null, stationLabel: describeSelection(s.draft, s.selected), stationMoving: s.moving, platform: platformLength(s.draft, s.selected),
    };
    ui.render(view);
  };
  const apply = (result: StationEdit): void => {
    s.selected = result.selected;
    s.note = result.note;
    if (result.layout !== s.draft) {
      s.history = pushEdit(s.history, result.layout);
      show(s.history.present);
    }
    render();
  };
  const ui = attachEditControls(row as unknown as Parameters<typeof attachEditControls>[0], {
    onToggle: () => undefined, onTool: () => undefined, onLayer: () => undefined, onHistory: () => undefined, onHillHeight: () => undefined, onHillStep: () => undefined,
    onClear: () => undefined, onConfirmClear: () => undefined, onCancelClear: () => undefined, onCancelDrag: () => undefined, onSizeStep: () => undefined, onResize: () => undefined,
    onResizeStep: () => undefined, onConfirmResize: () => undefined, onCancelResize: () => undefined, onRemoveStation: () => undefined,
    onMoveStation: () => {
      s.moving = !s.moving;
      render();
    },
    onFlipStation: () => apply(flipStation(s.draft, s.selected)),
    onRenameStation: (raw) => apply(renameStation(s.draft, s.selected, raw)),
    onPlatformLength: (delta) => apply(changePlatformLength(s.draft, s.selected, delta)),
  });
  // The canvas tap, as the page runs it with the Station tool.
  const tap = (cam: PerspectiveCamera): void => {
    camera = cam;
    const cell = pickCell(camera, ndc, s.draft, world.position);
    const pickedId = pickStation(camera, ndc, world);
    if (s.moving) {
      const moved = moveTap(s.draft, cell, s.selected, { pickedId });
      s.moving = moved.moving;
      apply(moved);
    } else apply(stationTap(s.draft, cell, s.selected, { pickedId, reserved }));
  };
  // The station drag, through the real listener, with the page's rules.
  const canvas = new Map<string, (event: PointerEvent) => void>();
  const target: DragTarget = { addEventListener: (type, l) => canvas.set(type, l as (event: PointerEvent) => void), removeEventListener: (type) => canvas.delete(type) };
  let drag: { start: Layout; id: string; anchor: number | undefined; result: Layout } | null = null;
  attachDrag(target, {
    grab() {
      const id = s.selected;
      if (id === null || !selectedStation(s.draft, id)) return false;
      const cell = pickCell(camera, ndc, s.draft, world.position);
      if (pickStation(camera, ndc, world) !== id && (!cell || stationAt(s.draft, cell)?.id !== id)) return false;
      s.orbit = false;
      s.moving = false;
      drag = { start: s.draft, id, anchor: stationAnchor(s.draft, id, cell), result: s.draft };
      return true;
    },
    move() {
      if (!drag) return;
      const cell = pickCell(camera, ndc, s.draft, world.position);
      if (!cell) return;
      const out = moveStation(drag.start, drag.id, cell, drag.anchor);
      if (out.note !== null || out.layout === drag.result) return;
      drag = { ...drag, result: out.layout };
      show(out.layout);
    },
    end(how) {
      if (!drag) return;
      const { start, result } = drag;
      drag = null;
      s.orbit = true;
      if (how === 'release' && result !== start) s.history = pushEdit(s.history, result);
      show(how === 'release' ? result : start);
      render();
    },
  });
  const pointer = (type: string, id = 1, cam?: PerspectiveCamera): void => {
    if (cam) camera = cam;
    canvas.get(type)?.({ type, pointerId: id, button: 0, isPrimary: id === 1, clientX: 0, clientY: 0, pointerType: 'touch' } as unknown as PointerEvent);
  };
  const history = (action: 'undo' | 'redo'): void => {
    s.history = action === 'undo' ? undo(s.history) : redo(s.history);
    show(s.history.present);
    render();
  };
  return { world, s, row, tap, pointer, history, render, above: (cell: Cell) => above(s.draft, cell), aboveDrawn: (id: string) => aboveDrawn(world, id) };
}

const run = (layout: Layout, id: string) => must(stationRun(layout, must(stationsOf(layout).find((st) => st.id === id)))).map((p) => `${p.col},${p.row}`);

describe('move, flip and rename on a real screen, made in code', () => {
  it("step 1: a click on Eastgate's drawn platform picks it and the name field shows Eastgate", () => {
    const e = editor();
    e.render();
    expect(e.row.renameField.disabled).toBe(true);
    e.tap(e.aboveDrawn(EASTGATE));
    expect(e.s.selected).toBe(EASTGATE);
    expect(e.row.renameField.value).toBe('Eastgate');
    expect(e.row.renameField.disabled).toBe(false);
    expect(e.row.moveStation.disabled).toBe(false);
    expect(e.row.flipStation.disabled).toBe(false);
  });

  it('step 2: pressed and dragged along the track and onto another straight, it follows, stays eight long and lands where let go; the view stays still', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    expect(run(e.s.draft, EASTGATE)).toHaveLength(8);
    // Press on the platform's track square at its east end (col 35), drag west along the line.
    e.pointer('pointerdown', 1, e.above({ col: 35, row: 1 }));
    expect(e.s.orbit).toBe(false);
    e.pointer('pointermove', 1, e.above({ col: 34, row: 1 }));
    expect(run(e.s.draft, EASTGATE)).toEqual(['27,1', '28,1', '29,1', '30,1', '31,1', '32,1', '33,1', '34,1']);
    e.pointer('pointermove', 1, e.above({ col: 33, row: 1 }));
    expect(run(e.s.draft, EASTGATE)).toEqual(['26,1', '27,1', '28,1', '29,1', '30,1', '31,1', '32,1', '33,1']);
    // Over a curve or the grass the preview stays at the last straight it could stand on.
    e.pointer('pointermove', 1, e.above({ col: 25, row: 1 }));
    expect(run(e.s.draft, EASTGATE)).toEqual(['26,1', '27,1', '28,1', '29,1', '30,1', '31,1', '32,1', '33,1']);
    // Onto the long north-south straight in column 20 (rows 14 to 21), grabbed by its last square.
    e.pointer('pointermove', 1, e.above({ col: 20, row: 21 }));
    expect(run(e.s.draft, EASTGATE)).toEqual(['20,14', '20,15', '20,16', '20,17', '20,18', '20,19', '20,20', '20,21']);
    expect(e.s.history.past).toHaveLength(0);
    e.pointer('pointerup', 1);
    expect(e.s.orbit).toBe(true);
    expect(e.s.history.past).toHaveLength(1);
    expect(run(e.s.history.present, EASTGATE)).toHaveLength(8);
    expect(must(stationsOf(e.s.history.present).find((st) => st.id === EASTGATE)).name).toBe('Eastgate');
    // Drawn where it landed.
    const centre = must(e.world.getObjectByName('stations')?.children.find((c) => c.name === EASTGATE)).getWorldPosition(new Vector3());
    const { width } = boardSize(e.s.draft);
    expect(Math.abs(centre.x - (20.5 - width / 2))).toBeLessThan(2);
  });

  it('step 3: Undo puts it back, Redo brings the move again', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    const before = run(e.s.draft, EASTGATE);
    e.pointer('pointerdown', 1, e.above({ col: 35, row: 1 }));
    e.pointer('pointermove', 1, e.above({ col: 20, row: 21 }));
    e.pointer('pointerup', 1);
    const after = run(e.s.draft, EASTGATE);
    e.history('undo');
    expect(run(e.s.draft, EASTGATE)).toEqual(before);
    expect(e.s.selected).toBe(EASTGATE);
    e.history('redo');
    expect(run(e.s.draft, EASTGATE)).toEqual(after);
  });

  it('step 4: Flip side puts platform, building and sign on the other side of the track', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    e.pointer('pointerdown', 1, e.above({ col: 35, row: 1 }));
    e.pointer('pointermove', 1, e.above({ col: 20, row: 21 }));
    e.pointer('pointerup', 1);
    const drawnX = (): number => must(e.world.getObjectByName('stations')?.children.find((c) => c.name === EASTGATE)).getWorldPosition(new Vector3()).x;
    const trackX = 20.5 - boardSize(e.s.draft).width / 2;
    const side = must(stationsOf(e.s.draft).find((st) => st.id === EASTGATE)).side;
    const wasOn = Math.sign(drawnX() - trackX);
    e.row.flipStation.listeners.get('click')?.({});
    const flipped = must(stationsOf(e.s.draft).find((st) => st.id === EASTGATE));
    expect(flipped.side).not.toBe(side);
    expect(Math.sign(drawnX() - trackX)).toBe(-wasOn);
    expect(e.s.history.past).toHaveLength(2);
  });

  it('step 5: typed Hilltop and Enter renames it, the sign reads HILLTOP, and after Done editing the Objective names Hilltop', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    e.row.renameField.focus();
    e.row.renameField.value = 'Hilltop';
    let prevented = false;
    e.row.renameForm.listeners.get('submit')?.({ preventDefault: () => (prevented = true) });
    expect(prevented).toBe(true);
    const layout = e.s.history.present;
    const renamed = must(stationsOf(layout).find((st) => st.id === EASTGATE));
    expect(renamed.name).toBe('Hilltop');
    expect(e.row.renameField.value).toBe('Hilltop');
    // The sign letters the name in capitals.
    expect(renamed.name.toUpperCase()).toBe('HILLTOP');
    // Done editing is allowed, and the game's stop for Eastgate's id is now called Hilltop.
    expect(canLeaveEditing(checkLayout(layout))).toBe(true);
    const planned = planStationStops(layout, walkMainRoute(layout, must(routeStart(layout))), goodsRun);
    expect(planned.stopById.get(EASTGATE)?.station.name).toBe('Hilltop');
    expect(currentObjective('passenger', planned.delivery, planned.stopById.get(EASTGATE)?.station.name).instruction).toBe('Stop at Hilltop to pick up passengers');
  });

  it('step 6 (phone): a second finger mid-drag sends the station back and records nothing', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    const before = run(e.s.draft, EASTGATE);
    e.pointer('pointerdown', 1, e.above({ col: 35, row: 1 }));
    e.pointer('pointermove', 1, e.above({ col: 33, row: 1 }));
    expect(run(e.s.draft, EASTGATE)).not.toEqual(before);
    e.pointer('pointerdown', 2);
    expect(run(e.s.draft, EASTGATE)).toEqual(before);
    expect(e.s.history.past).toHaveLength(0);
    expect(e.s.orbit).toBe(true);
  });

  it('step 6 (phone): Move pressed, then a tap on a straight moves it there and Move un-presses', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    e.row.moveStation.listeners.get('click')?.({});
    expect(e.row.moveStation.attributes['aria-pressed']).toBe('true');
    e.tap(e.above({ col: 20, row: 17 }));
    expect(run(e.s.draft, EASTGATE)).toEqual(['20,14', '20,15', '20,16', '20,17', '20,18', '20,19', '20,20', '20,21']);
    expect(e.s.moving).toBe(false);
    expect(e.row.moveStation.attributes['aria-pressed']).toBe('false');
  });

  it('step 6 (phone): the name field does not make the page zoom, and the keyboard key is Done and submits the form', () => {
    // iOS zooms into a focused field whose text is under 16px.
    const rule = must(css.match(/#edit #edit-station-rename \{[^}]*\}/)?.[0]);
    expect(rule).toMatch(/font-size:\s*max\(1rem, 16px\)/);
    const form = must(html.match(/<form id="edit-rename"[\s\S]*?<\/form>/)?.[0]);
    expect(form).toMatch(/<input type="text" id="edit-station-rename"[^>]*enterkeyhint="done"/);
    expect(form).toMatch(/<button type="submit"/);
  });
});

describe('platform length on a phone, made in code (manual-check/2026-12-12-platform-length)', () => {
  it('step 6: Shorter and Longer sit in the wrapping station row after the name field, finger-sized', () => {
    const row = must(html.match(/<div class="edit-station"[^>]*>[\s\S]*?<div class="edit-actions">/)?.[0]);
    const form = row.indexOf('id="edit-rename"');
    expect(form).toBeGreaterThan(-1);
    expect(row.indexOf('id="edit-platform-shorter"')).toBeGreaterThan(form);
    expect(row.indexOf('id="edit-platform-longer"')).toBeGreaterThan(row.indexOf('id="edit-platform-shorter"'));
    expect(must(css.match(/#edit \.edit-station \{[^}]*\}/)?.[0])).toMatch(/flex-wrap:\s*wrap/);
    const target = must(css.match(/[^}]*#edit #edit-platform-shorter,[^{]*\{[^}]*\}/)?.[0]);
    expect(target).toMatch(/#edit #edit-platform-longer/);
    expect(target).toMatch(/min-height:\s*3rem/);
    expect(target).toMatch(/min-width:\s*3rem/);
  });

  it('step 7: Longer grows the platform one square; a one-finger drag on the grass moves the view and leaves the platform', () => {
    const e = editor();
    e.tap(e.aboveDrawn(EASTGATE));
    expect(run(e.s.draft, EASTGATE)).toHaveLength(8);
    e.row.platformLonger.listeners.get('click')?.({});
    expect(run(e.s.draft, EASTGATE)).toHaveLength(9);
    expect(e.row.platformLength.textContent).toBe('Platform: 9 squares');
    const grown = run(e.s.draft, EASTGATE);
    const past = e.s.history.past.length;
    // Grass well away from any track: the drag is not grabbed, so the orbit controls keep the gesture.
    const grass = { col: 2, row: 10 };
    expect(stationAt(e.s.draft, grass)).toBeUndefined();
    e.pointer('pointerdown', 1, e.above(grass));
    expect(e.s.orbit).toBe(true);
    e.pointer('pointermove', 1, e.above({ col: 4, row: 12 }));
    e.pointer('pointerup', 1);
    expect(e.s.orbit).toBe(true);
    expect(run(e.s.draft, EASTGATE)).toEqual(grown);
    expect(e.s.history.past).toHaveLength(past);
    expect(e.s.selected).toBe(EASTGATE);
  });
});
