import { describe, expect, it } from 'vitest';
import { at, exitCode, isBusy, judge, judgeScreen, MARKS } from './marks.mjs';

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

const screen = () => ({
  steady: { ready: { driving: { middle: 4, slowest: 8.3, rare: 16.7 } }, large: { whole: { middle: 8.3, slowest: 12, rare: 16 } } },
  moments: [
    { table: 'new', name: 'station', mark: 'moment', longest: 33.3, waited: 0 },
    { table: 'new', name: 'DRIVE', mark: 'small drive', longest: 100, waited: 0 },
    { table: 'large', name: 'DRIVE', mark: 'printed', longest: 900, waited: 0 },
  ],
  chip: { driving: 8.3, whole: 5 },
  rungs: ['full', 'full'],
  quiet: true,
});

describe('the marks at the person’s screen', () => {
  it('passes each mark at its limit, and leaves the large DRIVE printed only', () => {
    expect(judgeScreen(screen()).map((row) => row.verdict)).toEqual(Array(8).fill('pass'));
    expect(exitCode(judgeScreen(screen()))).toBe(0);
  });

  it('fails each mark just over its limit', () => {
    const over = [
      (r) => (r.steady.ready.driving.slowest = 8.4),
      (r) => (r.steady.large.whole.middle = 8.4),
      (r) => (r.steady.large.whole.rare = 16.8),
      (r) => (r.moments[0].longest = 33.4),
      (r) => (r.moments[1].longest = 101),
      (r) => (r.moments[2].waited = 1),
      (r) => (r.chip.whole = 8.4),
      (r) => r.rungs.push('laptop'),
    ];
    over.forEach((spoil, index) => {
      const results = screen();
      spoil(results);
      const failed = judgeScreen(results).flatMap((row, i) => (row.verdict === 'fail' ? [i] : []));
      expect(failed).toEqual([index]);
    });
  });

  it('never passes a missing number', () => {
    const results = { steady: { ready: {}, large: {} }, moments: [], chip: {}, rungs: [], quiet: true };
    expect(judgeScreen(results).filter((row) => row.verdict === 'pass')).toEqual([]);
    const gap = screen();
    gap.moments[0].longest = null;
    expect(judgeScreen(gap)[3].verdict).toBe('fail');
  });

  it('judges no wait in ms on a loud Mac, but still shaders, rung and chip', () => {
    const results = { ...screen(), quiet: false };
    expect(judgeScreen(results).map((row) => row.verdict)).toEqual([...Array(5).fill('not judged'), 'pass', 'pass', 'pass']);
    expect(exitCode(judgeScreen(results))).toBe(75);
    results.moments[0].waited = 2;
    results.chip.whole = 9;
    results.rungs = ['plain'];
    expect(judgeScreen(results).slice(5).map((row) => row.verdict)).toEqual(['fail', 'fail', 'fail']);
    expect(exitCode(judgeScreen(results))).toBe(1);
  });
});
