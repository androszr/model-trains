import { describe, expect, it } from 'vitest';
import { placeStation, removeStation } from '../edit/station';
import { emptyLayout } from '../edit/empty';
import { sampleLayout } from '../layouts/sample';
import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { makeLayout, must, oval } from '../track/testLayouts';
import { MAX_TOWN_COUNT } from '../track/town';
import type { Layout } from '../track/types';
import {
  addRailway,
  bumpTown,
  CANNOT_OPEN_NOTE,
  copyOldSave,
  decodeRecord,
  emptyRecord,
  encodeRecord,
  findRailway,
  holdsId,
  isRailway,
  keepDrawing,
  markRide,
  MAX_OWN_RAILWAYS,
  nextStationAfter,
  openRailway,
  bareRailway,
  replaceRailway,
  type Railway,
  type RailwayRecord,
  retiredStationIds,
  SAVE_FAILED_NOTE,
  saveDrawing,
  SAVING_OFF_NOTE,
  setOpen,
  SIX_RAILWAYS_NOTE,
  WOULD_NOT_START_NOTE,
} from './railwayRecord';
import { stampDay } from './visitor';

const loop = (): Layout => makeLayout(oval(2, 2, 8), 16, 10);
const drawingOf = (record: RailwayRecord, id: string): string => must(findRailway(record, id)).drawing;
// A straight turned across the loop: the track either side no longer meets it.
const gap = (): Layout => ({ ...loop(), pieces: loop().pieces.map((p) => (p.id === 'o-top-5' ? { ...p, rotation: 1 } : p)) });
const read = (text: string): RailwayRecord => {
  const decoded = decodeRecord(text);
  if (decoded.kind !== 'record') throw new Error(decoded.kind);
  return decoded.record;
};
const only = (record: RailwayRecord): Railway => must(record.railways.filter(isRailway)[0]);
const one = (layout: Layout = loop()): RailwayRecord => must(addRailway(emptyRecord(), layout)).record;

describe('decoding', () => {
  it('gives every missing key its default', () => {
    const record = read('{"railways":[{"id":"railway-1","drawing":"x"}]}');
    expect(record.version).toBe(1);
    expect(record.player).toEqual({ stars: 0, prizesOpened: [], prizesChosen: {}, stickers: [], openId: null, lastOwnId: null, lastVisitorDate: null, firstDay: null, lastDay: null, visitorsDelivered: 0 });
    expect(only(record)).toEqual({ id: 'railway-1', drawing: 'x', sound: false, lastRide: null, towns: {}, nextStation: 1 });
    expect(read('{}').railways).toEqual([]);
  });

  it('gives a wrong-typed known key its default', () => {
    const record = read('{"player":{"stars":"9","openId":4},"railways":[{"id":"railway-1","drawing":"x","sound":"yes","towns":[],"nextStation":-3}]}');
    expect(record.player.stars).toBe(0);
    expect(record.player.openId).toBeNull();
    expect(only(record)).toMatchObject({ sound: false, towns: {}, nextStation: 1 });
  });

  it('writes unknown keys back and drops __proto__', () => {
    const text = '{"version":1,"later":[1],"__proto__":{"a":1},"player":{"hat":"red","__proto__":{}},"railways":[{"id":"railway-1","drawing":"x","paint":"blue","__proto__":{}}]}';
    const back = JSON.parse(encodeRecord(read(text))) as { later: unknown; player: { hat: string }; railways: { paint: string }[] };
    expect(back.later).toEqual([1]);
    expect(back.player.hat).toBe('red');
    expect(must(back.railways[0]).paint).toBe('blue');
    expect(encodeRecord(read(text))).not.toContain('__proto__');
  });

  it('tells a newer record from an unreadable one', () => {
    expect(decodeRecord('{"version":2}').kind).toBe('newer');
    expect(decodeRecord('{"railways":').kind).toBe('unreadable');
    expect(decodeRecord('[]').kind).toBe('unreadable');
    expect(decodeRecord('{"railways":{"a":1}}').kind).toBe('unreadable');
    expect(decodeRecord(`{"x":"${'a'.repeat(4_000_001)}"}`).kind).toBe('unreadable');
  });

  it('keeps an entry it cannot read, word for word, and counts it among the six', () => {
    const record = read('{"railways":[{"id":"railway-1","shape":7},"odd"]}');
    expect(holdsId(record, 'railway-1')).toBe(true);
    expect((JSON.parse(encodeRecord(record)) as { railways: unknown[] }).railways).toEqual([{ id: 'railway-1', shape: 7 }, 'odd']);
    let full = record;
    for (let i = 2; i < MAX_OWN_RAILWAYS; i += 1) full = must(addRailway(full, loop())).record;
    expect(full.railways).toHaveLength(MAX_OWN_RAILWAYS);
    expect(full.railways.filter(isRailway).map((r) => r.id)).toEqual(['railway-2', 'railway-3', 'railway-4', 'railway-5']);
    expect(addRailway(full, loop())).toBeNull();
    expect(keepDrawing(full, null, loop())).toBeNull();
  });
});

