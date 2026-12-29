import { describe, expect, it } from 'vitest';
import { forMerge, nightNames, nightOf, passedLastNight } from './long-plays.mjs';

const SIZES = ['1280x720', '1440x900'];
/** The record with `name` passed on `night` at both sizes. */
const passed = (name, night, more = {}) => Object.fromEntries(SIZES.map((size) => [`${name} at ${size}`, { passed: night, code: 'abc', ...more }]));
const now = new Date(2027, 0, 5, 14);

describe('the night order', () => {
  const scripts = ['cheer', 'fumble', 'fumble-long', 'rides', 'towns', 'ideas'];

  it('plays the long one first, leaves the short one out, and takes the never passed by name', () => {
    expect(nightNames(scripts, undefined)).toEqual(['fumble-long', 'cheer', 'ideas', 'rides', 'towns']);
  });

  it('takes what has waited longest at either size, never passed first, ties by name', () => {
    const plays = {
      ...passed('fumble-long', '2027-01-04'),
      ...passed('cheer', '2027-01-04'),
      ...passed('rides', '2027-01-02'),
      ...passed('towns', '2027-01-04'),
      'towns at 1440x900': { passed: '2027-01-01' },
      'ideas at 1280x720': { passed: '2027-01-04' },
    };
    expect(nightNames(scripts, plays)).toEqual(['fumble-long', 'ideas', 'towns', 'rides', 'cheer']);
  });

  it('keeps the short one when its long form is not there', () => {
    expect(nightNames(['fumble', 'cheer'], {})).toEqual(['cheer', 'fumble']);
  });
});

describe('whether last night passed it', () => {
  const ask = (plays, code = 'abc', at = now) => passedLastNight({ plays, name: 'fumble-long', code, now: at });
  const good = passed('fumble-long', '2027-01-05');

  it('is true for both sizes from this night on this code', () => {
    expect(nightOf(now)).toBe('2027-01-05');
    expect(ask(good)).toBe(true);
  });

  it.each([
    ['no record', undefined],
    ['one size only', { 'fumble-long at 1280x720': good['fumble-long at 1280x720'] }],
    ['an older night', passed('fumble-long', '2027-01-04')],
    ['a failure since', passed('fumble-long', '2027-01-05', { broken: '2027-01-05' })],
  ])('is false with %s', (_, plays) => {
    expect(ask(plays)).toBe(false);
  });

  it('is false on other code, on code that cannot be read, and once the next night has begun', () => {
    expect(ask(good, 'def')).toBe(false);
    expect(ask(good, null)).toBe(false);
    expect(ask(good, 'abc', new Date(2027, 0, 6, 4))).toBe(false);
  });
});

describe('the long one at a Review & merge', () => {
  const ask = (names, stamp, plays) => forMerge(names, { env: stamp ? { BOB_COMPANION_ORIGIN: stamp } : {}, plays, code: () => 'abc', now });

  it.each(['card-review-merge|943b|', 'card-merge-fix|943b|'])('takes the place of the short one for %s', (stamp) => {
    expect(ask(['towns', 'fumble'], stamp)).toEqual(['towns', 'fumble-long']);
    expect(ask(['fumble', 'towns', 'fumble-long'], stamp)).toEqual(['fumble-long', 'towns']);
  });

  it('leaves the short one when last night passed the long one', () => {
    expect(ask(['fumble'], 'card-review-merge|943b|', passed('fumble-long', '2027-01-05'))).toEqual(['fumble']);
  });

  it.each(['card-start|943b|', ''])('changes nothing for "%s"', (stamp) => {
    expect(ask(['towns', 'fumble'], stamp)).toEqual(['towns', 'fumble']);
  });
});
