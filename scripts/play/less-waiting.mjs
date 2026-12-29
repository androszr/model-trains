/**
 * Less waiting, played with a real mouse only: a loop filling the 16 x 10 table, then one filling the
 * 20 x 12, each with one station. GO to red, the red stretch left alone, STOP on red, GO to "Delivered!",
 * a STOP by the flag and the wait for the next wish, all timed on the page's clock. The read-out is only
 * used to find squares and to check; the star count is written ahead (set-up only) to reach 20 x 12.
 */
import assert from 'node:assert/strict';
import { newRailway, strip } from './helpers.mjs';

const RECORD = 'model-trains.railways';

export default async function lessWaiting(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const line = () => text('#wish-line');
  const clock = () => play.evaluate('performance.now() / 1000');
  const goStop = () => play.button('#go-stop');
  const red = async () => (await state()).ask?.stopNow === true;
  const until = async (label, done, seconds = 120, step = 0.1) => {
    const from = await clock();
    for (;;) {
      if (await done()) return;
      assert.ok((await clock()) - from < seconds, `${label}: never happened (card: ${await line()})`);
      await play.wait(step);
    }
  };
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  /** A loop round the edge of the table and a station on its north side. */
  const build = async (cols, rows) => {
    await newRailway(play);
    await play.wait(1);
    const made = await state();
    assert.equal(made.editing, true, 'no building screen');
    assert.deepEqual(made.board, { cols, rows });
    assert.equal(made.pieces.length, 0, 'the new table is not empty');
    // A bigger table has its own button for the whole of it.
    await strip(play, 'whole');
    await play.wait(0.5);
    await strip(play, 'track');
    const corners = [[0, 0], [cols - 1, 0], [cols - 1, rows - 1], [0, rows - 1], [0, 0]];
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
    await play.click(...(await square(Math.floor(cols / 2), 0)));
    assert.equal((await state()).stations.length, 1, 'no station was built');
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
    return (await state()).pieces.length;
  };
  /** Standing with the passengers aboard, ready for GO. */
  const ready = async () => {
    await until('the next wish', async () => (await state()).cheer === null && (await state()).wish !== null && (await state()).wish.phase === 'open', 20);
    await play.wait(0.5);
    if ((await state()).wish.aboard) return;
    await goStop();
    await until('at the pickup', red);
    await goStop();
    await until('aboard', async () => (await state()).wish?.aboard === true && (await state()).train.speed === 0, 30);
  };
  const delivered = async () => (await state()).cheer !== null;
  /** From "Delivered!" to the next wish on the card. */
  const nextWish = async (label) => {
    const from = await clock();
    await until('the next wish', async () => (await state()).cheer === null && !(await line()).startsWith('Delivered'), 10, 0.05);
    const waited = (await clock()) - from;
    assert.ok(waited <= 2.5, `${label}: the next wish took ${waited.toFixed(2)} s`);
    return waited;
  };

  const run = async (label, cols, rows) => {
    const pieces = await build(cols, rows);
    await ready();

    // STOP on red.
    let from = await clock();
    await goStop();
    await until('fast', async () => (await state()).train.speed > 4);
    await play.shot(`${label}-fast`);
    await until('slowing', async () => (await state()).train.speed < 3);
    await play.shot(`${label}-slowing`);
    await until('to red', red);
    const toRed = (await clock()) - from;
    assert.ok((await state()).train.speed <= 1.61, `${label}: fast while STOP counts: ${(await state()).train.speed}`);
    await play.shot(`${label}-stop-now`);
    await goStop();
    await until('delivered', delivered, 20);
    const toDelivered = (await clock()) - from;
    await play.shot(`${label}-delivered`);
    // Only GO was pressed: the quick star is not earned.
    const quick = () => play.evaluate(`document.querySelector('[data-star="3"]').closest('.cheer-star').dataset.earned`);
    assert.equal(await quick(), 'false', `${label}: GO alone was quick`);
    assert.ok(toDelivered <= 15, `${label}: GO to Delivered took ${toDelivered.toFixed(1)} s`);
    const waited = await nextWish(label);
    await play.shot(`${label}-next-wish`);

    // The red stretch left alone, then a STOP by the flag on the way round again.
    await ready();
    await goStop();
    await until('to red again', red);
    from = await clock();
    await until('past the station', async () => !(await red()), 30);
    const redFor = (await clock()) - from;
    assert.ok(redFor >= 6, `${label}: red for only ${redFor.toFixed(1)} s`);
    await until('round to red', red);
    await until('at the flag', async () => {
      const stop = (await state()).stop;
      return stop !== null && stop.nose >= stop.end - 1.3 && stop.nose < stop.end;
    }, 30, 0.05);
    await goStop();
    await until('delivered by the flag', delivered, 20);
    const said = await text('#cheer-said');
    assert.match(said, /Right by the flag! [23] stars!/, `${label}: ${said}`);
    await play.shot(`${label}-by-the-flag`);
    await nextWish(label);

    // Faster all the way, stopping by the flag: quick can be earned.
    await ready();
    await goStop();
    for (let i = 0; i < 3; i += 1) await play.key('w');
    await until('to red, fast', red);
    await until('at the flag, fast', async () => {
      const stop = (await state()).stop;
      return stop !== null && stop.nose >= stop.end - 2.5 && stop.nose < stop.end;
    }, 30, 0.02);
    await goStop();
    await until('delivered fast', delivered, 20);
    await play.wait(1);
    assert.equal(await quick(), 'true', `${label}: Faster was not quick`);
    await nextWish(label);
    console.log(`${width}x${height} ${label}: ${pieces} squares, GO to red ${toRed.toFixed(1)} s, GO to Delivered ${toDelivered.toFixed(1)} s, red for ${redFor.toFixed(1)} s, next wish after ${waited.toFixed(2)} s; ${said}`);
  };

  await play.wait(1);
  await run('16x10', 16, 10);

  // Set-up only: the stars of the first bigger table.
  await play.evaluate(`(() => {
    const record = JSON.parse(localStorage.getItem('${RECORD}'));
    record.player.stars = Math.max(10, record.player.stars);
    record.player.prizesOpened = ['table-1'];
    localStorage.setItem('${RECORD}', JSON.stringify(record));
  })()`);
  await play.refresh();
  await play.wait(1);
  await run('20x12', 20, 12);
}
