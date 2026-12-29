import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { IDEA_STARS } from './ideas';
import { awardDelivery } from './progress';
import { createProgressKeeper, type Table } from './progressKeeper';
import { addRailway, decodeRecord, emptyRecord, encodeRecord, findRailway, type RailwayRecord } from './railwayRecord';
import { RAILWAYS_KEY, readRailways, updateRailways } from './railwayStore';
import type { StorageLike } from './remembered';

function memory(): StorageLike & { refuse: boolean; text(): string | null } {
  const items = new Map<string, string>();
  return {
    refuse: false,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) {
      if (this.refuse) throw new Error('refused');
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
    text: () => items.get(RAILWAYS_KEY) ?? null,
  };
}

function own(): { record: RailwayRecord; id: string } {
  const added = addRailway(emptyRecord(), sampleLayout);
  if (!added) throw new Error('no room');
  return added;
}

describe('awardDelivery', () => {
  it('adds the stars and one house to an own railway, and adds up', () => {
    const { record, id } = own();
    const twice = awardDelivery(awardDelivery(record, id, 'station-1', 3), id, 'station-1', 2);
    expect(twice.player.stars).toBe(5);
    expect(findRailway(twice, id)?.towns).toEqual({ 'station-1': 2 });
    expect(record.player.stars).toBe(0);
  });

  it('keeps only the stars on the ready-made railway', () => {
    const { record, id } = own();
    const next = awardDelivery(record, null, 'station-1', 2);
    expect(next.player.stars).toBe(2);
    expect(findRailway(next, id)?.towns).toEqual({});
  });

  it('defaults missing values and keeps unknown keys and an entry it cannot read', () => {
    const decoded = decodeRecord(JSON.stringify({ version: 1, extra: 1, player: { mood: 'happy' }, railways: [{ odd: true }, { id: 'railway-1', drawing: 'x', note: 'n' }] }));
    if (decoded.kind !== 'record') throw new Error('unreadable');
    const after = JSON.parse(encodeRecord(awardDelivery(decoded.record, 'railway-1', 'station-2', 1))) as Record<string, never>;
    expect(after).toMatchObject({ extra: 1, player: { mood: 'happy', stars: 1 }, railways: [{ odd: true }, { id: 'railway-1', note: 'n', towns: { 'station-2': 1 } }] });
  });

  it('is there when read again, and a refused write leaves the old text', () => {
    const storage = memory();
    const { record, id } = own();
    updateRailways(storage, () => record);
    expect(updateRailways(storage, (r) => awardDelivery(r, id, 'station-1', 3))).toBe('saved');
    expect(readRailways(storage).record.player.stars).toBe(3);
    const before = storage.text();
    storage.refuse = true;
    expect(updateRailways(storage, (r) => awardDelivery(r, id, 'station-1', 3))).toBe('failed');
    expect(storage.text()).toBe(before);
  });
});

describe('the progress keeper', () => {
  const setUp = () => {
    const storage = memory();
    const { record, id } = own();
    updateRailways(storage, () => record);
    const outcomes: string[] = [];
    return { storage, id, outcomes, keeper: createProgressKeeper(storage, (o) => outcomes.push(o)) };
  };

  it('writes an award at once, added to what another tab wrote', () => {
    const { storage, id, keeper } = setUp();
    updateRailways(storage, (r) => awardDelivery(r, null, 'x', 4));
    keeper.award({ id, ready: false }, 'station-1', 2);
    expect(keeper.stars()).toBe(6);
    expect(keeper.towns({ id, ready: false })).toEqual({ 'station-1': 1 });
  });

  it('holds what a write did not keep, shows it, and writes it once later to the same railway', () => {
    const { storage, id, keeper } = setUp();
    const table: Table = { id, ready: false };
    storage.refuse = true;
    keeper.award(table, 'station-1', 3);
    expect(keeper.stars()).toBe(3);
    expect(keeper.towns(table)).toEqual({ 'station-1': 1 });
    expect(keeper.towns({ id: 'railway-2', ready: false })).toEqual({});
    storage.refuse = false;
    keeper.flush();
    keeper.flush();
    expect(readRailways(storage).record.player.stars).toBe(3);
    expect(findRailway(readRailways(storage).record, id)?.towns).toEqual({ 'station-1': 1 });
    expect(keeper.stars()).toBe(3);
  });

  it('gives a table its houses once it has an id', () => {
    const { storage, id, keeper } = setUp();
    const table: Table = { id: null, ready: false };
    keeper.award(table, 'station-1', 2);
    expect(readRailways(storage).record.player.stars).toBe(2);
    expect(keeper.towns(table)).toEqual({ 'station-1': 1 });
    table.id = id;
    keeper.flush();
    expect(findRailway(readRailways(storage).record, id)?.towns).toEqual({ 'station-1': 1 });
    expect(keeper.stars()).toBe(2);
    expect(keeper.towns(table)).toEqual({ 'station-1': 1 });
  });

  it('keeps the ready-made houses for the visit and only the stars in the record', () => {
    const { storage, id, keeper } = setUp();
    const ready: Table = { id: null, ready: true };
    keeper.award(ready, 'station-4', 2);
    expect(keeper.towns(ready)).toEqual({ 'station-4': 1 });
    expect(findRailway(readRailways(storage).record, id)?.towns).toEqual({});
    expect(readRailways(storage).record.player.stars).toBe(2);
  });
});

