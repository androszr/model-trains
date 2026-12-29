import { describe, expect, it } from 'vitest';
import { coverOf, LIMITS } from './ui-measure.mjs';

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

describe('the measure of what is covered', () => {
  it('counts overlapping boxes once', () => {
    expect(coverOf([box(0, 0, 40, 40)], 80, 80)).toBe(25);
    expect(coverOf([box(0, 0, 40, 40), box(0, 0, 40, 40), box(20, 20, 40, 40)], 80, 80)).toBe(25);
  });

  it('counts touching boxes as their sum', () => {
    expect(coverOf([box(0, 0, 40, 40), box(40, 0, 80, 40)], 80, 80)).toBe(50);
  });

  it('counts only what is on the screen', () => {
    expect(coverOf([box(-100, -100, 40, 40)], 80, 80)).toBe(25);
    expect(coverOf([box(100, 100, 200, 200)], 80, 80)).toBe(0);
  });
});

describe('the limits', () => {
  it('are the charter’s numbers', () => {
    expect(LIMITS).toEqual({
      cover: {
        driving: { '1280x720': 11, '1440x900': 8 },
        opened: { '1280x720': 13, '1440x900': 10 },
        building: { '1280x720': 12.5, '1440x900': 10 },
        question: { '1280x720': 10, '1440x900': 10 },
      },
      rowButtons: 12,
      words: 25,
      typeSizes: 5,
      typefaces: 2,
      targetLong: 56,
      targetShort: 40,
    });
  });
});
