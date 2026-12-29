/**
 * A long run of clumsy building: 300 seeded actions, every one saved, with the game "reloaded" from
 * storage every 50 and Drive pressed every 20. Not one piece and not one railway may be lost, and the
 * train moves (or reaches the end of its track, or there is no track at all).
 */
import { describe, expect, it } from 'vitest';
import { stepTrain, frameConfig } from './drive/driveStep';
import { fittingWagons } from './drive/fitTrain';
import { findRailway, isRailway, keepDrawing, markRide, openRailway, saveDrawing } from './drive/railwayRecord';
import { readRailways, updateRailways } from './drive/railwayStore';
import type { StorageLike } from './drive/remembered';
import { startSelfDrive, stepSelfDrive } from './drive/selfDrive';
import { planStationStops } from './drive/stationStops';
import { applyAction, createThrottle, DEFAULT_THROTTLE_CONFIG } from './drive/throttle';
import { applyTool, type Tool } from './edit/edit';
import { emptyLayout } from './edit/empty';
import { createHistory, pushEdit, undo } from './edit/history';
import { previewKindStroke } from './edit/kindPreview';
import { eraseStroke } from './edit/paint';
import { stationTap } from './edit/station';
import { sampleLayout } from './layouts/sample';
import { buildPeople } from './render/people';
import { buildWaiting } from './render/waiting';
import { buildWorld } from './render/world';
import { roomToBuffer } from './track/bufferStops';
import { createTraffic, stepTraffic } from './track/cars';
import { levelCrossings } from './track/crossings';
import type { Cell } from './track/geometry';
import { hashUnit } from './track/hash';
import { walkMainRoute } from './track/mainRoute';
import { buildRoadPath } from './track/roadPath';
import { createRoute, placeTrain, ROUTE_LOOKAHEAD, routeStart, runLength } from './track/route';
import { decodeSavedLayout, encodeSavedLayout } from './track/savedLayout';
import { must } from './track/testLayouts';
import { tidyCopy } from './track/tidyCopy';
import { tunnelBore } from './track/tunnelBore';
import { defaultSettings } from './track/turnouts';
import { trainSpan, WAGON_COUNT } from './track/wagons';
import type { Layout } from './track/types';

const SEED = 'little-towns-1';
const ACTIONS = 300;
const RELOAD_EVERY = 50;
const DRIVE_EVERY = 20;
const DRIVE_SECONDS = 30;
const ENOUGH_SQUARES = 5;
const ENGINE = 0.8;
const BOARD = { cols: 14, rows: 10 };
const TAPS: readonly Tool[] = ['straight', 'curve', 'tree', 'building', 'rotate', 'remove'];

function memory(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
}

const canonical = (layout: Layout): unknown => {
  const decoded = decodeSavedLayout(encodeSavedLayout(layout));
  if (decoded.kind !== 'layout') throw new Error(decoded.kind);
  return decoded.layout;
};

/**
 * What DRIVE does, without the page: everything the app builds from the drawing is built, then the train
 * drives the tidy copy by itself. Returns the squares it moved and whether it reached the end of its track.
 */
function pressDrive(drawing: Layout): { moved: number; atEnd: boolean; run: number } {
  const copy = must(tidyCopy(drawing)).layout;
  buildWorld(drawing);
  buildPeople(drawing);
  buildWaiting(drawing, 12);
  levelCrossings(drawing);
  tunnelBore(drawing);
  const road = buildRoadPath(drawing);
  if (road) stepTraffic(createTraffic(road.length), 0.1, { forward: [], reverse: [] }, road.length);

  const start = must(routeStart(copy));
  planStationStops(copy, walkMainRoute(copy, start));
  const settings = defaultSettings(copy);
  const route = must(createRoute(copy, settings, { start, margin: ROUTE_LOOKAHEAD }));
  const run = runLength(copy, start);
  const wagonCount = fittingWagons(run, WAGON_COUNT, ENGINE);
  const span = (at: number) => trainSpan(at, ENGINE, wagonCount);
  const first = span(0);
  let distance = placeTrain(route, settings, -first.rear, first.front);

  let { state, actions } = startSelfDrive();
  let throttle = createThrottle();
  for (const action of actions) throttle = applyAction(throttle, action);
  let moved = 0;
  let atEnd = false;
  const dt = 1 / 60;
  for (let t = 0; t < DRIVE_SECONDS && moved < ENOUGH_SQUARES && !atEnd; t += dt) {
    const reach = span(distance);
    const behind = distance - reach.rear;
    const ahead = reach.front - distance;
    const frame = frameConfig(DEFAULT_THROTTLE_CONFIG, { wagonCount }, route, distance, throttle.direction);
    const ran = stepTrain({ throttle, route, distance, dt, config: frame.config, settings, behind, ahead, approachBraking: frame.approachBraking });
    ({ throttle, distance } = ran);
    moved += Math.abs(ran.moved);
    atEnd = throttle.speed === 0 && roomToBuffer(route, distance, behind, ahead, throttle.direction === 'forward' ? 1 : -1) <= 1e-3;
    ({ state, actions } = stepSelfDrive(state, { dt, throttle }));
    for (const action of actions) throttle = applyAction(throttle, action);
  }
  return { moved, atEnd, run };
}

