/**
 * Move, Flip side and Rename, step by step, through the same pure functions the page calls: the Paint drag
 * that makes the loop, a Station tap, the station drag worked out square by square as the page's `move`
 * handler does (`stationAnchor` once, then `moveStation` from the press-start layout), the armed Move
 * (`moveTap`), `flipStation`, `renameStation`, Undo and Redo, the save round trip and the game's next stop.
 */
import { Box3, InstancedMesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { currentObjective } from './drive/objective';
import { planStationStops } from './drive/stationStops';
import { canLeaveEditing, checkLayout } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, pushEdit, redo, undo } from './edit/history';
import { extendStroke, paintStroke } from './edit/paint';
import { flipStation, keepSelection, moveStation, moveTap, renameStation, stationAnchor, stationTap } from './edit/station';
import { goodsRun, sampleLayout } from './layouts/sample';
import { buildStations } from './render/station';
import type { Cell } from './track/geometry';
import { walkMainRoute } from './track/mainRoute';
import { routeStart } from './track/route';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { stationRun, stationsOf } from './track/stations';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

/** The sample table cleared and a Paint drag round a closed loop: north side row 5, south side row 10, columns 5 to 24. */
function paintedLoop(): Layout {
  const cells: Cell[] = [];
  for (let col = 5; col <= 24; col += 1) cells.push({ col, row: 5 });
  for (let row = 6; row <= 10; row += 1) cells.push({ col: 24, row });
  for (let col = 23; col >= 5; col -= 1) cells.push({ col, row: 10 });
  for (let row = 9; row >= 6; row -= 1) cells.push({ col: 5, row });
  let stroke: readonly Cell[] = [];
  for (const cell of cells) stroke = extendStroke(stroke, cell);
  stroke = extendStroke(stroke, { col: 5, row: 5 });
  const painted = paintStroke(emptyLayout(sampleLayout), stroke, 'track');
  expect(painted.refused).toEqual([]);
  return painted.layout;
}

const plan = (layout: Layout) => planStationStops(layout, walkMainRoute(layout, must(routeStart(layout))), undefined);
const only = (layout: Layout) => must(stationsOf(layout)[0]);
const signDots = (layout: Layout): number => {
  let n = 0;
  buildStations(layout).traverse((o: Object3D) => {
    if (o instanceof InstancedMesh && o.name === 'letters-track') n += o.count;
  });
  return n;
};
const sideOfTrack = (layout: Layout): number => {
  const box = new Box3().setFromObject(must(buildStations(layout).children[0]));
  return Math.sign(box.getCenter(box.min.clone()).z - 5.5);
};