describe('the earlier save', () => {
  it('gives no railway when there is none', () => {
    expect(copyOldSave(null).railways).toEqual([]);
    expect(copyOldSave(null).player.openId).toBeNull();
  });

  it('copies an unreadable one byte for byte, so it stays listed', () => {
    const record = copyOldSave('{oops');
    expect(only(record)).toMatchObject({ id: 'railway-1', drawing: '{oops', sound: false, lastRide: null });
    expect(record.player).toMatchObject({ openId: 'railway-1', lastOwnId: 'railway-1' });
    expect(openRailway(only(record))).toEqual({ kind: 'unreadable', reason: 'unreadable' });
  });
});

describe('saving', () => {
  it('refuses a seventh railway', () => {
    let record = emptyRecord();
    for (let i = 0; i < 6; i += 1) record = must(addRailway(record, loop())).record;
    expect(addRailway(record, loop())).toBeNull();
  });

  it('keeps an unsound drawing and marks it', () => {
    const record = saveDrawing(one(), 'railway-1', gap());
    expect(only(record).sound).toBe(false);
    expect(only(record).drawing).toBe(encodeSavedLayout(gap()));
  });

  it('moves the last ride only on Drive, to any drawing with track', () => {
    const first = one();
    expect(only(first).lastRide).toBeNull();
    const driven = markRide(first, 'railway-1');
    const changed = saveDrawing(driven, 'railway-1', gap());
    expect(only(changed).lastRide).toBe(only(first).drawing);
    const again = markRide(changed, 'railway-1');
    expect(only(again).sound).toBe(false);
    expect(only(again).lastRide).toBe(encodeSavedLayout(gap()));
    const opened = openRailway(only(again));
    expect(opened.kind === 'build' && opened.lastRide?.pieces).toHaveLength(gap().pieces.length);
  });

  it('never copies a drawing with no track to the last ride', () => {
    const driven = markRide(one(), 'railway-1');
    const bare = saveDrawing(driven, 'railway-1', emptyLayout(loop()));
    expect(only(markRide(bare, 'railway-1')).lastRide).toBe(only(driven).lastRide);
  });

  it('makes the first change to the ready-made railway a new one that is open', () => {
    const { record, id } = must(keepDrawing(emptyRecord(), null, loop()));
    expect(record.player).toMatchObject({ openId: id, lastOwnId: id });
    expect(setOpen(record, null).player).toMatchObject({ openId: null, lastOwnId: id });
  });
});

describe('opening', () => {
  const entry = (drawing: string): Railway => ({ ...only(one()), drawing });

  it('drives a sound railway that the train can start on', () => {
    expect(openRailway(entry(encodeSavedLayout(sampleLayout))).kind).toBe('drive');
  });

  it('builds an unsound one and an empty table', () => {
    expect(openRailway(entry(encodeSavedLayout(gap()))).kind).toBe('build');
    expect(openRailway(entry(encodeSavedLayout(emptyLayout(loop())))).kind).toBe('build');
  });

  it('cannot open what cannot be drawn', () => {
    const twice: Layout = { ...loop(), pieces: [...loop().pieces, must(loop().pieces[0])] };
    expect(openRailway(entry(encodeSavedLayout(twice))).kind).toBe('unreadable');
    expect(openRailway(entry(encodeSavedLayout({ ...loop(), board: { cols: 161, rows: 10 } }))).kind).toBe('unreadable');
    expect(openRailway(entry('{"format":9}'))).toEqual({ kind: 'unreadable', reason: 'newer' });
  });
});