describe('300 clumsy building actions with reloads', () => {
  it('loses no piece and no railway, and Drive moves the train', { timeout: 120_000 }, () => {
    console.log(`fumble seed: ${SEED}`);
    let draws = 0;
    const pick = (n: number): number => Math.floor(hashUnit(`${SEED}:${(draws += 1)}`) * n);
    const storage = memory();
    // A second railway that nothing touches.
    expect(updateRailways(storage, (record) => keepDrawing(record, null, sampleLayout)?.record ?? null)).toBe('saved');
    const untouched = must(findRailway(readRailways(storage).record, 'railway-1'));
    let history = createHistory(emptyLayout(sampleLayout, BOARD));
    expect(updateRailways(storage, (record) => keepDrawing(record, null, history.present)?.record ?? null)).toBe('saved');

    let strokes = 0;
    let stationTaps = 0;
    let drives = 0;
    let moving = 0;
    let reloads = 0;
    let mostPieces = 0;
    const cell = (): Cell => ({ col: pick(BOARD.cols), row: pick(BOARD.rows) });
    const walk = (): Cell[] => {
      const cells = [cell()];
      for (let i = 2 + pick(7); i > 0; i -= 1) {
        const at = must(cells[cells.length - 1]);
        const [dc, dr] = must([[1, 0], [-1, 0], [0, 1], [0, -1]][pick(4)]);
        const next = { col: at.col + must(dc), row: at.row + must(dr) };
        if (next.col >= 0 && next.row >= 0 && next.col < BOARD.cols && next.row < BOARD.rows) cells.push(next);
      }
      return cells;
    };

    for (let action = 1; action <= ACTIONS; action += 1) {
      const draft = history.present;
      const layer = pick(4) === 0 ? 'road' : 'track';
      const choice = pick(10);
      if (choice < 6) {
        strokes += 1;
        history = pushEdit(history, previewKindStroke(draft, walk(), layer).result.layout);
      } else if (choice < 7) history = pushEdit(history, applyTool(draft, must(TAPS[pick(TAPS.length)]), cell(), undefined, layer).layout);
      else if (choice < 8) {
        stationTaps += 1;
        // Half the taps land on a laid piece, so stations really get built.
        const piece = draft.pieces[pick(Math.max(1, draft.pieces.length))];
        history = pushEdit(history, stationTap(draft, piece && pick(2) === 0 ? piece : cell(), null).layout);
      } else if (choice < 9) history = pushEdit(history, eraseStroke(draft, walk(), layer).layout);
      else history = undo(history);
      mostPieces = Math.max(mostPieces, history.present.pieces.length);
      expect(updateRailways(storage, (record) => saveDrawing(record, 'railway-2', history.present)), `action ${action}`).toBe('saved');

      if (action % DRIVE_EVERY === 0) {
        drives += 1;
        const drawing = history.present;
        expect(updateRailways(storage, (record) => markRide(record, 'railway-2'))).toBe('saved');
        if (tidyCopy(drawing) === null) expect(drawing.pieces, `Drive after action ${action}`).toHaveLength(0);
        else {
          expect(must(findRailway(readRailways(storage).record, 'railway-2')).lastRide).toBe(encodeSavedLayout(drawing));
          const before = structuredClone(drawing);
          const out = pressDrive(drawing);
          expect(out.moved >= ENOUGH_SQUARES || out.atEnd, `Drive after action ${action}: moved ${out.moved} on ${out.run}`).toBe(true);
          if (out.moved >= ENOUGH_SQUARES) moving += 1;
          expect(drawing).toEqual(before);
        }
      }

      if (action % RELOAD_EVERY === 0) {
        reloads += 1;
        const { record } = readRailways(storage);
        expect(record.railways.filter(isRailway).map((r) => r.id)).toEqual(['railway-1', 'railway-2']);
        const opened = openRailway(must(findRailway(record, 'railway-2')));
        if (opened.kind === 'unreadable') throw new Error(`unreadable after action ${action}`);
        expect(opened.layout.pieces).toHaveLength(history.present.pieces.length);
        expect(opened.layout).toEqual(canonical(history.present));
        expect(findRailway(record, 'railway-1')).toEqual(untouched);
        // As after a real reload, building carries on from what was read and the undo steps are gone.
        history = createHistory(opened.layout);
      }
    }
    console.log(`strokes ${strokes}, station taps ${stationTaps}, drives ${drives} (${moving} ran 5 squares), most pieces ${mostPieces}`);
    expect(strokes).toBeGreaterThanOrEqual(150);
    expect(stationTaps).toBeGreaterThan(0);
    expect(drives).toBe(ACTIONS / DRIVE_EVERY);
    expect(moving).toBeGreaterThan(0);
    expect(reloads).toBe(ACTIONS / RELOAD_EVERY);
    expect(mostPieces).toBeGreaterThan(20);
  });
});
