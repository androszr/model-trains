import { describe, expect, it } from 'vitest';
import { GOODS_KINDS } from '../track/goods';
import { createDelivery, type DeliveryState, type Stop } from './delivery';
import { MAX_WISH_WORDS, wishLine, type WishInput, type WishKind } from './wishCard';

const stop = (id: string, name: string, start: number): Stop => ({ id, name, start, end: start + 4, length: 4 });
const run = createDelivery([stop('station-1', 'Northfield', 0), stop('station-4', 'Goods Yard', 10), stop('station-2', 'Eastgate', 20)], 40) as DeliveryState;
const base: WishInput = { delivery: null, yardId: 'station-4', firstName: undefined, besideName: undefined };
const words = (text: string): number => text.split(/\s+/).length;

describe('wishLine', () => {
  it('follows the job through its four phases', () => {
    const at = (phase: DeliveryState['phase']) => wishLine({ ...base, delivery: { ...run, phase } });
    expect(at('awaiting-pickup')).toEqual({ kind: 'pick_up', text: 'Get 3 crates at Northfield!' });
    expect(at('loading')).toEqual({ kind: 'loading', text: 'Loading 3 crates…' });
    expect(at('carrying')).toEqual({ kind: 'take', text: 'Take 3 crates to the Goods Yard!' });
    expect(at('unloading')).toEqual({ kind: 'unloading', text: 'Unloading 3 crates…' });
  });

  it('says "the" for the yard only', () => {
    const job = { ...run.job, fromId: 'station-4' };
    expect(wishLine({ ...base, delivery: { ...run, job } }).text).toBe('Get 3 crates at the Goods Yard!');
  });

  it('without a job asks for a station, sends the train to one, and says when it has arrived', () => {
    expect(wishLine(base)).toEqual({ kind: 'build_station', text: 'Build a station!' });
    expect(wishLine({ ...base, firstName: 'Mill Street' })).toEqual({ kind: 'drive_to', text: 'Press GO and drive to Mill Street!' });
    expect(wishLine({ ...base, firstName: 'Mill Street', besideName: 'Mill Street' })).toEqual({ kind: 'arrived', text: 'You are at Mill Street!' });
  });

  it('is never empty, never names coins and never runs past twelve words', () => {
    const name = 'a b c d e f g hi';
    expect(name).toHaveLength(16);
    const long = createDelivery([stop('a', name, 0), stop('b', 'Longbridge North', 10)], 40) as DeliveryState;
    const inputs: WishInput[] = [base, { ...base, firstName: name }, { ...base, besideName: name }, { ...base, firstName: 'Longbridge North' }];
    for (const phase of ['awaiting-pickup', 'loading', 'carrying', 'unloading'] as const) {
      for (const kind of GOODS_KINDS) inputs.push({ ...base, delivery: { ...long, phase, job: { ...long.job, kind, units: 4 } } });
    }
    const kinds = new Set<WishKind>();
    for (const input of inputs) {
      const wish = wishLine(input);
      kinds.add(wish.kind);
      expect(wish.text).not.toBe('');
      expect(wish.text).not.toMatch(/coin|earned/i);
      expect(words(wish.text), wish.text).toBeLessThanOrEqual(MAX_WISH_WORDS);
    }
    expect(kinds.size).toBe(7);
  });
});
