import { describe, expect, it } from 'vitest';
import { CAR_COUNT } from '../track/cars';
import {
  CHUFF_PEAK,
  chuffRecipe,
  clankRecipe,
  echoRecipe,
  HORN_PARTIALS,
  HORN_PEAK,
  hornRecipe,
  HUM_PEAK,
  humRecipe,
  noiseSamples,
  SOFT_CLANK_PEAK,
  squealRecipe,
  WHISTLE_PARTIALS,
  WHISTLE_PEAK,
  WHISTLE_RELEASE_SECONDS,
  whistleRecipe,
  chimeRecipe,
} from './synth';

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

  it('gives the whistle a fade on let-go and no length of its own', () => {
    expect(whistleRecipe().release).toBe(WHISTLE_RELEASE_SECONDS);
    expect('seconds' in whistleRecipe()).toBe(false);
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

  it('hums silently at level 0 and at HUM_PEAK at level 1', () => {
    expect(humRecipe(0, 0.5).gain).toBe(0);
    expect(humRecipe(1, 0.5).gain).toBe(HUM_PEAK);
  });

  it('raises the hum pitch and filter with level', () => {
    expect(humRecipe(1, 0.3).hz).toBeGreaterThan(humRecipe(0, 0.3).hz);
    expect(humRecipe(1, 0.3).filterHz).toBeGreaterThan(humRecipe(0, 0.3).filterHz);
  });

  it('gives two cars two different notes', () => {
    expect(humRecipe(0.5, 0).hz).toBeLessThan(humRecipe(0.5, 1).hz);
  });

  it('reads a NaN hum level and pitch as 0', () => {
    expect(humRecipe(Number.NaN, Number.NaN)).toEqual(humRecipe(0, 0));
  });

  it('keeps the hum and the horn under the chuff and the whistle', () => {
    expect(HUM_PEAK).toBeLessThan(CHUFF_PEAK);
    expect(2 * CAR_COUNT * HUM_PEAK).toBeLessThan(CHUFF_PEAK);
    expect(HORN_PEAK).toBeLessThan(WHISTLE_PEAK);
    expect(hornRecipe().partials).toBe(HORN_PARTIALS);
  });

  it('keeps the echo loop decaying', () => {
    expect(echoRecipe().feedback).toBeGreaterThan(0);
    expect(echoRecipe().feedback).toBeLessThan(1);
  });

  it('keeps the echo level and delay in range', () => {
    expect(echoRecipe().wet).toBeGreaterThan(0);
    expect(echoRecipe().wet).toBeLessThanOrEqual(1);
    expect(echoRecipe().delaySeconds).toBeGreaterThan(0);
    expect(echoRecipe().delaySeconds).toBeLessThanOrEqual(1);
  });
});

describe('the loop chime recipe', () => {
  it('is two short rising notes, quieter than the whistle', () => {
    const { notes, peak } = chimeRecipe();
    expect(notes).toHaveLength(2);
    const [first, second] = notes;
    expect(second?.hz).toBeGreaterThan(first?.hz ?? Infinity);
    expect(second?.at).toBeGreaterThan(first?.at ?? Infinity);
    expect(Math.max(...notes.map((n) => n.at + n.seconds))).toBeLessThan(1);
    expect(peak).toBeLessThan(WHISTLE_PEAK);
  });
});
