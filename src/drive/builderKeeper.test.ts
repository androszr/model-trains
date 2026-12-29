import { describe, expect, it } from 'vitest';
import { newRailwayLayout } from '../edit/buildStation';
import type { Builder } from './buildAsk';
import { createBuilderKeeper } from './builderKeeper';
import type { Table } from './progressKeeper';
import { emptyRecord, encodeRecord, keepDrawing } from './railwayRecord';
import { RAILWAYS_KEY, type SaveOutcome } from './railwayStore';

const note: Builder = { seen: ['station2'], since: 2, fresh: 'station2' };

function fake() {
  const added = keepDrawing(emptyRecord(), null, newRailwayLayout());
  if (!added) throw new Error('no record');
  const record = JSON.parse(encodeRecord(added.record)) as { railways: Record<string, unknown>[] };
  Object.assign(record.railways[0] ?? {}, { later: { kept: true }, towns: { 'station-1': 2 } });
  const items = new Map([[RAILWAYS_KEY, JSON.stringify(record)]]);
  const state = { broken: false, writes: 0 };
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (state.broken) throw new Error('full');
      state.writes += 1;
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  };
  const stored = () => (JSON.parse(items.get(RAILWAYS_KEY) ?? '') as { railways: Record<string, unknown>[] }).railways[0] ?? {};
  const outcomes: SaveOutcome[] = [];
  const keeper = () => createBuilderKeeper(storage, (outcome) => outcomes.push(outcome));
  return { id: added.id, state, stored, keeper, outcomes };
}

describe('the builder keeper', () => {
  it('keeps the note with the railway and leaves its other keys byte for byte', () => {
    const { id, stored, keeper } = fake();
    const before = stored();
    const table: Table = { id, ready: false };
    expect(keeper().read(table)).toBeNull();
    keeper().write(table, note);
    const { builder, ...rest } = stored();
    expect(builder).toEqual(note);
    expect(JSON.stringify(rest)).toBe(JSON.stringify(before));
    expect(keeper().read(table)).toEqual(note);
  });

  it('leaves a record that cannot be read as it is', () => {
    let text = '{junk';
    let writes = 0;
    const storage = {
      getItem: (key: string) => (key === RAILWAYS_KEY ? text : null),
      setItem: (_key: string, value: string) => {
        writes += 1;
        text = value;
      },
      removeItem: () => undefined,
    };
    createBuilderKeeper(storage, () => undefined).write({ id: 'railway-1', ready: false }, note);
    expect(writes).toBe(0);
    expect(text).toBe('{junk');
  });

  it('holds the note in memory when the write fails, and writes it later', () => {
    const { id, state, stored, keeper, outcomes } = fake();
    const table: Table = { id, ready: false };
    const held = keeper();
    state.broken = true;
    held.write(table, note);
    expect(outcomes).toEqual(['failed']);
    expect(held.read(table)).toEqual(note);
    expect(stored().builder).toBeUndefined();
    state.broken = false;
    held.flush(table);
    expect(stored().builder).toEqual(note);
  });

  it('writes an unsaved table once it has an id', () => {
    const { id, state, stored, keeper } = fake();
    const table: Table = { id: null, ready: false };
    const held = keeper();
    held.write(table, note);
    expect(state.writes).toBe(0);
    expect(held.read(table)).toEqual(note);
    table.id = id;
    held.flush(table);
    expect(stored().builder).toEqual(note);
    held.flush(table);
    expect(state.writes).toBe(1);
  });

  it('never writes the ready-made railway', () => {
    const { state, keeper } = fake();
    const table: Table = { id: null, ready: true };
    const held = keeper();
    held.write(table, note);
    held.flush(table);
    expect(held.read(table)).toBeNull();
    expect(state.writes).toBe(0);
  });
});
