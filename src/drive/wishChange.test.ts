import { describe, expect, it } from 'vitest';
import { changeLine, changeReason } from './wishChange';
import { BUILD_LINES, type KeptWish, MAX_WISH_WORDS, type Plan, type Wish } from './wishPlan';

const wish = (over: Partial<Wish> = {}): Wish => ({
  type: 'wish',
  kind: 'journey',
  fromId: 'a',
  toId: 'b',
  fromName: 'Mill Street',
  toName: 'Oak Hill',
  load: 'people',
  units: 4,
  who: 'Mia',
  open: false,
  preloaded: false,
  count: 0,
  ...over,
});
const RIDE: KeptWish = { fromId: 'a', toId: 'a', kind: 'ride', load: 'people' };
const JOURNEY: KeptWish = { fromId: 'a', toId: 'b', kind: 'journey', load: 'people' };
// Station b has been rubbed out.
const DRAWN = ['a', 'c'];
const round = wish({ kind: 'ride', toId: 'a', toName: 'Mill Street' });

describe('changeReason and changeLine', () => {
  it('says a new station turned a ride into a journey, aboard or waiting', () => {
    expect(changeReason(RIDE, wish(), DRAWN)).toBe('new_station');
    expect(changeLine(RIDE, wish(), true, DRAWN)).toBe('New station! So Mia goes to Oak Hill now.');
    expect(changeLine(RIDE, wish(), false, DRAWN)).toBe('New station! Mia waits at Mill Street now.');
    expect(changeLine(RIDE, wish({ load: 'crates' }), false, DRAWN)).toBe('New station! The crates wait at Mill Street now.');
    expect(changeLine(RIDE, wish({ load: 'crates' }), true, DRAWN)).toBe('New station! So the crates go to Oak Hill now.');
  });

  it('says a station is gone, on a loop and on a line', () => {
    expect(changeReason(JOURNEY, round, DRAWN)).toBe('station_gone');
    expect(changeLine(JOURNEY, round, true, DRAWN)).toBe('A station is gone. Mia rides all round now.');
    expect(changeLine(JOURNEY, { ...round, open: true }, false, DRAWN)).toBe('A station is gone. Mia rides to the end now.');
  });

  it('never says a station is gone while it still stands, cut off from the train', () => {
    expect(changeReason(JOURNEY, round, ['a', 'b'])).toBe('moved');
    expect(changeLine(JOURNEY, round, true, ['a', 'b'])).toBe('Your railway changed. Mia rides all round now.');
    expect(changeLine(JOURNEY, round, false, ['a', 'b'])).toBe('Your railway changed. Mia waits at Mill Street now.');
  });

  it('says the railway changed when the stations asked for did', () => {
    expect(changeReason(JOURNEY, wish({ toId: 'c', toName: 'Elm Park' }), DRAWN)).toBe('moved');
    expect(changeLine(JOURNEY, wish({ toId: 'c', toName: 'Elm Park' }), false, DRAWN)).toBe('Your railway changed. So Mia goes to Elm Park.');
  });

  it('keeps ride words for a ride moved to another station', () => {
    const moved = wish({ kind: 'ride', fromId: 'c', toId: 'c', fromName: 'Elm Park', toName: 'Elm Park' });
    expect(changeReason(RIDE, moved, DRAWN)).toBe('moved');
    expect(changeLine(RIDE, moved, false, DRAWN)).toBe('Your railway changed. Mia waits at Elm Park now.');
    expect(changeLine(RIDE, { ...moved, load: 'crates' }, false, DRAWN)).toBe('Your railway changed. The crates wait at Elm Park now.');
    expect(changeLine(RIDE, moved, true, DRAWN)).toBe('Your railway changed. Mia rides all round now.');
    expect(changeLine(RIDE, { ...moved, open: true }, true, DRAWN)).toBe('Your railway changed. Mia rides to the end now.');
    const long = 'The Very Long Old Goods Yard Sidings';
    expect(changeLine(RIDE, { ...moved, fromName: long }, false, DRAWN)).toBe('Your railway changed. Mia waits at the flag now.');
  });

  it('says nothing with no wish before, the same wish, a visitor or a build line', () => {
    const build: Plan = { type: 'build', reason: 'no_station', line: BUILD_LINES.noStation };
    for (const [before, plan] of [[undefined, wish()], [JOURNEY, wish()], [RIDE, wish({ visitor: 'rocket' })], [RIDE, build]] as const) {
      expect(changeReason(before, plan, DRAWN)).toBe('none');
      expect(changeLine(before, plan, false, DRAWN)).toBeNull();
    }
  });

  it('keeps to twelve words, "the flag" standing for a long name', () => {
    const long = 'The Very Long Old Goods Yard Sidings';
    for (const before of [RIDE, { ...JOURNEY, toId: 'c' }]) {
      for (const aboard of [true, false]) {
        for (const load of ['people', 'crates'] as const) {
          const said = changeLine(before, wish({ load, fromName: long, toName: long }), aboard, DRAWN) ?? '';
          expect(said).toContain('the flag');
          expect(said.split(/\s+/).length).toBeLessThanOrEqual(MAX_WISH_WORDS);
        }
      }
    }
  });
});
