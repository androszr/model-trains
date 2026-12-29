import { describe, expect, it } from 'vitest';
import { at, isBusy, judge, MARKS } from './marks.mjs';

const view = (laptop, plain, slowest = laptop) => ({ laptop: { median: laptop, slowest }, plain: { median: plain, slowest: plain } });
const good = () => ({
  frames: { '28x16': { ride: view(12, 11) }, '40x24': { ride: view(20, 18, 28), whole: view(18, 16) } },
  full: { ride: { median: 8 } },
  chip: { laptop: { ride: 2, build: 1.9 }, full: { ride: 5, build: 2 } },
  step: { seconds: 3, usable: true },
  files: { total: 800_000, largest: 180_000 },
});
const verdicts = (results) => judge(results).map((row) => row.verdict);

describe('the speed marks', () => {
  it('passes a run inside every mark', () => {
    expect(isBusy(good())).toBe(false);
    expect(new Set(verdicts(good()))).toEqual(new Set(['pass']));
  });

  it('fails the mark that is missed, by the worst view', () => {
    const results = good();
    results.frames['40x24'].whole = view(26, 21);
    results.step = { seconds: 3, usable: false };
    const failed = judge(results).filter((row) => row.verdict === 'fail').map((row) => row.mark);
    expect(failed).toEqual(['laptop 40x24 slowed 4x, middle (ms)', 'slowed 20x, seconds to leave full']);
  });

  it('fails a number that could not be taken, except the chip with no timer', () => {
    const results = good();
    results.step = { seconds: null, usable: true };
    results.chip = { laptop: { ride: null }, full: {} };
    expect(judge(results).filter((row) => row.verdict === 'fail')).toHaveLength(1);
    expect(judge(results).filter((row) => row.verdict === 'not judged')).toHaveLength(2);
  });

  it('judges the graphics chip by its worst view, not by all of them together', () => {
    const results = good();
    results.chip.full = { ride: MARKS.chipFull + 3.5, whole: MARKS.chipFull - 4, build: 3 };
    expect(judge(results).filter((row) => row.verdict === 'fail').map((row) => [row.mark, row.value])).toEqual([['graphics chip, full, worst view (ms)', MARKS.chipFull + 3.5]]);
  });

  it('does not pass the chip when one view gave no number, and still fails it on the views that did', () => {
    const results = good();
    results.chip = { laptop: { ride: 2, build: null }, full: { ride: MARKS.chipFull + 1, build: null } };
    const rows = judge(results).filter((row) => row.mark.startsWith('graphics chip'));
    expect(rows.map((row) => row.verdict)).toEqual(['not judged', 'fail']);
  });

  it('judges a busy Mac by the ratio alone', () => {
    const results = good();
    results.frames['40x24'] = { ride: view(33, MARKS.busy + 8, 60) };
    expect(isBusy(results)).toBe(true);
    const rows = judge(results);
    expect(rows[0].verdict).toBe('pass');
    expect(rows.slice(1, 5).map((row) => row.verdict)).toEqual(['not judged', 'not judged', 'not judged', 'not judged']);
    results.frames['40x24'] = { ride: view(50, 30) };
    expect(judge(results)[0].verdict).toBe('fail');
  });

  it('takes the middle and the slowest twentieth', () => {
    const values = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect([at(values, 0.5), at(values, 0.95), at([], 0.5)]).toEqual([51, 96, null]);
  });
});
