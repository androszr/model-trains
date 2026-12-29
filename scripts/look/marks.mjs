/**
 * The speed marks of the real look as numbers, and the verdict on a measurement as a pure rule. A mark may be made
 * stricter, never looser.
 */
export const MARKS = {
  /** `laptop`'s middle picture against `plain`'s in the same run, slowed 4 times. */
  ratio: 1.25,
  /** `laptop`, slowed 4 times, 40x24: the middle picture and the slowest twentieth, in ms. */
  largeMiddle: 25,
  largeSlowest: 33,
  /** `laptop`, slowed 4 times, 28x16. */
  smallMiddle: 16.7,
  /** `full`, not slowed, 40x24. */
  fullMiddle: 10,
  /** The graphics chip's own time, not slowed. */
  chipLaptop: 3,
  chipFull: 7,
  /** Slowed 20 times, the game has left `full` within this. */
  stepSeconds: 6,
  /** The files shipped for the look, in bytes. */
  filesTotal: 1_000_000,
  fileLargest: 250_000,
  /** `plain`'s own middle picture at 40x24 over this: the Mac is busy and the marks in ms say nothing. */
  busy: 22,
};

/** The value below which `share` of the numbers lie; `null` for none. */
export function at(values, share) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

const worst = (list) => (list.length === 0 || list.some((value) => value === null || value === undefined) ? null : Math.max(...list));

/** Whether the run was taken on a Mac too busy for the marks in milliseconds. */
export function isBusy(results) {
  const plain = worst(Object.values(results.frames['40x24']).map((view) => view.plain.median));
  return plain === null || plain > MARKS.busy;
}

/**
 * Every mark of a measurement, each `pass`, `fail` or `not judged`. `results` is
 * `{ frames: { '28x16' | '40x24': { view: { laptop: { median, slowest }, plain: … } } }, full: { view: { median } },
 * chip: { laptop: { view }, full: { view } }, step: { seconds, usable }, files: { total, largest } }`; a number that could not be taken
 * is `null`. On a busy Mac the marks in ms are not judged and the ratio decides alone.
 */
export function judge(results) {
  const busy = isBusy(results);
  const row = (mark, value, limit, judged = true) => ({
    mark,
    value,
    limit,
    verdict: !judged ? 'not judged' : value === null || value === undefined ? 'fail' : value <= limit ? 'pass' : 'fail',
  });
  const views = (table, rung, key) => Object.values(results.frames[table]).map((view) => view[rung][key]);
  const ratios = Object.values(results.frames).flatMap((table) =>
    Object.values(table).map((view) => (view.laptop.median === null || !view.plain.median ? null : view.laptop.median / view.plain.median)),
  );
  // The chip is judged view by view and the worst counts: pooled, a cheap view would hide a dear one. A chip with no timer gives no number and is not judged.
  const chip = (name, views, limit) => {
    const taken = Object.values(views).filter((value) => value !== null && value !== undefined);
    if (taken.length === 0) return row(name, null, limit, false);
    // A view with no number leaves the worst unknown: the others can still fail the mark, never pass it.
    const worstTaken = row(name, Math.max(...taken), limit);
    return taken.length < Object.keys(views).length && worstTaken.verdict === 'pass' ? { ...worstTaken, verdict: 'not judged' } : worstTaken;
  };
  return [
    row('laptop against plain, worst view (times as long)', worst(ratios), MARKS.ratio),
    row('laptop 40x24 slowed 4x, middle (ms)', worst(views('40x24', 'laptop', 'median')), MARKS.largeMiddle, !busy),
    row('laptop 40x24 slowed 4x, slowest twentieth (ms)', worst(views('40x24', 'laptop', 'slowest')), MARKS.largeSlowest, !busy),
    row('laptop 28x16 slowed 4x, middle (ms)', worst(views('28x16', 'laptop', 'median')), MARKS.smallMiddle, !busy),
    row('full 40x24 not slowed, middle (ms)', worst(Object.values(results.full).map((view) => view.median)), MARKS.fullMiddle, !busy),
    chip('graphics chip, laptop, worst view (ms)', results.chip.laptop, MARKS.chipLaptop),
    chip('graphics chip, full, worst view (ms)', results.chip.full, MARKS.chipFull),
    { ...row('slowed 20x, seconds to leave full', results.step.seconds, MARKS.stepSeconds), ...(results.step.usable ? {} : { verdict: 'fail' }) },
    row('files shipped for the look (bytes)', results.files.total, MARKS.filesTotal),
    row('largest file (bytes)', results.files.largest, MARKS.fileLargest),
  ];
}
