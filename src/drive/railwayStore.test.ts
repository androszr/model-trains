import { describe, expect, it } from 'vitest';
import { decodeSavedLayout, encodeSavedLayout, MAX_SAVED_LAYOUT_CHARS } from '../track/savedLayout';
import { makeLayout, must, oval } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { SAVED_LAYOUT_KEY } from './layoutStore';
import { findRailway, isRailway, keepDrawing, MAX_RECORD_CHARS, openRailway, type Railway, saveDrawing } from './railwayRecord';
import { RAILWAYS_KEY, readRailways, UNREAD_KEY, updateRailways } from './railwayStore';
import type { StorageLike } from './remembered';
import { ROAD_RAISE_HILL_SAVE, SHIPPED_MAP_SAVE, SMALL_TABLE_SAVE } from './todaySaves.fixtures';

interface Memory extends StorageLike {
  data: Map<string, string>;
  /** Every key written or removed, in order. */
  touched: string[];
  full: boolean;
}

function memory(start: Record<string, string> = {}): Memory {
  const data = new Map(Object.entries(start));
  const touched: string[] = [];
  const store: Memory = {
    data,
    touched,
    full: false,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (store.full) throw new Error('quota');
      touched.push(key);
      data.set(key, value);
    },
    removeItem: (key) => {
      touched.push(key);
      data.delete(key);
    },
  };
  return store;
}

const loop = (straights = 8): Layout => makeLayout(oval(2, 2, straights), 16, 10);
const add = (storage: StorageLike, layout: Layout) => updateRailways(storage, (record) => keepDrawing(record, null, layout)?.record ?? null);
const railways = (storage: StorageLike): Railway[] => readRailways(storage).record.railways.filter(isRailway);

describe.each([
  ['the shipped map', SHIPPED_MAP_SAVE],
  ['a small table with a station', SMALL_TABLE_SAVE],
  ['road, a raised stretch and a hill', ROAD_RAISE_HILL_SAVE],
])('the earlier save of %s', (_name, text) => {
  it('is copied in unchanged, opens to drive, and is never written again', () => {
    const storage = memory({ [SAVED_LAYOUT_KEY]: text });
    const read = readRailways(storage);
    expect(read.state).toBe('copied');
    const entry = must(findRailway(read.record, read.record.player.openId));
    expect(entry.drawing).toBe(text);
    expect(entry.lastRide).toBe(text);
    const opened = openRailway(entry);
    const decoded = decodeSavedLayout(text);
    if (decoded.kind !== 'layout' || opened.kind !== 'drive') throw new Error('not driven');
    expect(opened.layout).toEqual(decoded.layout);
    for (let i = 0; i < 3; i += 1) expect(updateRailways(storage, (record) => saveDrawing(record, 'railway-1', loop(4 + i)))).toBe('saved');
    expect(storage.data.get(SAVED_LAYOUT_KEY)).toBe(text);
    expect(storage.touched.every((key) => key === RAILWAYS_KEY)).toBe(true);
  });
});

/** Straights in rows over the whole table, `rows` deep: the longest drawing a table of this size can hold. */
const rowsOfTrack = (cols: number, rows: number): Layout =>
  makeLayout(
    Array.from({ length: cols * rows }, (_, i) => ({ id: `straight-${i + 1}`, kind: 'straight' as const, col: i % cols, row: Math.floor(i / cols), rotation: 0 as const })),
    cols,
    48,
  );

