import { describe, expect, it } from 'vitest';
import { isKnown, KNOWN } from './known.mjs';

const car = [
  [559, 586],
  [794, 600],
];

describe('the one known difference of the picture check', () => {
  it('is at most 2 dots by the moving car, at one and two dots a point', () => {
    expect(isKnown('ready', 'whole table', 1, car)).toBe(true);
    expect(isKnown('ready', 'whole table', 2, car.map(([x, y]) => [x * 2, y * 2]))).toBe(true);
    expect(KNOWN.dots).toBe(2);
  });

  it('covers no third dot, no other place and no other picture', () => {
    expect(isKnown('ready', 'whole table', 1, [...car, [600, 590]])).toBe(false);
    expect(isKnown('ready', 'whole table', 1, [car[0], [100, 400]])).toBe(false);
    expect(isKnown('ready', 'whole table', 2, car)).toBe(false);
    expect(isKnown('filled', 'whole table', 1, car)).toBe(false);
    expect(isKnown('ready', 'whole table at night', 1, car)).toBe(false);
    expect(isKnown('ready', 'building', 1, car)).toBe(false);
  });
});