describe('the move, flip and rename walk-through', () => {
  /** Step 1: a loop, a station placed with a Station tap, the history after it. */
  function start() {
    const placed = stationTap(paintedLoop(), { col: 14, row: 5 }, null);
    expect(checkLayout(placed.layout).issues).toEqual([]);
    return { history: pushEdit(createHistory(paintedLoop()), placed.layout), selected: placed.selected };
  }

  it('step 1: the placed station is five long, picked and the layout is clean', () => {
    const { history, selected } = start();
    expect(only(history.present).pieceIds).toHaveLength(5);
    expect(selected).toBe(only(history.present).id);
    expect(canLeaveEditing(checkLayout(history.present))).toBe(true);
  });

  it('step 2: a drag along the line keeps it five long, keeps the grabbed piece under the pointer and is one undo step', () => {
    const { history, selected } = start();
    const first = history.present;
    const grab = must(stationRun(first, only(first)))[2];
    const anchor = stationAnchor(first, selected, { col: must(grab).col, row: must(grab).row });
    expect(anchor).toBe(2);
    let result = first;
    for (const col of [10, 11, 12, 14, 16, 18]) {
      const out = moveStation(first, selected, { col, row: 5 }, anchor);
      expect(out.note).toBeNull();
      result = out.layout;
    }
    const after = pushEdit(history, result);
    expect(after.past).toHaveLength(history.past.length + 1);
    const run = must(stationRun(result, only(result)));
    expect(run).toHaveLength(5);
    expect(must(run[2]).col).toBe(18);
    expect(only(result).id).toBe(only(first).id);
  });

  it('step 3: Move then a tap on the south side moves it there, side kept; a short stretch clamps the length', () => {
    const { history, selected } = start();
    const out = moveTap(history.present, { col: 14, row: 10 }, selected);
    expect(out.moving).toBe(false);
    expect(must(stationRun(out.layout, only(out.layout))).every((p) => p.row === 10)).toBe(true);
    expect(only(out.layout).side).toBe(only(history.present).side);
    // A second station splits the south side; the short stretch beside it clamps the first one.
    const split = stationTap(out.layout, { col: 14, row: 10 }, null);
    const twoStations = stationTap(history.present, { col: 14, row: 10 }, null).layout;
    expect(split.layout).toBe(out.layout);
    const short = moveStation(twoStations, selected, { col: 7, row: 10 });
    expect(short.layout).not.toBe(twoStations);
    expect(must(stationRun(short.layout, must(stationsOf(short.layout).find((s) => s.id === selected)))).length).toBe(5);
  });

  it('step 4: Flip side puts the platform on the other side of the track, and the drawn station follows', () => {
    const { history, selected } = start();
    const flipped = flipStation(history.present, selected).layout;
    expect(only(flipped).side).not.toBe(only(history.present).side);
    expect(sideOfTrack(flipped)).toBe(-sideOfTrack(history.present));
    expect(flipStation(flipped, selected).layout).toEqual(history.present);
  });

  it('step 5: Rename tidies the name and the sign letters it like the capitals it will show', () => {
    const { history, selected } = start();
    const renamed = renameStation(history.present, selected, '  hilltop   halt ').layout;
    expect(only(renamed).name).toBe('hilltop halt');
    const capitals: Layout = { ...renamed, structures: [{ ...only(renamed), name: 'HILLTOP HALT' }] };
    expect(signDots(renamed)).toBe(signDots(capitals));
    expect(signDots(renamed)).not.toBe(signDots(history.present));
  });

  /** The three edits in a row, each one history step. */
  function edited() {
    let { history } = start();
    const selected = only(history.present).id;
    for (const make of [
      (l: Layout) => moveTap(l, { col: 14, row: 10 }, selected).layout,
      (l: Layout) => flipStation(l, selected).layout,
      (l: Layout) => renameStation(l, selected, '  hilltop   halt ').layout,
    ]) history = pushEdit(history, make(history.present));
    return { history, selected };
  }

  it('step 6: undo three times restores the placed station exactly, redo three times gives the renamed one, the pick stays', () => {
    const { history, selected } = edited();
    const placed = history.past[history.past.length - 3];
    let h = history;
    for (let i = 0; i < 3; i += 1) {
      h = undo(h);
      expect(keepSelection(h.present, selected)).toBe(selected);
    }
    expect(h.present).toBe(placed);
    for (let i = 0; i < 3; i += 1) h = redo(h);
    expect(h.present).toBe(history.present);
    expect(only(h.present).name).toBe('hilltop halt');
  });

  it('step 7: the save round trip keeps the moved, flipped, renamed layout', () => {
    const { history } = edited();
    const decoded = decodeSavedLayout(encodeSavedLayout(history.present));
    expect(decoded.kind === 'layout' ? decoded.layout : null).toEqual(history.present);
  });

  it('step 8: after Done editing the game names the stop by its new name', () => {
    const { history } = edited();
    const stop = must(plan(history.present).stopById.get(only(history.present).id));
    expect(stop.station.name).toBe('hilltop halt');
    expect(currentObjective('passenger', null, stop.station.name).instruction).toContain('hilltop halt');
  });

  it('step 9: on the shipped map the Goods Yard keeps its identity when moved, and a taken name is refused', () => {
    const yard = must(stationsOf(sampleLayout).find((s) => s.id === 'station-4'));
    const named = new Set(stationsOf(sampleLayout).flatMap((s) => s.pieceIds));
    let moved: Layout | undefined;
    for (const p of sampleLayout.pieces) {
      if (p.kind !== 'straight' || named.has(p.id)) continue;
      const out = moveStation(sampleLayout, yard.id, { col: p.col, row: p.row });
      if (out.layout !== sampleLayout && out.note === null) {
        moved = out.layout;
        break;
      }
    }
    expect(moved).toBeDefined();
    const after = must(stationsOf(must(moved)).find((s) => s.id === 'station-4'));
    expect(after.name).toBe('Goods Yard');
    expect(after.pieceIds).not.toEqual(yard.pieceIds);
    const gamePlan = planStationStops(must(moved), walkMainRoute(must(moved), must(routeStart(must(moved)))), goodsRun);
    expect(gamePlan.delivery).not.toBeNull();
    expect(gamePlan.stopById.get('station-4')?.station.name).toBe('Goods Yard');
    const refused = renameStation(sampleLayout, 'station-3', 'EASTGATE');
    expect(refused.layout).toBe(sampleLayout);
    expect(refused.note).not.toBeNull();
  });
});