describe('what could not be read back', () => {
  it('is never written: a drawing over the limit leaves the earlier one in place', () => {
    const storage = memory();
    expect(add(storage, loop())).toBe('saved');
    const before = storage.data.get(RAILWAYS_KEY);
    const full = rowsOfTrack(80, 48);
    expect(encodeSavedLayout(full).length).toBeGreaterThan(MAX_SAVED_LAYOUT_CHARS);
    expect(updateRailways(storage, (record) => saveDrawing(record, 'railway-1', full))).toBe('failed');
    expect(add(storage, full)).toBe('failed');
    expect(storage.data.get(RAILWAYS_KEY)).toBe(before);
  });

  it('saves and reopens an 80 x 48 table that fits', () => {
    const storage = memory();
    const most = rowsOfTrack(80, 40);
    expect(encodeSavedLayout(most).length).toBeLessThanOrEqual(MAX_SAVED_LAYOUT_CHARS);
    expect(add(storage, most)).toBe('saved');
    const opened = openRailway(must(railways(storage)[0]));
    if (opened.kind === 'unreadable') throw new Error('not reopened');
    expect(opened.layout.pieces).toHaveLength(most.pieces.length);
  });

  it('is never written: a record over the limit', () => {
    const storage = memory();
    expect(add(storage, loop())).toBe('saved');
    const grown = JSON.parse(must(storage.data.get(RAILWAYS_KEY))) as Record<string, unknown>;
    grown.later = 'a'.repeat(MAX_RECORD_CHARS - JSON.stringify(grown).length - 100);
    storage.data.set(RAILWAYS_KEY, JSON.stringify(grown));
    const before = storage.data.get(RAILWAYS_KEY);
    expect(add(storage, loop(4))).toBe('failed');
    expect(storage.data.get(RAILWAYS_KEY)).toBe(before);
    expect(readRailways(storage).state).toBe('record');
  });

  it('keeps saving beside an earlier save that was already too long, and writes nothing aside for a refused change', () => {
    const long = 'x'.repeat(MAX_SAVED_LAYOUT_CHARS + 1);
    const storage = memory({ [SAVED_LAYOUT_KEY]: long });
    expect(add(storage, loop())).toBe('saved');
    expect(must(railways(storage)[0]).drawing).toBe(long);
    const broken = memory({ [RAILWAYS_KEY]: '{broken' });
    expect(add(broken, rowsOfTrack(80, 48))).toBe('failed');
    expect(broken.touched).toEqual([]);
  });
});

describe('writing', () => {
  it('leaves the stored record whole when the browser refuses', () => {
    const storage = memory();
    expect(add(storage, loop())).toBe('saved');
    const before = storage.data.get(RAILWAYS_KEY);
    storage.full = true;
    expect(updateRailways(storage, (record) => saveDrawing(record, 'railway-1', loop(2)))).toBe('failed');
    expect(storage.data.get(RAILWAYS_KEY)).toBe(before);
    expect(add(null as unknown as StorageLike, loop())).toBe('failed');
  });

  it('writes nothing when the browser will not be read', () => {
    const storage = memory();
    storage.getItem = () => {
      throw new Error('refused');
    };
    expect(add(storage, loop())).toBe('failed');
    expect(storage.touched).toEqual([]);
  });

  it('says full at six and writes nothing', () => {
    const storage = memory();
    for (let i = 0; i < 6; i += 1) expect(add(storage, loop())).toBe('saved');
    const before = storage.data.get(RAILWAYS_KEY);
    expect(add(storage, loop())).toBe('full');
    expect(storage.data.get(RAILWAYS_KEY)).toBe(before);
  });

  it('sets a record it cannot read aside before writing over it', () => {
    const storage = memory({ [RAILWAYS_KEY]: '{broken', [SAVED_LAYOUT_KEY]: encodeSavedLayout(loop()) });
    expect(readRailways(storage).state).toBe('setAside');
    expect(add(storage, loop(4))).toBe('saved');
    expect(storage.data.get(UNREAD_KEY)).toBe('{broken');
    expect(railways(storage)).toHaveLength(2);
  });

  it('is blocked, writing nothing, when the aside place holds another text or cannot be written', () => {
    const taken = memory({ [RAILWAYS_KEY]: '{broken', [UNREAD_KEY]: '{older' });
    expect(add(taken, loop())).toBe('blocked');
    expect(taken.touched).toEqual([]);
    const full = memory({ [RAILWAYS_KEY]: '{broken' });
    full.full = true;
    expect(add(full, loop())).toBe('blocked');
    expect(full.data.get(RAILWAYS_KEY)).toBe('{broken');
  });

  it('never writes over a newer record', () => {
    const storage = memory({ [RAILWAYS_KEY]: '{"version":2,"railways":[]}' });
    expect(readRailways(storage).state).toBe('newer');
    expect(add(storage, loop())).toBe('blocked');
    expect(storage.touched).toEqual([]);
  });

  it('keeps both railways when two tabs write in turn', () => {
    const storage = memory();
    const first = readRailways(storage);
    const second = readRailways(storage);
    expect(first.record.railways).toEqual(second.record.railways);
    expect(add(storage, loop(4))).toBe('saved');
    expect(add(storage, loop(6))).toBe('saved');
    expect(updateRailways(storage, (record) => saveDrawing(record, 'railway-1', loop(2)))).toBe('saved');
    expect(railways(storage).map((r) => r.drawing)).toEqual([encodeSavedLayout(loop(2)), encodeSavedLayout(loop(6))]);
  });
});
