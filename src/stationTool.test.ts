/**
 * The Station tool's manual check, step by step, through the same pure functions the page calls:
 * Clear board, a Paint drag, a Station tap (`stationTap`), picking and Remove station, Undo and Redo
 * (`history.ts`), the save round trip, the game's station list (`planStationStops`) and the checker.
 */
import { describe, expect, it } from 'vitest';
import { goodsRun, sampleLayout } from './layouts/sample';
import { buildStations } from './render/station';
import { buildWaiting } from './render/waiting';
import type { Cell } from './track/geometry';
import { issueCells } from './track/issues';
import { walkMainRoute } from './track/mainRoute';
import { routeStart } from './track/route';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { stationCells, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';
import { planStationStops } from './drive/stationStops';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, pushEdit, redo, undo } from './edit/history';
import { extendStroke, paintStroke } from './edit/paint';
import { keepSelection, removeStation, type StationSelection, stationTap } from './edit/station';

/** Steps 1–2: the editor on the sample table, Clear board, then a Paint drag round a closed loop 20 wide and 6 deep. */
function paintedLoop(): Layout {
  const cleared = emptyLayout(sampleLayout);
  const cells: Cell[] = [];
  for (let col = 5; col <= 24; col += 1) cells.push({ col, row: 5 });
  for (let row = 6; row <= 10; row += 1) cells.push({ col: 24, row });
  for (let col = 23; col >= 5; col -= 1) cells.push({ col, row: 10 });
  for (let row = 9; row >= 6; row -= 1) cells.push({ col: 5, row });
  let stroke: readonly Cell[] = [];
  for (const cell of cells) stroke = extendStroke(stroke, cell);
  stroke = extendStroke(stroke, { col: 5, row: 5 });
  const painted = paintStroke(cleared, stroke, 'track');
  expect(painted.refused).toEqual([]);
  return painted.layout;
}

const plan = (layout: Layout) => planStationStops(layout, walkMainRoute(layout, must(routeStart(layout))), undefined);

