import { describe, expect, it } from 'vitest';
import { rowMessage, shortMessage } from '../edit/buildRow';
import { newRailwayLayout } from '../edit/buildStation';
import { bridgeEight, makeLayout, oval, trackOverRoad } from '../track/testLayouts';
import type { Layout } from '../track/types';
import {
  ASK_LINES,
  asking,
  BUILD_THINGS,
  type Builder,
  builtThings,
  cardRequest,
  delivers,
  freshWish,
  HOW_LINES,
  lookAt,
  newestStation,
  readBuilder,
  treedStations,
  unlockedLoads,
  wasAsked,
} from './buildAsk';
import { keepWish, keptWish, MAX_WISH_WORDS, possibleWishes, SECOND_STATION_LINE, waitingText, type WishFacts, type WishStation } from './wishPlan';

const NEW: Builder = { seen: [], since: 0, fresh: null };
const now = (deliveries: number, mainStations = 2, cols = 24) => ({ deliveries, mainStations, cols });
const words = (line: string): number => line.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

const at = (id: string, start: number, name: string): WishStation => ({ id, name, along: { start, end: start + 3, length: 3 } });
const facts = (extra: Partial<WishFacts> = {}): WishFacts => ({
  ride: 'own',
  yardId: undefined,
  hasTrack: true,
  stations: [at('station-1', 2, 'Mill Street'), at('station-2', 20, 'Oak Hill')],
  drawnStations: 2,
  closed: true,
  routeStart: 0,
  length: 40,
  beside: 'station-1',
  arrivedId: undefined,
  count: 2,
  ...extra,
});

describe('asking', () => {
  it('is asked at two deliveries, not at one', () => {
    expect(asking(NEW, now(1, 1))).toBeNull();
    expect(asking(NEW, now(2, 1))).toBe('station2');
    expect(asking(null, now(9))).toBeNull();
  });

  it('asks in order, easiest first', () => {
    const order = [1, 2, 3, 4, 5].map((n) => asking({ seen: BUILD_THINGS.slice(0, n - 1), since: 0, fresh: null }, now(2, n === 1 ? 1 : 2)));
    expect(order).toEqual(['station2', 'station3', 'crossing', 'trees', 'bridge']);
  });

  it('rotation: a request left alone moves on after two more deliveries', () => {
    const builder: Builder = { seen: ['station2'], since: 3, fresh: null };
    expect([5, 6, 7, 9, 11, 13].map((d) => asking(builder, now(d)))).toEqual(['station3', 'station3', 'crossing', 'trees', 'bridge', 'station3']);
  });

  it('asks only for the second station while there is one', () => {
    expect([2, 4, 20].map((d) => asking(NEW, now(d, 1)))).toEqual(['station2', 'station2', 'station2']);
    expect(asking({ seen: ['station2'], since: 0, fresh: null }, now(8, 1))).toBeNull();
  });

  it('asks for no bridge under 20 columns', () => {
    const builder: Builder = { seen: ['station2', 'station3', 'crossing', 'trees'], since: 0, fresh: null };
    expect(asking(builder, now(2, 3, 16))).toBeNull();
    expect(asking(builder, now(2, 3, 20))).toBe('bridge');
  });
});

