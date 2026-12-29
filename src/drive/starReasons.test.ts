import { describe, expect, it } from 'vitest';
import { MAX_ASK_WORDS } from './ask';
import { BY_FLAG, starReasons, stopDashes, stopVerdict, type StopVerdict } from './starReasons';
import { starsFor } from './stars';
import { nearestZone, zone } from './stopZone';

const AT = zone({ start: 10, end: 14 });
const VERDICTS: readonly StopVerdict[] = ['by_flag', 'near', 'short', 'past'];

describe('stopVerdict', () => {
  it('judges where the front came to rest, running forward', () => {
    expect(stopVerdict(AT.mark, AT, 'forward')).toBe('by_flag');
    expect(stopVerdict(12, AT, 'forward')).toBe('near');
    expect(stopVerdict(10, AT, 'forward')).toBe('near');
    expect(stopVerdict(9.9, AT, 'forward')).toBe('short');
    expect(stopVerdict(14.1, AT, 'forward')).toBe('past');
  });

  it('swaps past and short in reverse', () => {
    expect(stopVerdict(AT.mark, AT, 'reverse')).toBe('by_flag');
    expect(stopVerdict(12, AT, 'reverse')).toBe('near');
    expect(stopVerdict(9.9, AT, 'reverse')).toBe('past');
    expect(stopVerdict(14.1, AT, 'reverse')).toBe('short');
  });

  it('counts both edges of the flag', () => {
    expect(stopVerdict(AT.mark - BY_FLAG, AT, 'forward')).toBe('by_flag');
    expect(stopVerdict(AT.mark + BY_FLAG, AT, 'forward')).toBe('by_flag');
    expect(stopVerdict(AT.mark - BY_FLAG - 0.01, AT, 'forward')).toBe('near');
    expect(stopVerdict(AT.mark + BY_FLAG + 0.01, AT, 'forward')).toBe('past');
  });

  it('judges past on a small loop that shows the platform twice', () => {
    // A lap of 12: the same platform at 10 to 14 and again at 22 to 26.
    const spans = [{ start: 10, end: 14 }, { start: 22, end: 26 }];
    const ahead = nearestZone(spans, [], 17);
    expect(ahead?.start).toBe(22);
    expect(stopVerdict(17, ahead, 'forward', 12)).toBe('past');
    expect(stopVerdict(7, nearestZone(spans, [], 7), 'reverse', 12)).toBe('past');
    // Handed the other lap's zone, either way round.
    expect(stopVerdict(7, zone({ start: -2, end: 2 }), 'reverse', 12)).toBe('past');
    expect(stopVerdict(13.5, zone({ start: 22, end: 26 }), 'forward', 12)).toBe('by_flag');
    expect(stopVerdict(25.5, zone({ start: 10, end: 14 }), 'reverse', 12)).toBe('by_flag');
    // A line with ends has no way round.
    expect(stopVerdict(17, ahead, 'forward', 0)).toBe('short');
  });

  it('is near with no platform in view', () => {
    expect(stopVerdict(0, null, 'forward')).toBe('near');
    expect(stopVerdict(0, null, 'reverse')).toBe('near');
  });
});

describe('starReasons', () => {
  it('gives as many stars as the ride earns, in a fixed order', () => {
    for (const verdict of VERDICTS)
      for (const quick of [true, false]) {
        const reasons = starReasons({ verdict, quick });
        expect(reasons.map((r) => r.key)).toEqual(['there', 'flag', 'quick']);
        const earned = starsFor({ byFlag: verdict === 'by_flag', seconds: quick ? 1 : 100, par: 10 });
        expect(reasons.filter((r) => r.got)).toHaveLength(earned);
        for (const { words } of reasons) {
          expect(words.split(/\s+/).length).toBeLessThanOrEqual(MAX_ASK_WORDS);
          expect(words).not.toContain('Missed');
        }
      }
  });

  it('never gives the flag to a stop past the platform, and says which it was', () => {
    expect(starReasons({ verdict: 'past', quick: true })[1]).toEqual({ key: 'flag', got: false, words: 'Past the platform' });
    expect(starReasons({ verdict: 'short', quick: true })[1].words).toBe('Short of the platform');
    expect(starReasons({ verdict: 'near', quick: false }).map((r) => r.words)).toEqual(['Got there', 'Not by the flag', 'Not quick yet']);
    expect(starReasons({ verdict: 'by_flag', quick: true }).map((r) => r.words)).toEqual(['Got there', 'By the flag', 'Quick!']);
  });
});

describe('stopDashes', () => {
  it('runs along the stretch with gold only in the last square', () => {
    const dashes = stopDashes(AT);
    expect(dashes.length).toBeGreaterThan(10);
    for (const { distance, gold } of dashes) {
      expect(distance).toBeGreaterThanOrEqual(AT.from);
      expect(distance).toBeLessThanOrEqual(AT.to);
      expect(gold).toBe(distance >= AT.to - 1);
    }
    expect(dashes.some((d) => d.gold)).toBe(true);
    expect([...dashes].sort((a, b) => a.distance - b.distance)).toEqual(dashes);
  });

  it('has no gold before boarding', () => {
    expect(stopDashes({ from: AT.start, to: AT.to }, 0.4, 64, false).some((d) => d.gold)).toBe(false);
  });

  it('keeps the gold when the stretch is longer than the pool', () => {
    const long = stopDashes({ from: 0, to: 100 }, 0.4, 16);
    expect(long).toHaveLength(16);
    expect(long.filter((d) => d.gold)).toHaveLength(3);
    expect(long.at(-1)?.distance).toBeCloseTo(99.9);
  });
});
