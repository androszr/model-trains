import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { grownLayout } from '../edit/growTable';
import { encodeSavedLayout } from '../track/savedLayout';
import { makeLayout, must, oval } from '../track/testLayouts';
import type { Layout } from '../track/types';
import { canPick, newTile, railwayCards, SCREEN_STRINGS } from './railwayList';
import { addRailway, decodeRecord, emptyRecord, isRailway, markRide, MAX_OWN_RAILWAYS, type Railway, type RailwayRecord, saveDrawing, setOpen } from './railwayRecord';

const loop = (): Layout => makeLayout(oval(2, 2, 8), 16, 10);
const bare = (): Layout => ({ ...loop(), pieces: [] });

function many(count: number): RailwayRecord {
  let record = emptyRecord();
  for (let n = 0; n < count; n += 1) record = must(addRailway(record, loop())).record;
  return record;
}

const change = (record: RailwayRecord, id: string, patch: Partial<Railway>): RailwayRecord => ({
  ...record,
  railways: record.railways.map((entry) => (isRailway(entry) && entry.id === id ? { ...entry, ...patch } : entry)),
});

const cards = (record: RailwayRecord) => railwayCards(record, sampleLayout);

describe('the cards on My railways', () => {
  it('shows the ready-made railway alone, marked, when there are none of the player\'s own', () => {
    const [ready, ...rest] = cards(emptyRecord());
    expect(rest).toEqual([]);
    expect(ready).toMatchObject({ id: null, label: 'Ready-made', open: true, state: 'ok', drawing: null, canGoBack: false });
    expect(ready?.map?.lines.length).toBeGreaterThan(100);
  });

  it('lists six in saved order and marks the open one only', () => {
    const list = cards(setOpen(many(6), 'railway-3'));
    expect(list.map((card) => card.label)).toEqual(['Ready-made', 'Railway 1', 'Railway 2', 'Railway 3', 'Railway 4', 'Railway 5', 'Railway 6']);
    expect(list.filter((card) => card.open).map((card) => card.id)).toEqual(['railway-3']);
  });

  it('keeps one it cannot read listed, with no picture, no pick and no go-back', () => {
    const record = change(many(2), 'railway-2', { drawing: '{junk', lastRide: encodeSavedLayout(loop()) });
    const damaged: RailwayRecord = { ...record, railways: [...record.railways, { kept: { id: 'x' } }] };
    const [, , second, third] = cards(setOpen(damaged, 'railway-2'));
    expect(second).toMatchObject({ label: 'Railway 2', state: 'unreadable', map: null, open: false, canGoBack: false });
    expect(third).toMatchObject({ label: 'Railway 3', state: 'unreadable', id: '' });
    expect(canPick(must(second), 'browse')).toBe(false);
    expect(canPick(must(second), 'replace')).toBe(false);
  });

  it('never offers the ready-made one to be replaced', () => {
    const [ready, own] = cards(many(1));
    expect(canPick(must(ready), 'browse')).toBe(true);
    expect(canPick(must(ready), 'replace')).toBe(false);
    expect(canPick(must(own), 'replace')).toBe(true);
  });

  it('offers the last ride only when it is readable and differs from the drawing', () => {
    const driven = markRide(many(1), 'railway-1');
    expect(cards(driven)[1]?.canGoBack).toBe(false);
    const changed = saveDrawing(driven, 'railway-1', bare());
    expect(cards(changed)[1]?.canGoBack).toBe(true);
    expect(cards(change(changed, 'railway-1', { lastRide: '{junk' }))[1]?.canGoBack).toBe(false);
  });

  it('offers no way back when only a prize has made the table bigger since the ride', () => {
    const driven = markRide(many(1), 'railway-1');
    const grown = grownLayout(loop(), 1);
    expect(grown.board).toEqual({ cols: 20, rows: 12 });
    expect(cards(saveDrawing(driven, 'railway-1', grown))[1]?.canGoBack).toBe(false);
    const changed = { ...grown, pieces: grown.pieces.slice(1) };
    expect(cards(saveDrawing(driven, 'railway-1', changed))[1]?.canGoBack).toBe(true);
  });

  it('shows no railway of a record from a newer game', () => {
    const decoded = decodeRecord(JSON.stringify({ version: 2, railways: [] }));
    expect(decoded.kind).toBe('newer');
    expect(cards(emptyRecord())).toHaveLength(1);
  });

  it('adds or reuses with room, and asks which one at six', () => {
    expect(newTile(emptyRecord())).toBe('new');
    expect(newTile(many(MAX_OWN_RAILWAYS - 1))).toBe('new');
    expect(newTile(many(MAX_OWN_RAILWAYS))).toBe('choose');
    expect(newTile(saveDrawing(many(MAX_OWN_RAILWAYS), 'railway-4', bare()))).toBe('new');
  });

  it('says nothing in more than twelve words', () => {
    for (const line of SCREEN_STRINGS) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(12);
  });
});
