/**
 * The cheer after a delivery, played with a real mouse only. A: the ready-made railway's first ride, "Now
 * build your own!", the stars kept over a reload, and a three-star ride. B: a railway built from an empty
 * table, a delivery, one more house and more stars, both still there after closing and opening the game,
 * and track laid through the house without losing it. The read-out is only used to find squares, to time
 * a press and to check what happened.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function cheer(play) {
  const { width, height } = play.size;
  // `houses` are the squares the towns' houses stand on.
  const state = async () => {
    const read = await play.state();
    return { ...read, houses: read.towns.flatMap((town) => town.squares.filter((s) => s.kind === 'house').map(({ col, row }) => ({ col, row }))) };
  };
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const line = () => text('#wish-line');
  const cheerShown = () => play.evaluate(`!document.querySelector('#cheer').hidden`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 180, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await line()})`);
      await play.wait(step);
    }
  };
  const red = async () => (await state()).ask?.stopNow === true;
  const cheering = async () => (await state()).cheer !== null;
  const over = async () => (await state()).cheer === null;
  const short = async () => {
    for (const selector of ['#wish-line', '#cheer-line', '#cheer-town', '#cheer-next', '#cheer .why']) {
      const said = await text(selector);
      assert.ok(said.split(/\s+/).length <= 12, `too many words: ${said}`);
    }
  };
  /** The cheer box is inside the window and takes no click. */
  const cheerFits = async () => {
    const problem = await play.evaluate(`(() => {
      const el = document.querySelector('#cheer');
      const box = el.getBoundingClientRect();
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) return 'off the window';
      if (box.bottom > document.querySelector('#throttle').getBoundingClientRect().top) return 'over the driving bar';
      if (getComputedStyle(el).pointerEvents !== 'none') return 'takes the pointer';
      return null;
    })()`);
    assert.equal(problem, null, `the cheer is ${problem}`);
  };

  /** GO, STOP `late` seconds after it turns red, and on to the start of the cheer. */
  const ride = async (late = 0) => {
    await goStop();
    // On a railway of one's own the passenger may still be waiting: stop at the station first.
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', red);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
    await until('to red', red);
    if (late > 0) await play.wait(late);
    await goStop();
    await until('the cheer', cheering, 30, 0.1);
  };

  // A: the ready-made railway.
  await play.wait(1);
  assert.equal((await state()).stars, 0, 'storage is not clear');
  assert.equal(await play.evaluate(`document.querySelector('#star-count').textContent`), '0');
  await ride();
  await short();
  await cheerFits();
  await play.shot('a-load-hops-off');
  await play.wait(1.6);
  await play.shot('a-stars-and-house');
  const first = await state();
  assert.ok(first.stars >= 1 && first.stars <= 3, `stars: ${first.stars}`);
  assert.equal(first.houses.length, 1, 'no house popped up');
  assert.equal(await text('#cheer-line'), 'Delivered!');
  assert.match(await text('#cheer-said'), new RegExp(`^Delivered(! Right by the flag!|, past the platform!|, short of the platform\\.|!) ${first.stars} stars?[!.]$`));
  await until('the cheer to end', over, 10);
  assert.equal(await cheerShown(), false);
  assert.equal(await line(), 'Now build your own!');
  assert.equal(await play.evaluate(`document.querySelector('#build-mine').hasAttribute('data-next')`), true, 'Build my railway is not lit');
  assert.equal(await text('#star-count'), String(first.stars));
  await play.shot('a-build-your-own');

  await play.reopen();
  await play.wait(1);
  const back = await state();
  assert.equal(back.stars, first.stars, 'the stars were not kept');
  assert.equal(back.houses.length, 0, 'the ready-made railway kept a house');
  assert.equal(await text('#star-count'), String(first.stars));
  await play.shot('a-reopened');

  // A STOP by the flag gives three; how long after red that is depends on the platform, so it is found.
  let best = 0;
  let at = null;
  for (let late = 0; late <= 14 && best < 3; late += 1) {
    await play.reopen();
    await play.wait(1);
    const before = (await state()).stars;
    await ride(late);
    const won = (await state()).stars - before;
    if (won > best) {
      best = won;
      at = late;
    }
  }
  assert.equal(best, 3, `no three-star ride found (best ${best})`);
  await play.wait(1.6);
  await play.shot('a-three-stars');

  // GO during the cheer ends it at once, the stars already kept.
  await play.reopen();
  await play.wait(1);
  await ride();
  const kept = (await state()).stars;
  await goStop();
  assert.equal(await cheerShown(), false, 'GO did not end the cheer');
  assert.equal((await state()).stars, kept);

  // The first change makes the ready-made railway the player's own, which has earned no houses yet: the
  // visit's house goes with that change, not with some later one.
  assert.equal((await state()).houses.length, 1);
  await play.key('b');
  await play.wait(1);
  const table = await state();
  assert.equal(table.editing, true, 'B did not open the building screen');
  assert.equal(table.houses.length, 1, 'the house went before anything was changed');
  const built = new Set([...table.pieces, ...table.houses].map((p) => `${p.col},${p.row}`));
  const open = new Map(table.squares.filter((s) => !s.covered && !built.has(`${s.col},${s.row}`)).map((s) => [`${s.col},${s.row}`, s]));
  const next = (s, n) => open.get(`${s.col + n},${s.row}`);
  // A stretch that is refused changes nothing: on to the next.
  for (const from of [...open.values()].filter((s) => next(s, 1) && next(s, 2) && next(s, 3))) {
    await play.drag([0, 1, 2, 3].map((n) => [next(from, n).x, next(from, n).y]));
    if ((await state()).pieces.length !== table.pieces.length) break;
  }
  const changed = await state();
  assert.notEqual(changed.pieces.length, table.pieces.length, 'nothing was built');
  assert.equal(changed.houses.length, 0, 'the ready-made house outlived the change');
  await play.button('#build-bar [data-row="undo"]');
  await play.wait(0.5);

  // B: a railway of one's own, from an empty table.
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const drag = async (cells) => {
    const points = [];
    for (const [c, r] of cells) points.push(await square(c, r));
    await play.drag(points);
  };
  const loop = () => {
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
    return cells;
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };

  await play.reopen();
  await play.wait(1);
  await newRailway(play);
  await play.wait(1);
  assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
  await drag(loop());
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 2)));
  assert.equal((await state()).stations.length, 1, 'no station was built');
  await drive();
  const before = await state();
  assert.equal(before.houses.length, 0);
  await play.shot('b-own-wish');

  await ride();
  await cheerFits();
  await play.shot('b-load-hops-off');
  await play.wait(1.4);
  await play.shot('b-house-pops-up');
  await play.wait(0.9);
  await short();
  await play.shot('b-stars-and-house');
  await until('the cheer to end', over, 10);
  const after = await state();
  assert.ok(after.houses.length === before.houses.length + 1, `houses ${before.houses.length} -> ${after.houses.length}`);
  assert.ok(after.stars > before.stars, `stars ${before.stars} -> ${after.stars}`);
  assert.equal(after.ask.kind, 'ride');
  assert.equal(after.ask.phase, 'open', 'the next wish is not loaded');
  assert.equal(await play.evaluate(`document.querySelector('#go-stop').dataset.face`), 'go');
  assert.equal(await play.evaluate(`document.querySelector('#go-stop').dataset.lit`), 'true', 'GO is not lit');
  await play.shot('b-next-wish');

  await play.reopen();
  await play.wait(1);
  const reopened = await state();
  assert.deepEqual(reopened.houses, after.houses, 'the house was not kept');
  assert.equal(reopened.stars, after.stars, 'the stars were not kept');
  await play.shot('b-reopened');

  // Track laid through the house moves it to another free square.
  const house = reopened.houses.at(-1);
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await state()).editing, true);
  const taken = new Set((await state()).pieces.map((p) => `${p.col},${p.row}`));
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => [house.col + dx, house.row + dy])
    .find(([c, r]) => c >= 0 && r >= 0 && !taken.has(`${c},${r}`));
  assert.ok(beside, 'no free square beside the house');
  await drag([[house.col, house.row], beside]);
  await play.wait(0.5);
  const moved = await state();
  assert.ok(moved.pieces.some((p) => p.col === house.col && p.row === house.row), 'no track was laid through the house');
  assert.equal(moved.houses.length, reopened.houses.length, 'a house was lost');
  assert.ok(!moved.houses.some((h) => h.col === house.col && h.row === house.row), 'the house still stands on the track');
  assert.equal(moved.stars, after.stars);
  await play.shot('b-house-moved');

  console.log(`${width}x${height}: first ride ${first.stars} stars, three stars with STOP ${at} s after red, own railway ${after.stars - before.stars} stars`);
}