describe('lookAt', () => {
  it('counts what stands already as seen when nothing is stored', () => {
    expect(lookAt(null, ['station2', 'trees'], 7)).toEqual({ builder: { seen: ['station2', 'trees'], since: 0, fresh: null }, added: [], changed: true });
  });

  it('never twice: undoing and building again earns nothing', () => {
    const built = lookAt(NEW, ['station2'], 2);
    expect(built).toEqual({ builder: { seen: ['station2'], since: 2, fresh: 'station2' }, added: ['station2'], changed: true });
    const delivered = { ...built.builder, fresh: null };
    const undone = lookAt(delivered, [], 3);
    expect(undone.builder.seen).toEqual(['station2']);
    expect(lookAt(undone.builder, ['station2'], 5)).toEqual({ builder: delivered, added: [], changed: false });
  });

  it('drops the news of a thing removed before its first delivery, and keeps it seen', () => {
    const built: Builder = { seen: ['station2', 'crossing'], since: 4, fresh: 'crossing' };
    expect(lookAt(built, ['station2'], 5)).toEqual({ builder: { ...built, fresh: null }, added: [], changed: true });
    expect(lookAt(built, ['station2', 'crossing'], 5)).toEqual({ builder: built, added: [], changed: false });
  });

  it('knows whether what was built had been asked', () => {
    expect(wasAsked(NEW, 'station2', now(2, 2))).toBe(true);
    expect(wasAsked(NEW, 'station2', now(1, 2))).toBe(false);
    expect(wasAsked({ seen: ['station2'], since: 0, fresh: null }, 'station3', now(2, 3))).toBe(true);
    expect(wasAsked({ seen: ['station2'], since: 0, fresh: null }, 'trees', now(2, 2))).toBe(false);
  });
});

describe('cardRequest', () => {
  const card = { waiting: true, welcome: false, reason: false };

  it('is held back while the card says why the wish changed, or welcomes', () => {
    expect(cardRequest(NEW, now(2, 1), card)).toBe('station2');
    expect(cardRequest(NEW, now(2, 1), { ...card, reason: true })).toBeNull();
    expect(cardRequest(NEW, now(2, 1), { ...card, welcome: true })).toBeNull();
    expect(cardRequest(NEW, now(2, 1), { ...card, waiting: false })).toBeNull();
  });
});

describe('readBuilder', () => {
  it('reads a damaged or absent note as absent and drops unknown codes', () => {
    for (const bad of [undefined, null, 3, 'x', {}, { seen: 'trees', since: 0 }, { seen: [], since: -1 }, { seen: [], since: Number.NaN }]) {
      expect(readBuilder(bad)).toBeNull();
    }
    expect(readBuilder({ seen: ['trees', 'castle', 'trees'], since: 4.5, fresh: 'castle', more: 1 })).toEqual({ seen: ['trees'], since: 4, fresh: null });
  });
});

describe('builtThings', () => {
  const empty = (): Layout => newRailwayLayout();

  it('finds nothing on an empty table', () => {
    expect(builtThings(empty(), 0)).toEqual([]);
  });

  it('counts main-line stations', () => {
    expect(builtThings(empty(), 2)).toEqual(['station2']);
    expect(builtThings(empty(), 3)).toEqual(['station2', 'station3']);
  });

  it('sees a crossing and a bridge', () => {
    expect(builtThings(trackOverRoad(), 0)).toEqual(['crossing', 'bridge']);
    expect(builtThings(bridgeEight(), 0)).toEqual(['bridge']);
  });

  it('sees a tree near a station and not one far off', () => {
    const base = makeLayout(oval(0, 0, 3), 20, 14, [], [{ id: 'station-1', kind: 'station', name: 'Mill Street', side: 'S', pieceIds: ['o-bottom-1', 'o-bottom-2', 'o-bottom-3'] }]);
    const tree = (row: number): Layout => ({ ...base, scenery: [{ id: 'tree-1', kind: 'tree', col: 2, row }] });
    expect(treedStations(tree(4))).toEqual(['station-1']);
    expect(builtThings(tree(4), 1)).toEqual(['trees']);
    expect(builtThings(tree(13), 1)).toEqual([]);
  });
});

