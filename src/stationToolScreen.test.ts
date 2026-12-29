/**
 * The Station tool's real-screen check (manual-check/2026-12-12-station-tool-real-screen), made in code
 * on the shipped map the app opens with: the strip's button and key, a tap landing on the drawn world
 * (the same `pickCell` + `pickStation` raycasts the canvas tap runs), the amber selection pads, the
 * station row's line, Remove station with Undo, Done editing and the Objective, and a one-finger drag
 * that must not count as a tap. What it cannot make — how the glow looks, a real finger — is left for a person.
 */
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { currentObjective } from './drive/objective';
import { planStationStops } from './drive/stationStops';
import { attachTap, type TapTarget } from './drive/tapListener';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { createHistory, pushEdit, undo } from './edit/history';
import { editActionForKey } from './edit/keys';
import { describeSelection, keepSelection, removeStation, type StationSelection, stationTap } from './edit/station';
import { goodsRun, sampleLayout } from './layouts/sample';
import { buildSelection } from './render/highlight';
import { pickCell, pickStation } from './render/pick';
import { buildWorld, rebuildAll } from './render/world';
import { boardSize, type Cell } from './track/geometry';
import { walkMainRoute } from './track/mainRoute';
import { cellKey } from './track/pieces';
import { routeStart } from './track/route';
import { stationCells, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles/controls.css', import.meta.url), 'utf8');
const reserved = [...goodsRun.stopIds, goodsRun.yardId];
const yardIds = [goodsRun.yardId];

/** A camera straight above board square (col, row), looking down: a click there is NDC (0, 0). */
function above(layout: Layout, cell: Cell): PerspectiveCamera {
  const { width, depth } = boardSize(layout);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(cell.col + 0.5 - width / 2, 12, cell.row + 0.5 - depth / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(cell.col + 0.5 - width / 2, 0, cell.row + 0.5 - depth / 2);
  camera.updateMatrixWorld();
  return camera;
}

/** The editor as the app holds it: the drawn world, the history and the picked station; `click` is the canvas tap. */
function editor() {
  const world = buildWorld(sampleLayout, { yardIds });
  const state = { history: createHistory(sampleLayout), selected: null as StationSelection };
  const click = (camera: PerspectiveCamera): void => {
    const ndc = { x: 0, y: 0 };
    const draft = state.history.present;
    const cell = pickCell(camera, ndc, draft, world.position);
    const result = stationTap(draft, cell, state.selected, { pickedId: pickStation(camera, ndc, world), reserved });
    state.selected = result.selected;
    if (result.layout !== draft) {
      state.history = pushEdit(state.history, result.layout);
      rebuildAll(world, state.history.present, { yardIds });
    }
  };
  const clickSquare = (cell: Cell) => click(above(state.history.present, cell));
  const undoOnce = (): void => {
    state.history = undo(state.history);
    state.selected = keepSelection(state.history.present, state.selected);
    rebuildAll(world, state.history.present, { yardIds });
  };
  const remove = (): void => {
    const result = removeStation(state.history.present, state.selected);
    state.selected = result.selected;
    if (result.layout !== state.history.present) {
      state.history = pushEdit(state.history, result.layout);
      rebuildAll(world, state.history.present, { yardIds });
    }
  };
  /** The amber pads the app would draw for the pick: one per platform square. */
  const glow = (): string[] => {
    const picked = stationsOf(state.history.present).find((s) => s.id === state.selected);
    return picked ? buildSelection(stationCells(state.history.present, picked)).children.map((c) => c.name).sort() : [];
  };
  return { world, state, click, clickSquare, undoOnce, remove, glow };
}

/** The flat straights at the west end of the shipped map's south line (east of them Southmoor, then the hump): grass to their south, nothing on the squares a platform takes there. */
const SOUTH_STRAIGHT: Cell = { col: 4, row: 22 };

/** The centre of a station's drawn building/platform group, for a camera above it. */
function cameraOnDrawnStation(world: ReturnType<typeof buildWorld>, id: string): PerspectiveCamera {
  const holder = must(world.getObjectByName('stations')?.children.find((c) => c.name === id));
  const centre = holder.getWorldPosition(new Vector3());
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(centre.x, 12, centre.z);
  camera.up.set(0, 0, -1);
  camera.lookAt(centre.x, 0, centre.z);
  camera.updateMatrixWorld();
  return camera;
}

describe('the Station tool on a real screen, made in code', () => {
  it('step 2: Station sits in the tool strip with key N, and N picks the Station tool', () => {
    const strip = must(html.match(/<div class="edit-tools[^"]*"[\s\S]*?<\/div>/)?.[0]);
    expect(strip).toMatch(/data-tool="station"[^>]*aria-keyshortcuts="N"/);
    expect(editActionForKey({ key: 'n' } as KeyboardEvent)).toEqual({ type: 'tool', tool: 'station' });
    expect(editActionForKey({ key: 'N' } as KeyboardEvent)).toEqual({ type: 'tool', tool: 'station' });
  });

  it('step 3: a click on the long south straight puts "Station 1" on the grass side, glowing and named in the row', () => {
    const e = editor();
    e.clickSquare(SOUTH_STRAIGHT);
    const placed = must(stationsOf(e.state.history.present).find((s) => !stationsOf(sampleLayout).some((o) => o.id === s.id)));
    expect(placed.name).toBe('Station 1');
    expect(e.state.selected).toBe(placed.id);
    expect(describeSelection(e.state.history.present, e.state.selected)).toBe('Station 1');
    // The grass side: nothing of the shipped map stands on any platform square.
    const taken = new Set([...sampleLayout.pieces, ...sampleLayout.scenery, ...(sampleLayout.road ?? [])].map((i) => cellKey(i.col, i.row)));
    const platform = stationCells(e.state.history.present, placed);
    expect(platform.length).toBeGreaterThan(0);
    for (const c of platform) expect(taken.has(cellKey(c.col, c.row))).toBe(false);
    // Drawn, and the glow covers exactly its platform.
    expect(e.world.getObjectByName('stations')?.children.some((c) => c.name === placed.id)).toBe(true);
    expect(e.glow()).toEqual(platform.map((c) => cellKey(c.col, c.row)).sort());
    // The sign's text is the station's name.
    expect(placed.name.toUpperCase()).toBe('STATION 1');
  });

  it("step 4: a click on Eastgate's drawn platform moves the glow to Eastgate and places nothing", () => {
    const e = editor();
    e.clickSquare(SOUTH_STRAIGHT);
    const count = stationsOf(e.state.history.present).length;
    e.click(cameraOnDrawnStation(e.world, 'station-2'));
    expect(e.state.selected).toBe('station-2');
    expect(stationsOf(e.state.history.present)).toHaveLength(count);
    expect(e.glow()).toEqual(stationCells(sampleLayout, must(stationsOf(sampleLayout).find((s) => s.id === 'station-2'))).map((c) => cellKey(c.col, c.row)).sort());
  });

  it('step 5: Remove station takes Eastgate away and keeps its track; Undo brings it back, drawn', () => {
    const e = editor();
    e.click(cameraOnDrawnStation(e.world, 'station-2'));
    const pieces = e.state.history.present.pieces;
    e.remove();
    expect(stationsOf(e.state.history.present).map((s) => s.id)).not.toContain('station-2');
    expect(e.state.history.present.pieces).toBe(pieces);
    expect(e.world.getObjectByName('stations')?.children.some((c) => c.name === 'station-2')).toBe(false);
    expect(e.glow()).toEqual([]);
    e.undoOnce();
    expect(stationsOf(e.state.history.present).map((s) => s.id)).toContain('station-2');
    expect(e.world.getObjectByName('stations')?.children.some((c) => c.name === 'station-2')).toBe(true);
  });

  it('step 6: Done editing is allowed and the passenger Objective names a station', () => {
    const e = editor();
    e.clickSquare(SOUTH_STRAIGHT);
    const layout = e.state.history.present;
    const check = checkLayout(layout);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
    const planned = planStationStops(layout, walkMainRoute(layout, must(routeStart(layout))), goodsRun);
    const name = planned.firstTargetId ? planned.stopById.get(planned.firstTargetId)?.station.name : undefined;
    const objective = currentObjective('passenger', planned.delivery, name);
    expect(objective.instruction).toMatch(/^Stop at .+ to pick up passengers$/);
    expect(stationsOf(layout).map((s) => s.name)).toContain(objective.stationName);
    expect(currentObjective('freight', planned.delivery, name).instruction).not.toBe('');
  });

  it('step 7: the tool strip wraps on a narrow screen, so a tenth button never runs off it', () => {
    const rule = must(css.match(/#edit \.edit-tools \{[^}]*\}/)?.[0]);
    expect(rule).toMatch(/flex-wrap:\s*wrap/);
    expect(css).toMatch(/#edit \{[^}]*max-width:\s*min\(36rem, 100%\)/);
  });

  it("step 8: a tap on a straight builds and glows, a tap on another station's building picks it, Remove takes it", () => {
    const e = editor();
    e.clickSquare(SOUTH_STRAIGHT);
    const placed = must(e.state.selected);
    expect(e.glow().length).toBeGreaterThan(0);
    e.click(cameraOnDrawnStation(e.world, 'station-1'));
    expect(e.state.selected).toBe('station-1');
    e.remove();
    expect(stationsOf(e.state.history.present).map((s) => s.id)).toEqual(expect.not.arrayContaining(['station-1']));
    expect(stationsOf(e.state.history.present).map((s) => s.id)).toContain(placed);
  });

  it('step 9: one finger dragged across the grass is a camera move, never a tap, so no station is placed', () => {
    const handlers = new Map<string, (event: PointerEvent) => void>();
    const target: TapTarget = {
      addEventListener: (type, listener) => handlers.set(type, listener),
      removeEventListener: (type) => handlers.delete(type),
    };
    let t = 0;
    const taps: Array<[number, number]> = [];
    const detach = attachTap(target, (x, y) => taps.push([x, y]), () => t);
    const fire = (type: string, x: number, y: number) => handlers.get(type)?.({ type, clientX: x, clientY: y, button: 0, pointerType: 'touch' } as unknown as PointerEvent);
    fire('pointerdown', 100, 100);
    t = 120;
    fire('pointerup', 160, 130);
    expect(taps).toEqual([]);
    // A still, quick tap does count, so the check is not passing by refusing everything.
    fire('pointerdown', 100, 100);
    t = 200;
    fire('pointerup', 101, 100);
    expect(taps).toEqual([[101, 100]]);
    detach();
  });
});