describe('station ids', () => {
  it('never hands a removed station its number again', () => {
    let layout = loop();
    let floor = 1;
    layout = placeStation(layout, { col: 4, row: 2 }, retiredStationIds(floor)).layout;
    layout = placeStation(layout, { col: 4, row: 3 }, retiredStationIds(floor)).layout;
    floor = nextStationAfter(layout, floor);
    expect(floor).toBe(3);
    layout = removeStation(layout, 'station-2').layout;
    floor = nextStationAfter(layout, floor);
    const placed = placeStation(layout, { col: 4, row: 3 }, retiredStationIds(floor));
    expect(placed.selected).toBe('station-3');
  });

  it('keeps the counter with the railway, only going up', () => {
    const withStation = placeStation(loop(), { col: 4, row: 2 }).layout;
    const record = one(withStation);
    expect(only(record).nextStation).toBe(2);
    expect(only(saveDrawing(record, 'railway-1', loop())).nextStation).toBe(2);
    expect(only(saveDrawing(record, 'railway-1', loop(), 7)).nextStation).toBe(7);
    expect(decodeSavedLayout(only(record).drawing).kind).toBe('layout');
    expect(findRailway(record, null)).toBeUndefined();
  });
});

describe('town counts', () => {
  const two = (record: RailwayRecord): RailwayRecord => bumpTown(bumpTown(record, 'railway-1', 'station-1'), 'railway-1', 'station-1');

  it('counts a new town and an old one, up to the cap, and nothing on an unknown railway', () => {
    const record = one();
    expect(only(two(record)).towns).toEqual({ 'station-1': 2 });
    expect(only(record).towns).toEqual({});
    expect(bumpTown(record, 'railway-9', 'station-1')).toBe(record);
    const full = { ...record, railways: [{ ...only(record), towns: { 'station-1': MAX_TOWN_COUNT } }] };
    expect(only(bumpTown(full, 'railway-1', 'station-1')).towns).toEqual({ 'station-1': MAX_TOWN_COUNT });
  });

  it('is kept when read again, when the drawing is saved and when it is driven', () => {
    const counted = two(one());
    expect(only(read(encodeRecord(counted))).towns).toEqual({ 'station-1': 2 });
    expect(only(markRide(saveDrawing(counted, 'railway-1', gap()), 'railway-1')).towns).toEqual({ 'station-1': 2 });
    expect(only(markRide(counted, 'railway-1')).towns).toEqual({ 'station-1': 2 });
  });

  it('starts empty on a replaced railway', () => {
    const counted = two(one());
    const replaced = must(replaceRailway(counted, 'railway-1', loop(), drawingOf(counted, 'railway-1')));
    expect(must(findRailway(replaced.record, replaced.id)).towns).toEqual({});
  });

  it('gives a station built after a removal no town', () => {
    let layout = placeStation(loop(), { col: 4, row: 2 }).layout;
    const counted = bumpTown(one(layout), 'railway-1', 'station-1');
    layout = removeStation(layout, 'station-1').layout;
    const floor = only(counted).nextStation;
    const placed = placeStation(layout, { col: 4, row: 2 }, retiredStationIds(floor));
    expect(placed.selected).toBe('station-2');
    const saved = only(saveDrawing(counted, 'railway-1', placed.layout));
    expect(saved.towns).toEqual({ 'station-1': 1 });
  });
});

describe('the notes', () => {
  it.each([SAVE_FAILED_NOTE, SIX_RAILWAYS_NOTE, SAVING_OFF_NOTE, CANNOT_OPEN_NOTE, WOULD_NOT_START_NOTE])('%s is at most twelve words', (note) => {
    expect(note.trim().split(/\s+/).length).toBeLessThanOrEqual(12);
  });
});

