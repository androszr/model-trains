import { describe, expect, it } from 'vitest';
import { chuffRecipe, clankRecipe, noiseSamples, SOFT_CLANK_PEAK, squealRecipe, WHISTLE_PARTIALS, whistleRecipe } from './synth';

describe('synth recipes', () => {
  it('shortens and strengthens the chuff with speed', () => {
    const slow = chuffRecipe(0);
    const fast = chuffRecipe(1);
    expect(fast.seconds).toBeLessThan(slow.seconds);
    expect(fast.peak).toBeGreaterThan(slow.peak);
    expect(fast.filterHz).toBeGreaterThan(slow.filterHz);
  });

  it('reads a NaN strength as 0', () => {
    expect(chuffRecipe(Number.NaN)).toEqual(chuffRecipe(0));
  });

  it('has a silent squeal at level 0 and a louder one at 1', () => {
    expect(squealRecipe(0).gain).toBe(0);
    expect(squealRecipe(1).gain).toBeGreaterThan(0);
  });

  it('gives a soft clank a lower peak', () => {
    expect(clankRecipe(true).peak).toBe(SOFT_CLANK_PEAK);
    expect(clankRecipe(true).peak).toBeLessThan(clankRecipe(false).peak);
  });

  it('whistles with its fixed partials', () => {
    expect(whistleRecipe().partials).toBe(WHISTLE_PARTIALS);
  });

  it('makes the same noise for the same seed and different noise for another', () => {
    expect(noiseSamples(8, 1)).toEqual(noiseSamples(8, 1));
    expect(noiseSamples(8, 1)).not.toEqual(noiseSamples(8, 2));
  });

  it('keeps every sample in [-1, 1)', () => {
    for (const sample of noiseSamples(2000, 7)) {
      expect(sample).toBeGreaterThanOrEqual(-1);
      expect(sample).toBeLessThan(1);
    }
  });
});
