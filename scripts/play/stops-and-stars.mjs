/**
 * Where a stop counts and why each star came, played with a real mouse and keys only. The ready-made
 * opening shows the dashes, the gold, its tag and "Speed"; then from an empty table a loop with a station:
 * a stop by the flag, the sticker named as the stars jump, a stop past the platform, a full-speed stop on
 * the gold for three stars, and the dashes at night. The read-out is only used to aim and to check.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function stopsAndStars(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const clock = () => play.evaluate('performance.now() / 1000');
  const goStop = () => play.button('#go-stop');
  const boxOf = (selector) =>
    play.evaluate(`(() => {
      const el = document.querySelector('${selector}');
      if (!el || el.getClientRects().length === 0) return null;
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    })()`);
  const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  const words = async () => {
    const said = await play.evaluate(`['#wish-line', '#stop-tag', '#cheer-line', '#cheer-said', '#cheer-town', '#cheer-next', '#cheer .why', '#idea-note']
      .flatMap((selector) => [...document.querySelectorAll(selector)])
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => el.textContent.trim())`);
    for (const line of said) {
      assert.ok(line.split(/\s+/).length <= 12, `too many words: ${line}`);
      assert.ok(!line.includes('Missed'), line);
    }
  };
  const shot = async (name) => {
    await words();
    await play.shot(name);
  };
  const until = async (label, done, seconds = 240, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  /** The gold is drawn and its tag is up, over no control. */
  const goldAndTag = async (label) => {
    const { stop } = await state();
    assert.ok(stop && stop.dashes > stop.gold && stop.gold > 0, `${label}: no gold dashes (${JSON.stringify(stop)})`);
    assert.ok(stop.goldBox, `${label}: the gold is not drawn`);
    const tag = await boxOf('#stop-tag');
    assert.ok(tag, `${label}: no tag`);
    assert.equal(await text('#stop-tag'), 'Front of the engine on gold for a star.');
    assert.ok(tag.left >= 0 && tag.top >= 0 && tag.right <= width && tag.bottom <= height, `${label}: the tag is off the window`);
    for (const selector of ['#go-stop', '#wish-card', '#build-mine']) {
      const box = await boxOf(selector);
      if (box) assert.ok(apart(tag, box), `${label}: the tag covers ${selector}`);
    }
  };
  const reasons = () => play.evaluate(`[...document.querySelectorAll('#cheer .why')].map((el) => el.textContent)`);
  const litStars = () => play.evaluate(`[...document.querySelectorAll('#cheer [data-got]')].map((el) => Number(el.dataset.star))`);

  // The ready-made opening.
  await play.wait(1);
  assert.ok(await boxOf('#throttle-gauge .gauge-speed'), 'the speed bar is not shown');
  await goldAndTag('opening');
  await shot('opening');

  // A loop with a station from an empty table.
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const began = await clock();
  await newRailway(play);
  await play.wait(1);
  assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
  const corners = [[4, 2], [11, 2], [11, 7], [4, 7], [4, 2]];
  const cells = [corners[0]];
  for (const [col, row] of corners.slice(1)) {
    let [c, r] = cells.at(-1);
    while (c !== col || r !== row) {
      c += Math.sign(col - c);
      r += Math.sign(row - r);
      cells.push([c, r]);
    }
  }
  const points = [];
  for (const [c, r] of cells) points.push(await square(c, r));
  await play.drag(points);
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 2)));
  assert.equal((await state()).stations.length, 1, 'no station was built');
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);
  assert.equal((await state()).editing, false, 'DRIVE was refused');
  assert.equal((await state()).stop, null, 'dashes on a ride not yet begun');

  /** Sets off on the wish, first picking the passenger up where the train has to drive to them. */
  const setOff = async () => {
    await goStop();
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', async () => (await state()).ask?.stopNow === true);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
  };
  let sticker = null;
  /** The sticker's message, the first time the loop is in the book, clear of the cheer. */
  const stickerSaid = async () => {
    if (sticker !== null || !(await state()).stickers.includes('loop')) return;
    await until('the sticker message', async () => (await boxOf('#idea-note')) !== null, 3, 0.05);
    sticker = await text('#idea-note');
    const note = await boxOf('#idea-note');
    const cheer = await boxOf('#cheer');
    if (cheer) assert.ok(apart(note, cheer), 'the sticker message lies over the cheer');
    await shot('sticker-message');
  };

  /**
   * Runs until the front of the engine is `gap` squares or less short of the destination platform's end,
   * `least` squares into the ride: a ride round counts only once it has gone round.
   */
  const approach = async (gap, least = 0) => {
    let from = null;
    await until(
      `the front within ${gap} of the platform's end`,
      async () => {
        // The loop's sticker may come mid-ride: read it the moment the stars jump.
        await stickerSaid();
        const { stop, train } = await state();
        from ??= train.travelled;
        const left = stop && stop.gold > 0 ? stop.end - stop.nose : -1;
        return train.travelled - from >= least && left > 0 && left <= gap;
      },
      120,
      0.05,
    );
  };
  /** Presses STOP, waits for the delivery and checks the three reasons; `braked` is the squares run after it. */
  const stopAndCheer = async () => {
    const before = (await state()).train.travelled;
    await goStop();
    await until('the cheer', async () => (await state()).cheer !== null, 30, 0.05);
    const braked = (await state()).train.travelled - before;
    await play.wait(1.3);
    const said = await reasons();
    assert.equal(said.length, 3);
    assert.ok(said.every((why) => why.length > 0), `a star has no words: ${said}`);
    assert.equal((await state()).stop, null, 'dashes during the cheer');
    assert.equal(await boxOf('#stop-tag'), null, 'the tag during the cheer');
    return { braked, said, line: await text('#cheer-said'), lit: await litStars() };
  };
  // By the flag, at the gentle speed: half a square of mark, so 0.8 short of the platform's end.
  await setOff();
  await approach(8, 12);
  await goldAndTag('own railway');
  await shot('gold-ahead');
  await approach(0.85, 12);
  await stickerSaid();
  const gold = await stopAndCheer();
  assert.match(gold.line, /^Delivered! Right by the flag! [23] stars!$/);
  assert.equal(gold.said[1], 'By the flag');
  assert.ok(gold.lit.includes(2), `the flag star is not lit: ${gold.lit}`);
  await stickerSaid();
  assert.equal(sticker, 'Loop sticker! +2 stars.', 'the sticker was not named as the stars jumped');
  const built = (await clock()) - began;
  assert.ok(built < 600, `building and finishing a wish took ${built} s`);
  await shot('by-the-flag');
  await until('the cheer to end', async () => (await state()).cheer === null, 10);
  await play.wait(6);

  // A second station, so the next wish is a journey: a ride round must still be beside its platform to
  // count, a journey counts wherever its STOP brakes.
  await play.button('#build-mine');
  await play.wait(1);
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 7)));
  assert.equal((await state()).stations.length, 2, 'no second station');
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);

  // Full speed, STOP with the front just under the platform's end.
  await setOff();
  for (let i = 0; i < 3; i += 1) await play.key('w');
  await approach(0.25);
  const past = await stopAndCheer();
  assert.match(past.line, /^Delivered, past the platform! [12] stars?\.$/);
  assert.equal(past.said[1], 'Past the platform');
  assert.ok(!past.lit.includes(2) && past.lit.length <= 2, `lit: ${past.lit}`);
  await shot('past-the-platform');
  await until('the cheer to end', async () => (await state()).cheer === null, 10);

  // The dashes at night, on the next wish, finished at the gentle speed.
  for (let i = 0; i < 3 && (await text('#time-of-day')) !== 'Night'; i += 1) await play.button('#time-of-day');
  await play.wait(4);
  await setOff();
  await approach(6);
  await goldAndTag('night');
  await shot('night');
  await approach(0.85);
  await stopAndCheer();
  await until('the cheer to end', async () => (await state()).cheer === null, 10);

  // Full speed again with the same load as the stop that ran past, so it brakes the same: onto the mark,
  // which is half a square before the end.
  await setOff();
  for (let i = 0; i < 3; i += 1) await play.key('w');
  await approach(past.braked + 0.5);
  const three = await stopAndCheer();
  assert.equal(three.line, 'Delivered! Right by the flag! 3 stars!');
  assert.deepEqual(three.said, ['Got there', 'By the flag', 'Quick!']);
  assert.deepEqual(three.lit, [1, 2, 3]);
  await shot('three-stars');

  console.log(`${width}x${height}: built and delivered in ${built.toFixed(1)} s, braked ${past.braked.toFixed(2)} squares from full speed`);
}
