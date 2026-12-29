import { describe, expect, it } from 'vitest';
import { GOODS_KINDS } from '../track/goods';
import { WAGON_COUNT } from '../track/wagons';
import { COACH_COUNT, dressFor, keptOffer, loadName, newOffer, type Offerable, offerWishes, pickWish, wishKey } from './wishOffer';
import { possibleWishes, type WishFacts, type WishStation } from './wishPlan';

const journey = (toId: string, load: 'people' | 'crates'): Offerable => ({ kind: 'journey', fromId: 'a', toId, load });
const many = [journey('b', 'people'), journey('b', 'crates'), journey('c', 'people'), journey('c', 'crates')];

const at = (id: string, start: number): WishStation => ({ id, name: id.toUpperCase(), along: { start, end: start + 3, length: 3 } });
const facts = (stations: WishStation[], extra: Partial<WishFacts> = {}): WishFacts => ({
  ride: 'own',
  yardId: 'yard',
  hasTrack: true,
  stations,
  drawnStations: stations.length,
  closed: true,
  routeStart: 0,
  length: 60,
  beside: 'a',
  arrivedId: undefined,
  count: 0,
  ...extra,
});

describe('offerWishes', () => {
  it('offers nothing from an empty list', () => {
    expect(offerWishes([], 3, undefined, true)).toEqual([]);
  });

  it('offers the one possible wish alone', () => {
    expect(offerWishes([journey('b', 'people')], 5, undefined, true)).toEqual([journey('b', 'people')]);
  });

  it('offers one before the first finished wish, the first of the list', () => {
    expect(offerWishes(many, 7, undefined, false)).toEqual([many[0]]);
  });

  it('offers two that differ in load and destination', () => {
    for (let turn = 0; turn < 12; turn += 1) {
      const [first, second] = offerWishes(many, turn, undefined, true);
      expect(second?.load).not.toBe(first?.load);
      expect(second?.toId).not.toBe(first?.toId);
    }
  });

  it('settles for one difference where that is all there is', () => {
    const loads = offerWishes([journey('b', 'people'), journey('b', 'crates')], 1, undefined, true);
    expect(loads.map((w) => w.load).sort()).toEqual(['crates', 'people']);
    const places = offerWishes([journey('b', 'crates'), journey('c', 'crates')], 0, undefined, true);
    expect(places.map((w) => w.toId)).toEqual(['b', 'c']);
  });

  it('never offers two alike', () => {
    expect(offerWishes([journey('b', 'people'), journey('b', 'people')], 2, undefined, true)).toHaveLength(1);
    for (let turn = 0; turn < 12; turn += 1) {
      expect(new Set(offerWishes(many, turn, undefined, true).map(wishKey)).size).toBe(2);
    }
  });

  it('passes over the wish just finished while two others remain', () => {
    const done = many[2] as Offerable;
    for (let turn = 0; turn < 12; turn += 1) {
      expect(offerWishes(many, turn, wishKey(done), true)).not.toContain(done);
    }
    const two = many.slice(0, 2);
    expect(offerWishes(two, 0, wishKey(two[0] as Offerable), true)).toHaveLength(2);
  });

  it('gives the same offer for the same inputs', () => {
    expect(offerWishes(many, 5, undefined, true)).toEqual(offerWishes(many, 5, undefined, true));
  });

  it('gets round to every possible wish', () => {
    const seen = new Set<string>();
    for (let turn = 0; turn < 12; turn += 1) for (const w of offerWishes(many, turn, undefined, true)) seen.add(wishKey(w));
    expect(seen.size).toBe(many.length);
  });
});

describe('possibleWishes', () => {
  it('lists people and goods to every other station, the next one first', () => {
    const list = possibleWishes(facts([at('a', 0), at('b', 20), at('c', 40)]));
    expect(list.map((w) => `${w.toId}:${w.load}`)).toEqual(['b:people', 'b:crates', 'c:people', 'c:crates']);
    expect(list.every((w) => w.fromId === 'a')).toBe(true);
  });

  it('carries only crates to or from the yard', () => {
    const list = possibleWishes(facts([at('a', 0), at('b', 20), at('yard', 40)]));
    expect(list.filter((w) => w.toId === 'yard').map((w) => w.load)).toEqual(['crates']);
  });

  it('is one ride with one station, and nothing with none', () => {
    expect(possibleWishes(facts([at('a', 0)]))).toMatchObject([{ kind: 'ride' }]);
    expect(possibleWishes(facts([]))).toEqual([]);
  });
});

describe('the choice', () => {
  const offer = newOffer(many.slice(0, 2));

  it('starts on the first and takes the other while the train waits', () => {
    expect(offer.chosen).toBe(0);
    expect(pickWish(offer, 1, false)).toMatchObject({ chosen: 1, switched: true });
    expect(pickWish(pickWish(offer, 1, false), 0, false)).toMatchObject({ chosen: 0, switched: true });
  });

  it('is fixed once the train has set off, and ignores a card that is not there', () => {
    expect(pickWish(offer, 1, true)).toBe(offer);
    expect(pickWish(offer, 2, false)).toBe(offer);
    expect(pickWish(offer, -1, false)).toBe(offer);
    expect(pickWish(offer, 0, false)).toBe(offer);
  });

  it('keeps a wish over building: alone once set off for, else still chosen in its place', () => {
    const [b, crates, c] = many as [Offerable, Offerable, Offerable];
    expect(keptOffer([b, crates], crates, true, true)).toMatchObject({ wishes: [crates], chosen: 0 });
    expect(keptOffer([b, crates], crates, false, true)).toMatchObject({ wishes: [b, crates], chosen: 1, switched: true });
    expect(keptOffer([b, crates], c, false, false)).toMatchObject({ wishes: [c, b], chosen: 0 });
    expect(keptOffer([b], c, false, false)).toMatchObject({ wishes: [c] });
  });
});

describe('dressFor', () => {
  it('gives rides and people coaches, with no load on show', () => {
    const coaches = { train: 'passenger', vehicles: COACH_COUNT, load: null };
    expect(dressFor({ kind: 'ride', load: 'people', units: 4 })).toEqual(coaches);
    expect(dressFor({ kind: 'journey', load: 'people', units: 4 })).toEqual(coaches);
  });

  it('gives each kind of goods the wagons, loaded with it', () => {
    for (const goods of GOODS_KINDS) {
      expect(dressFor({ kind: 'journey', load: goods, units: 3 })).toEqual({ train: 'freight', vehicles: WAGON_COUNT, load: { kind: goods, units: 3 } });
    }
  });

  it('names the load in one plain word', () => {
    expect([loadName(journey('b', 'people')), loadName(journey('b', 'crates')), loadName({ kind: 'ride', fromId: 'a', toId: 'a', load: 'people' })]).toEqual(['people', 'goods', 'ride']);
  });
});