describe('the visitor\'s delivery', () => {
  const played = (): { storage: ReturnType<typeof memory>; table: Table } => {
    const storage = memory();
    const { record, id } = own();
    updateRailways(storage, () => ({ ...record, player: { ...record.player, firstDay: '2027-01-04' } }));
    return { storage, table: { id, ready: false } };
  };

  it('writes the visitor, the stars and the house together', () => {
    const { storage, table } = played();
    createProgressKeeper(storage, () => {}).award(table, 'station-1', 2, '2027-01-05');
    const { record } = readRailways(storage);
    expect(record.player).toMatchObject({ stars: 2, lastVisitorDate: '2027-01-05', visitorsDelivered: 1 });
    expect(findRailway(record, table.id)?.towns).toEqual({ 'station-1': 1 });
  });

  it('adds no second reward when another tab brought today\'s visitor', () => {
    const { storage, table } = played();
    const other = createProgressKeeper(storage, () => {});
    const keeper = createProgressKeeper(storage, () => {});
    expect(other.award(table, 'station-1', 3, '2027-01-05')).toBe(true);
    expect(keeper.award(table, 'station-1', 3, '2027-01-05')).toBe(false);
    expect(keeper.stars()).toBe(3);
    expect(readRailways(storage).record.player.visitorsDelivered).toBe(1);
    expect(keeper.towns(table)).toEqual({ 'station-1': 1 });
  });

  it('is written once after a refused write', () => {
    const { storage, table } = played();
    const keeper = createProgressKeeper(storage, () => {});
    storage.refuse = true;
    expect(keeper.award(table, 'station-1', 2, '2027-01-05')).toBe(true);
    storage.refuse = false;
    keeper.flush();
    keeper.flush();
    expect(readRailways(storage).record.player).toMatchObject({ stars: 2, visitorsDelivered: 1 });
  });

  it('writes a held idea sticker and a held visitor once each', () => {
    const { storage, table } = played();
    const keeper = createProgressKeeper(storage, () => {});
    storage.refuse = true;
    keeper.earn('loop');
    keeper.award(table, 'station-1', 2, '2027-01-05');
    expect(keeper.stars()).toBe(2 + IDEA_STARS);
    storage.refuse = false;
    keeper.flush();
    keeper.flush();
    expect(readRailways(storage).record.player).toMatchObject({ stars: 2 + IDEA_STARS, stickers: ['loop'], visitorsDelivered: 1 });
  });

  it('keeps a held idea sticker when another tab brought the visitor first', () => {
    const { storage, table } = played();
    const keeper = createProgressKeeper(storage, () => {});
    storage.refuse = true;
    keeper.earn('loop');
    storage.refuse = false;
    createProgressKeeper(storage, () => {}).award(table, 'station-1', 3, '2027-01-05');
    expect(keeper.award(table, 'station-1', 3, '2027-01-05')).toBe(false);
    expect(keeper.stars()).toBe(3 + IDEA_STARS);
    expect(readRailways(storage).record.player).toMatchObject({ stickers: ['loop'], visitorsDelivered: 1 });
  });
});