describe('the Station tool walk-through', () => {
  it('step 1: the painted loop is clean and startable', () => {
    const layout = paintedLoop();
    const check = checkLayout(layout);
    expect(check.issues).toEqual([]);
    expect(canLeaveEditing(check)).toBe(true);
  });

  /** The editor's state across taps: the history and the picked station. */
  function editor() {
    const state = { history: createHistory(paintedLoop()), selected: null as StationSelection };
    const tap = (cell: Cell): void => {
      const result = stationTap(state.history.present, cell, state.selected);
      state.selected = result.selected;
      if (result.layout !== state.history.present) state.history = pushEdit(state.history, result.layout);
    };
    return { state, tap };
  }
  const twoStations = () => {
    const e = editor();
    e.tap({ col: 14, row: 5 });
    e.tap({ col: 14, row: 10 });
    return e;
  };

  it('step 2: a tap on the long north side puts one five-square station beside it, drawn and waited at', () => {
    const { state, tap } = editor();
    tap({ col: 14, row: 5 });
    const first = must(stationsOf(state.history.present)[0]);
    expect(stationsOf(state.history.present)).toHaveLength(1);
    expect(first.pieceIds).toHaveLength(5);
    expect(first.name).toBe('Station 1');
    expect(state.selected).toBe(first.id);
    expect(checkLayout(state.history.present).issues).toEqual([]);
    expect(buildStations(state.history.present).children.map((c) => c.name)).toEqual([first.id]);
    expect(buildWaiting(state.history.present, 12).group.children).toHaveLength(1);
  });

  it('step 3: a second station is named Station 2 and picked; a tap on the first platform picks the first', () => {
    const { state, tap } = twoStations();
    expect(stationsOf(state.history.present).map((s) => s.name)).toEqual(['Station 1', 'Station 2']);
    expect(state.selected).toBe(must(stationsOf(state.history.present)[1]).id);
    const first = must(stationsOf(state.history.present)[0]);
    tap(must(stationCells(state.history.present, first)[3]));
    expect(state.selected).toBe(first.id);
  });

  it('step 3: Remove station takes the picked one away and leaves every piece alone', () => {
    const { state, tap } = twoStations();
    const first = must(stationsOf(state.history.present)[0]);
    tap(must(stationCells(state.history.present, first)[3]));
    const piecesBefore = state.history.present.pieces;
    const removed = removeStation(state.history.present, state.selected);
    state.history = pushEdit(state.history, removed.layout);
    expect(removed.selected).toBeNull();
    expect(stationsOf(state.history.present).map((s) => s.name)).toEqual(['Station 2']);
    expect(state.history.present.pieces).toBe(piecesBefore);
  });

  it('step 4: undo brings the removed station back unselected, redo takes it away again', () => {
    const { state } = twoStations();
    const first = must(stationsOf(state.history.present)[0]);
    state.history = pushEdit(state.history, removeStation(state.history.present, first.id).layout);
    state.history = undo(state.history);
    expect(stationsOf(state.history.present)).toHaveLength(2);
    expect(keepSelection(state.history.present, first.id)).toBe(first.id);
    expect(keepSelection(state.history.present, null)).toBeNull();
    state.history = redo(state.history);
    expect(stationsOf(state.history.present)).toHaveLength(1);
    expect(keepSelection(state.history.present, first.id)).toBeNull();
  });

  it('step 5: the save round trip keeps the layout with one station and with none', () => {
    const { state } = twoStations();
    const one = removeStation(state.history.present, must(stationsOf(state.history.present)[0]).id).layout;
    const decoded = decodeSavedLayout(encodeSavedLayout(one));
    expect(decoded.kind === 'layout' ? decoded.layout : null).toEqual(one);
    const none = removeStation(one, must(stationsOf(one)[0]).id).layout;
    expect(none.structures).toEqual([]);
    const decodedNone = decodeSavedLayout(encodeSavedLayout(none));
    expect(decodedNone.kind === 'layout' ? decodedNone.layout : null).toEqual(none);
  });

  it('step 6: the game names the station that is left, and goes quiet with none', () => {
    const { state } = twoStations();
    const one = removeStation(state.history.present, must(stationsOf(state.history.present)[0]).id).layout;
    expect(plan(one).firstTargetId).toBe(must(stationsOf(one)[0]).id);
    const none = removeStation(one, must(stationsOf(one)[0]).id).layout;
    const quiet = plan(none);
    expect(quiet.firstTargetId).toBeUndefined();
    expect(quiet.delivery).toBeNull();
    expect(canLeaveEditing(checkLayout(none))).toBe(true);
  });

  it('step 7: on the shipped map, Eastgate is picked and removed alone, and a new station is never the goods yard', () => {
    const east = stationTap(sampleLayout, must(stationCells(sampleLayout, must(stationsOf(sampleLayout)[1]))[0]), null);
    expect(east.selected).toBe('station-2');
    expect(east.layout).toBe(sampleLayout);
    const removed = removeStation(sampleLayout, east.selected);
    expect(stationsOf(removed.layout).map((s) => s.id)).toEqual(['station-1', 'station-3', 'station-4']);
    expect(removed.layout.pieces).toBe(sampleLayout.pieces);
    const noYard = removeStation(sampleLayout, 'station-4').layout;
    const northfield = must(stationsOf(noYard)[0]);
    const free = must(noYard.pieces.find((p) => p.kind === 'straight' && !stationsOf(noYard).some((s) => s.pieceIds.includes(p.id)) && stationTap(noYard, { col: p.col, row: p.row }, null, { reserved: [...goodsRun.stopIds, goodsRun.yardId] }).selected !== null));
    const placed = stationTap(noYard, { col: free.col, row: free.row }, null, { reserved: [...goodsRun.stopIds, goodsRun.yardId] });
    expect(northfield).toBeDefined();
    expect(placed.selected).not.toBe('station-4');
    expect(placed.selected).not.toBeNull();
  });

  it('step 8: a station with a tree on both platform sides is still made, and the checker lights its squares', () => {
    const base = paintedLoop();
    const trees = [4, 6].flatMap((row) => Array.from({ length: 20 }, (_, i) => ({ id: `t-${row}-${i}`, kind: 'tree' as const, col: 5 + i, row })));
    const blocked: Layout = { ...base, scenery: trees };
    const result = stationTap(blocked, { col: 14, row: 5 }, null);
    const station = must(stationsOf(result.layout)[0]);
    const issues = checkLayout(result.layout).issues.filter((i) => i.code === 'station-on-scenery');
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => i.id === station.id)).toBe(true);
    const lit = issues.flatMap((i) => issueCells(result.layout, i));
    expect(lit.length).toBeGreaterThan(0);
  });
});
