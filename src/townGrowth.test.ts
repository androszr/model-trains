/**
 * Seeded edits, deliveries and reloads over towns: no count is ever lost and nothing of a town stands on a
 * square that is built on.
 */
import { describe, expect, it } from 'vitest';
import { bumpTown, decodeRecord, emptyRecord, encodeRecord, findRailway, keepDrawing, retiredStationIds, type RailwayRecord } from './drive/railwayRecord';
import { emptyLayout } from './edit/empty';
import { createHistory, pushEdit, undo } from './edit/history';
import { paintStroke } from './edit/paint';
import { rubOut } from './edit/rubOut';
import { placeStation, removeStation } from './edit/station';
import type { Cell } from './track/geometry';
import { hashUnit } from './track/hash';
import { decodeSavedLayout } from './track/savedLayout';
import { forecourtCells, stationCells, stationsOf } from './track/stations';
import { makeLayout, must, oval } from './track/testLayouts';
import { planTowns } from './track/town';
import type { Layout } from './track/types';

const COLS = 16;
const ROWS = 12;

function takenSquares(layout: Layout): Set<string> {
  const cells: Cell[] = [...layout.pieces, ...(layout.road ?? []), ...layout.scenery];
  for (const station of stationsOf(layout)) cells.push(...stationCells(layout, station), ...forecourtCells(layout, station));
  return new Set(cells.map((c) => `${c.col},${c.row}`));
}

describe('towns through editing', () => {
  it('never lose a count and never stand on a taken square', () => {
    let n = 0;
    const pick = (size: number): number => Math.floor(hashUnit(`town-growth-${(n += 1)}`, 0) * size);
    let start: Layout = { ...emptyLayout(makeLayout([], COLS, ROWS)), pieces: oval(2, 2, 8) };
    start = placeStation(start, { col: 5, row: 2 }).layout;
    expect(stationsOf(start)).toHaveLength(1);
    let history = createHistory(start);
    const added = must(keepDrawing(emptyRecord(), null, start));
    let record: RailwayRecord = added.record;
    const { id } = added;
    const counted: Record<string, number> = {};
    const seen = { deliveries: 0, built: 0, grown: 0 };

    for (let action = 1; action <= 200; action += 1) {
      let layout = history.present;
      const kind = pick(6);
      if (kind === 0) {
        const from = { col: pick(COLS - 5), row: pick(ROWS) };
        const stroke = Array.from({ length: 2 + pick(4) }, (_, i) => ({ col: from.col + i, row: from.row }));
        layout = paintStroke(layout, stroke, pick(2) === 0 ? 'track' : 'road').layout;
      } else if (kind === 1) {
        layout = rubOut(layout, [{ col: pick(COLS), row: pick(ROWS) }]).layout;
      } else if (kind === 2) {
        const stations = stationsOf(layout);
        const straights = layout.pieces.filter((p) => p.kind === 'straight');
        const floor = must(findRailway(record, id)).nextStation;
        const at = straights[pick(Math.max(1, straights.length))];
        if (stations.length > 2) layout = removeStation(layout, stations[pick(stations.length)]?.id ?? null).layout;
        else if (at) layout = placeStation(layout, at, retiredStationIds(floor)).layout;
      }
      if (kind === 3) history = undo(history);
      else if (layout !== history.present) {
        history = pushEdit(history, layout);
        seen.built += 1;
      }
      record = must(keepDrawing(record, id, history.present)).record;

      if (kind >= 4) {
        const stations = stationsOf(history.present);
        const to = stations[pick(Math.max(1, stations.length))];
        if (to) {
          record = bumpTown(record, id, to.id);
          counted[to.id] = (counted[to.id] ?? 0) + 1;
          seen.deliveries += 1;
        }
      }

      if (action % 25 === 0) {
        const decoded = decodeRecord(encodeRecord(record));
        if (decoded.kind !== 'record') throw new Error(decoded.kind);
        record = decoded.record;
        const saved = decodeSavedLayout(must(findRailway(record, id)).drawing);
        if (saved.kind !== 'layout') throw new Error(saved.kind);
        history = createHistory(saved.layout);
      }

      const towns = must(findRailway(record, id)).towns;
      expect(towns).toEqual(counted);
      const taken = takenSquares(history.present);
      const owner = new Map<string, string>();
      for (const town of planTowns(history.present, towns)) {
        for (const item of town.items) {
          const key = `${item.col},${item.row}`;
          expect(taken.has(key)).toBe(false);
          expect(owner.get(key) ?? town.stationId).toBe(town.stationId);
          owner.set(key, town.stationId);
          seen.grown += 1;
        }
      }
    }
    // The run did what it claims to test.
    expect(seen.deliveries).toBeGreaterThan(30);
    expect(seen.built).toBeGreaterThan(20);
    expect(seen.grown).toBeGreaterThan(100);
  });
});