describe('the words', () => {
  it('are at most twelve words', () => {
    for (const thing of BUILD_THINGS) {
      expect(words(ASK_LINES[thing]), thing).toBeLessThanOrEqual(MAX_WISH_WORDS);
      expect(words(HOW_LINES[thing]), thing).toBeLessThanOrEqual(MAX_WISH_WORDS);
    }
    expect(ASK_LINES.station2).toBe(SECOND_STATION_LINE);
  });

  it('says which buttons under the table, after a note and the red squares', () => {
    const state = { note: null, tool: 'paint' as const, hasTrack: true, spots: 0, hasStation: true, hasIssues: false, ask: HOW_LINES.crossing };
    expect(rowMessage(state)).toBe(HOW_LINES.crossing);
    expect(rowMessage({ ...state, hasIssues: true })).not.toBe(HOW_LINES.crossing);
    expect(rowMessage({ ...state, note: 'Nothing new to lay here.' })).toBe(shortMessage('Nothing new to lay here.'));
    expect(rowMessage({ ...state, tool: 'station' })).not.toBe(HOW_LINES.crossing);
    expect(rowMessage({ ...state, hasTrack: false })).not.toBe(HOW_LINES.crossing);
  });
});

describe('freshWish', () => {
  const loads = unlockedLoads(['station2', 'crossing', 'trees', 'bridge']);
  const possible = possibleWishes(facts({ loads, stations: [...facts().stations, at('station-3', 30, 'Elm Park')] }));

  it('opens a load for a road, trees and a bridge', () => {
    expect(loads).toEqual(['milk', 'timber', 'sacks']);
    expect(freshWish(possible, 'crossing', 'station-3', undefined)).toMatchObject({ load: 'milk', fresh: 'crossing' });
    expect(freshWish(possible, 'bridge', 'station-3', undefined)).toMatchObject({ load: 'sacks', fresh: 'bridge' });
    expect(freshWish(possible, 'trees', 'station-3', 'station-3')).toMatchObject({ load: 'timber', toId: 'station-3' });
  });

  it('goes to the newest station', () => {
    expect(newestStation(['station-2', 'station-10', 'station-9'])).toBe('station-10');
    expect(freshWish(possible, 'station3', 'station-3', undefined)).toMatchObject({ toId: 'station-3', fresh: 'station3' });
  });

  it('says the news within twelve words, long names and all', () => {
    for (const thing of BUILD_THINGS) {
      const wish = freshWish(possible, thing, 'station-3', undefined);
      if (!wish) throw new Error(thing);
      const text = waitingText(wish);
      expect(text).toMatch(/^New (station|road|trees|bridge)! /);
      expect(words(text), text).toBeLessThanOrEqual(MAX_WISH_WORDS);
    }
    const people = freshWish(possible, 'station2', 'station-3', undefined);
    if (!people) throw new Error('no wish');
    expect(words(waitingText({ ...people, fromName: 'The Very Long Station', toName: 'Another Long Station Name' }))).toBeLessThanOrEqual(MAX_WISH_WORDS);
  });

  it('counts as delivered when the wish comes back after building without the news', () => {
    for (const thing of BUILD_THINGS) {
      const wish = freshWish(possible, thing, 'station-3', undefined);
      if (!wish) throw new Error(thing);
      const stations = [...facts().stations, at('station-3', 30, 'Elm Park')];
      const kept = keptWish(facts({ loads, stations }), { count: 2, wish: keepWish(wish) });
      if (!kept) throw new Error(thing);
      expect(kept.fresh).toBeUndefined();
      expect(delivers(kept, thing, 'station-3'), thing).toBe(true);
    }
    const people = possible.find((w) => w.load === 'people' && w.toId === 'station-2');
    if (!people) throw new Error('no wish');
    expect(delivers(people, 'crossing', 'station-3')).toBe(false);
    expect(delivers(people, 'station3', 'station-3')).toBe(false);
  });

  it('is none with one station, or when the train stands at the new one', () => {
    const one = possibleWishes(facts({ stations: [at('station-1', 2, 'Mill Street')], drawnStations: 1, loads }));
    expect(freshWish(one, 'crossing', 'station-1', undefined)).toBeNull();
    expect(freshWish(possible, 'station2', 'station-1', undefined)).toBeNull();
  });
});
