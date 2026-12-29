import { describe, expect, it } from 'vitest';
import { isPhone, judge, judgeRoom, limitsFor, meet, onItsSide, PHONE_LIMITS, SMALL, whole } from './small-screens.mjs';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const screen = { width: 360, height: 640, touch: true };
const control = (name, at, more = {}) => ({ name, box: at, holds: [], reach: { width: 60, height: 60 }, ...more });
const read = (controls, words = []) => ({ width: 360, height: 640, controls, words });

describe('the judging of a small screen', () => {
  it('finds a box off each edge', () => {
    expect(whole(box(0, 0, 360, 640), 360, 640)).toBe(true);
    for (const off of [box(-1, 0, 50, 50), box(0, -1, 50, 50), box(320, 0, 361, 50), box(0, 600, 50, 641)]) expect(whole(off, 360, 640)).toBe(false);
    expect(whole(box(0, 600, 50, 700), 360, 640, true)).toBe(true);
    expect(judge(read([control('GO', box(-4, 0, 60, 60))]), screen)).toEqual(['GO is off the edge']);
  });

  it('tells two boxes that meet from two that touch, and lets one hold another', () => {
    expect(meet(box(0, 0, 50, 50), box(40, 40, 90, 90))).toBe(true);
    expect(meet(box(0, 0, 50, 50), box(50, 0, 100, 50))).toBe(false);
    expect(judge(read([control('a', box(0, 0, 50, 50)), control('b', box(40, 0, 90, 50))]), screen)).toEqual(['a lies over b']);
    expect(judge(read([control('a', box(0, 0, 50, 50)), control('b', box(50, 0, 100, 50))]), screen)).toEqual([]);
    expect(judge(read([control('card', box(0, 0, 200, 200), { holds: [1] }), control('b', box(10, 10, 60, 60))]), screen)).toEqual([]);
  });

  it('asks a finger for 44 pixels each way, and only of fingers', () => {
    const small = read([control('a', box(0, 0, 43, 44), { reach: { width: 43, height: 44 } })]);
    expect(judge(small, screen)).toEqual(['a takes a finger only 43x44']);
    expect(judge(read([control('a', box(0, 0, 44, 44), { reach: { width: 44, height: 44 } })]), screen)).toEqual([]);
    expect(judge(small, { ...screen, touch: false })).toEqual([]);
  });

  it('finds small letters, a word that spills and a button that does not answer', () => {
    const found = judge(read([control('a', box(0, 0, 50, 50), { answers: false })], [{ text: 'Go', size: 12.8, spills: true, piece: 'a' }]), screen);
    expect(found).toEqual(['a does not answer a press on it', '"Go" is 12.8px', '"Go" is wider than a']);
  });

  it('holds a phone to two thirds, and the lowest to a little less', () => {
    expect(judgeRoom({ kind: 'driving', free: 66.9 }, screen)).toHaveLength(1);
    expect(judgeRoom({ kind: 'driving', free: 67 }, screen)).toEqual([]);
    expect(judgeRoom({ kind: 'driving', free: 64 }, { width: 640, height: 280 })).toEqual([]);
    expect(judgeRoom({ kind: 'driving', free: 10 }, { width: 1024, height: 600 })).toEqual([]);
    expect(judgeRoom({ kind: 'building', picture: 54, square: 17 }, { width: 640, height: 360 })).toHaveLength(2);
  });
});

describe('the sizes and their limits', () => {
  it('are the plan’s', () => {
    expect(PHONE_LIMITS).toEqual({
      free: { driving: 67, opened: 58 },
      picture: { upright: 65, side: 55 },
      square: 18,
      lowest: { width: 640, height: 280, free: { driving: 64, opened: 46 }, picture: { side: 55 } },
      finger: 44,
      type: 14,
    });
    expect(limitsFor({ width: 360, height: 640 }).picture).toBe(65);
    expect(limitsFor({ width: 844, height: 390 }).picture).toBe(55);
    expect(Object.fromEntries(Object.entries(SMALL).map(([own, list]) => [own, list.map((s) => `${s.width}x${s.height}${s.touch ? ' touch' : ''}`)]))).toEqual({
      '1280x720': ['360x640 touch', '640x360 touch', '640x280 touch', '820x1180 touch', '1024x600'],
      '1440x900': ['390x844 touch', '390x664 touch', '667x375 touch', '844x390 touch', '844x340 touch', '1180x820 touch'],
    });
  });

  it('hold every form in each play, so both together do too', () => {
    const form = (s) => (onItsSide(s) ? 'side' : isPhone(s) ? 'upright' : s.width < 1180 ? 'two_rows' : 'wide');
    expect(new Set(Object.values(SMALL).flat().map(form))).toEqual(new Set(['upright', 'side', 'two_rows', 'wide']));
    for (const list of Object.values(SMALL)) expect(new Set(list.map(form)).size).toBeGreaterThanOrEqual(3);
  });
});
