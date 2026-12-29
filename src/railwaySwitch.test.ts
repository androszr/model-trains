/**
 * Not one piece or railway is lost: 300 seeded actions across six railways (strokes, rub-outs, undo,
 * switching, New, replace answered No, go back then undo), every change saved and everything read back
 * from storage every 50.
 */
import { describe, expect, it } from 'vitest';
import { canPick, newTile, railwayCards } from './drive/railwayList';
import { addRailway, findRailway, isRailway, markRide, MAX_OWN_RAILWAYS, openRailway, saveDrawing, setOpen } from './drive/railwayRecord';
import { readRailways, updateRailways } from './drive/railwayStore';
import type { StorageLike } from './drive/remembered';
import { emptyLayout } from './edit/empty';
import { createHistory, type EditHistory, pushEdit, undo } from './edit/history';
import { previewKindStroke } from './edit/kindPreview';
import { eraseStroke } from './edit/paint';
import { sampleLayout } from './layouts/sample';
import type { Cell } from './track/geometry';
import { hashUnit } from './track/hash';
import { encodeSavedLayout } from './track/savedLayout';
import { must } from './track/testLayouts';
import type { Layout } from './track/types';

const SEED = 'my-railways-1';
const ACTIONS = 300;
const RELOAD_EVERY = 50;
const BOARD = { cols: 14, rows: 10 };

function memory(): StorageLike {
  const data = new Map<string, string>();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
}

describe('300 actions across six railways with reloads', () => {
  it('loses no piece and no railway', { timeout: 120_000 }, () => {
    console.log(`switch seed: ${SEED}`);
    let draws = 0;
    const pick = (n: number): number => Math.floor(hashUnit(`${SEED}:${(draws += 1)}`) * n);
    const storage = memory();
    const write = (change: Parameters<typeof updateRailways>[1], what: string): void => expect(updateRailways(storage, change), what).toBe('saved');
    /** What every railway should hold, by id. */
    const expected = new Map<string, string>();
    const bare = (): Layout => emptyLayout(sampleLayout, BOARD);

    let openId = '';
    let history: EditHistory = createHistory(bare());
    const counts = { strokes: 0, rubs: 0, undos: 0, switches: 0, news: 0, refused: 0, backs: 0, reloads: 0 };

    const open = (id: string): void => {
      openId = id;
      write((record) => setOpen(record, id), `open ${id}`);
      const opened = openRailway(must(findRailway(readRailways(storage).record, id)));
      if (opened.kind === 'unreadable') throw new Error(`unreadable ${id}`);
      history = createHistory(opened.layout);
    };
    const keep = (next: EditHistory, what: string): void => {
      history = next;
      write((record) => saveDrawing(record, openId, history.present), what);
      expected.set(openId, encodeSavedLayout(history.present));
    };
    const add = (): void => {
      let id = '';
      write((record) => {
        const added = must(addRailway(record, bare()));
        id = added.id;
        return added.record;
      }, 'add');
      expected.set(id, encodeSavedLayout(bare()));
      open(id);
      counts.news += 1;
    };
    add();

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
      const what = `action ${action}`;
      const choice = pick(20);
      const layer = pick(4) === 0 ? 'road' : 'track';
      if (choice < 9) {
        counts.strokes += 1;
        keep(pushEdit(history, previewKindStroke(history.present, walk(), layer).result.layout), what);
      } else if (choice < 11) {
        counts.rubs += 1;
        keep(pushEdit(history, eraseStroke(history.present, walk(), layer).layout), what);
      } else if (choice < 12) {
        counts.undos += 1;
        keep(undo(history), what);
      } else if (choice < 15) {
        counts.switches += 1;
        const ids = [...expected.keys()];
        open(must(ids[pick(ids.length)]));
      } else if (choice < 17) {
        const { record } = readRailways(storage);
        if (newTile(record) === 'new' && record.railways.length < MAX_OWN_RAILWAYS) add();
        else {
          // Six: the screen asks which one, and the answer is No, so nothing is written.
          const before = JSON.stringify(record);
          const cards = railwayCards(record, sampleLayout).filter((card) => canPick(card, 'replace'));
          expect(cards.length).toBeGreaterThan(0);
          expect(JSON.stringify(readRailways(storage).record)).toBe(before);
          counts.refused += 1;
        }
      } else {
        // Drive, change, go back to the last ride, then Undo to the newer one.
        write((record) => markRide(record, openId), what);
        const driven = history.present;
        keep(pushEdit(history, previewKindStroke(history.present, walk(), layer).result.layout), what);
        const ride = must(findRailway(readRailways(storage).record, openId)).lastRide;
        if (ride === encodeSavedLayout(driven) && encodeSavedLayout(history.present) !== ride) {
          counts.backs += 1;
          const newer = encodeSavedLayout(history.present);
          keep(pushEdit(history, driven), what);
          keep(undo(history), what);
          expect(encodeSavedLayout(history.present)).toBe(newer);
        }
      }

      const { record } = readRailways(storage);
      expect(record.railways.filter(isRailway).length, what).toBe(expected.size);
      if (action % RELOAD_EVERY === 0) {
        counts.reloads += 1;
        for (const [id, drawing] of expected) expect(must(findRailway(record, id)).drawing, `${what} ${id}`).toBe(drawing);
        expect(record.player.openId).toBe(openId);
        open(openId);
      }
    }
    const { record } = readRailways(storage);
    for (const [id, drawing] of expected) expect(must(findRailway(record, id)).drawing, id).toBe(drawing);
    console.log(JSON.stringify(counts));
    expect(expected.size).toBe(MAX_OWN_RAILWAYS);
    expect(counts.reloads).toBe(ACTIONS / RELOAD_EVERY);
    for (const value of Object.values(counts)) expect(value).toBeGreaterThan(0);
  });
});