describe('a bare railway and replacing one', () => {
  const bare = (): Layout => ({ ...loop(), pieces: [] });
  const six = (): RailwayRecord => {
    let record = emptyRecord();
    for (let n = 0; n < MAX_OWN_RAILWAYS; n += 1) record = must(addRailway(record, loop())).record;
    return record;
  };

  it('finds only a railway with nothing in it and no ride to go back to', () => {
    const withBare = must(addRailway(must(addRailway(emptyRecord(), loop())).record, bare())).record;
    expect(bareRailway(withBare)?.id).toBe('railway-2');
    expect(bareRailway(six())).toBeUndefined();
    const driven = markRide(saveDrawing(must(addRailway(emptyRecord(), loop())).record, 'railway-1', loop()), 'railway-1');
    expect(bareRailway(saveDrawing(driven, 'railway-1', bare()))).toBeUndefined();
  });

  it('puts a new one in the slot, keeps the other five byte for byte and opens it', () => {
    const record = six();
    const before = record.railways.map((entry) => JSON.stringify(entry));
    const out = must(replaceRailway(record, 'railway-3', bare(), drawingOf(record, 'railway-3')));
    expect(out.id).toBe('railway-7');
    expect(out.record.player.openId).toBe('railway-7');
    expect(out.record.railways).toHaveLength(MAX_OWN_RAILWAYS);
    out.record.railways.forEach((entry, i) => {
      if (i !== 2) expect(JSON.stringify(entry)).toBe(before[i]);
    });
    expect(out.record.railways[2]).toMatchObject({ id: 'railway-7', towns: {}, lastRide: null });
    expect(record.railways.map((entry) => JSON.stringify(entry))).toEqual(before);
  });

  it('never gives a replaced id out again', () => {
    const first = must(replaceRailway(six(), 'railway-3', bare(), drawingOf(six(), 'railway-3')));
    const second = must(replaceRailway(first.record, first.id, bare(), drawingOf(first.record, first.id)));
    expect([first.id, second.id]).toEqual(['railway-7', 'railway-8']);
  });

  it('refuses one it cannot read, and one that is not there', () => {
    const record = six();
    const damaged: RailwayRecord = { ...record, railways: record.railways.map((e) => (isRailway(e) && e.id === 'railway-2' ? { ...e, drawing: '{junk' } : e)) };
    expect(replaceRailway(damaged, 'railway-2', bare(), '{junk')).toBeNull();
    expect(replaceRailway(record, 'railway-99', bare(), '')).toBeNull();
  });

  it('writes nothing when the drawing changed since it was shown, or the railway has gone', () => {
    const record = six();
    const shown = drawingOf(record, 'railway-3');
    const changed = saveDrawing(record, 'railway-3', bare());
    const before = JSON.stringify(changed);
    expect(replaceRailway(changed, 'railway-3', bare(), shown)).toBeNull();
    expect(JSON.stringify(changed)).toBe(before);
    const gone: RailwayRecord = { ...record, railways: record.railways.filter((e) => !(isRailway(e) && e.id === 'railway-3')) };
    expect(replaceRailway(gone, 'railway-3', bare(), shown)).toBeNull();
  });
});

describe('the days and visitors', () => {
  it('reads an old record with the defaults, and damaged values as none', () => {
    const old = read('{"player":{"stars":3},"railways":[]}').player;
    expect(old).toMatchObject({ firstDay: null, lastDay: null, lastVisitorDate: null, visitorsDelivered: 0 });
    const damaged = read('{"player":{"firstDay":"soon","lastDay":7,"lastVisitorDate":"9999-99-99","visitorsDelivered":-2}}').player;
    expect(damaged).toMatchObject({ firstDay: null, lastDay: null, lastVisitorDate: null, visitorsDelivered: 0 });
    for (const bad of ['"3"', '1.5', 'null']) expect(read(`{"player":{"visitorsDelivered":${bad}}}`).player.visitorsDelivered).toBe(0);
  });

  it('round-trips the new keys beside an unknown one', () => {
    const text = '{"version":1,"player":{"stars":2,"firstDay":"2027-01-04","lastDay":"2027-01-05","lastVisitorDate":"2027-01-05","visitorsDelivered":1,"later":[1]},"railways":[]}';
    const again = read(encodeRecord(read(text))).player;
    expect(again).toMatchObject({ firstDay: '2027-01-04', lastDay: '2027-01-05', lastVisitorDate: '2027-01-05', visitorsDelivered: 1, later: [1] });
  });

  it('leaves the drawings and stars byte for byte after a day stamp', () => {
    const record = one();
    record.player.stars = 5;
    const stamped = { ...record, player: stampDay(record.player, '2027-01-04').player };
    const after = read(encodeRecord(stamped));
    expect(drawingOf(after, 'railway-1')).toBe(drawingOf(record, 'railway-1'));
    expect(after.player.stars).toBe(5);
    expect(after.player.openId).toBe(record.player.openId);
  });
});
