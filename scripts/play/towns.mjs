/**
 * Towns, played with a real mouse only, from cleared storage: a loop and a station on an empty table, a
 * delivery brings a house and stars, both still there after closing and opening the game; three deliveries
 * give two houses and a windmill; a second station has no town; track laid through a house moves it. The
 * read-out is only used to aim and to check. Only for the Big Town pictures at the end is a count of ten
 * written into the saved record.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function towns(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 180, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const townOf = async (stationId) => (await state()).towns.find((town) => town.stationId === stationId);
  const houses = (town) => town.squares.filter((s) => s.kind === 'house').map(({ col, row }) => `${col},${row}`);
  const inWindow = (town) => {
    for (const s of town.squares) assert.ok(s.x >= 0 && s.y >= 0 && s.x <= width && s.y <= height, `a ${s.kind} is off the window at ${s.x},${s.y}`);
  };

  /** GO, STOP when it turns red, the cheer's lines, and on to its end. Returns what the cheer said of the town. */
  const deliver = async (shotName) => {
    const red = async () => (await state()).ask?.stopNow === true;
    await goStop();
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', red);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
    await until('to red', red);
    await goStop();
    await until('the cheer', async () => (await state()).cheer !== null, 30, 0.1);
    await play.wait(2.3);
    const said = [await text('#cheer-town'), await text('#cheer-next')];
    for (const line of said) assert.ok(line.split(/\s+/).length <= 12, `too many words: ${line}`);
    assert.equal(await play.evaluate(`[...document.querySelectorAll('#cheer-town, #cheer-next')].filter((el) => !el.hidden).length`), 1, 'not one sentence');
    if (shotName) await play.shot(shotName);
    await until('the cheer to end', async () => (await state()).cheer === null, 10);
    return said;
  };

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
  const station = async (col, row) => {
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await square(col, row)));
  };

  await play.wait(1);
  assert.equal((await state()).stars, 0, 'storage is not clear');
  await newRailway(play);
  await play.wait(1);
  assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
  await drag(loop());
  await station(7, 2);
  assert.equal((await state()).stations.length, 1, 'no station was built');
  const [first] = (await state()).stations;
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);
  assert.equal((await state()).editing, false, 'DRIVE was refused');
  const before = await state();
  assert.equal((await townOf(first.id)).count, 0);
  assert.equal(houses(await townOf(first.id)).length, 0, 'a new station starts with houses');

  const news = await deliver('house-cheer');
  assert.match(news[0], /^A new house in .+!$/);
  assert.equal(news[1], '2 more trips for a windmill!');
  const after = await state();
  assert.ok(after.stars > before.stars, `stars ${before.stars} -> ${after.stars}`);
  const one = await townOf(first.id);
  assert.equal(one.count, 1);
  assert.equal(houses(one).length, 1, 'no new house');
  inWindow(one);
  await play.shot('one-house');

  await play.reopen();
  await play.wait(1);
  assert.equal((await state()).stars, after.stars, 'the stars were not kept');
  assert.equal((await townOf(first.id)).count, 1, 'the count was not kept');
  assert.deepEqual(houses(await townOf(first.id)), houses(one), 'the house was not kept');
  await play.shot('one-house-reopened');

  await deliver();
  const third = await deliver('windmill-cheer');
  assert.match(third[0], / gets a windmill!$/);
  const three = await townOf(first.id);
  assert.equal(three.count, 3);
  assert.equal(houses(three).length, 2, 'not two houses');
  assert.equal(three.squares.filter((s) => s.kind === 'windmill').length, 1, 'no windmill');
  inWindow(three);
  await play.shot('two-houses-and-windmill');

  // A second station starts with nothing round it.
  await play.button('#build-mine');
  await play.wait(1);
  await station(7, 7);
  const stations = (await state()).stations;
  assert.equal(stations.length, 2, 'no second station');
  const second = stations.find((s) => s.id !== first.id);
  assert.equal((await townOf(second.id)).count, 0);
  assert.equal((await townOf(second.id)).squares.length, 0, 'the new station has a town');
  await play.shot('second-station');

  // Track dragged through a house is laid and the house goes elsewhere.
  const held = await townOf(first.id);
  const house = held.squares.find((s) => s.kind === 'house');
  const taken = new Set((await state()).pieces.map((p) => `${p.col},${p.row}`));
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => [house.col + dx, house.row + dy])
    .find(([c, r]) => c >= 0 && r >= 0 && c < 16 && r < 10 && !taken.has(`${c},${r}`));
  assert.ok(beside, 'no free square beside the house');
  // "Track" again: the station tool is still chosen.
  await play.button('#build-bar [data-row="track"]');
  await drag([[house.col, house.row], beside]);
  await play.wait(0.5);
  const moved = await townOf(first.id);
  assert.ok((await state()).pieces.some((p) => p.col === house.col && p.row === house.row), 'no track was laid through the house');
  assert.equal(moved.count, 3, 'a count was lost');
  assert.equal(houses(moved).length, 2, 'a house was lost');
  assert.ok(!houses(moved).includes(`${house.col},${house.row}`), 'the house still stands on the track');
  await play.shot('house-moved');
  await play.button('#build-bar [data-row="undo"]');
  await play.wait(0.5);

  // Set-up only: a count of ten written into the saved record, for the pictures of a Big Town.
  await play.evaluate(`(() => {
    const key = 'model-trains.railways';
    const record = JSON.parse(localStorage.getItem(key));
    const own = record.railways.find((r) => r.id === record.player.openId);
    own.towns[${JSON.stringify(first.id)}] = 10;
    localStorage.setItem(key, JSON.stringify(record));
  })()`);
  await play.refresh();
  await play.wait(1);
  const big = await townOf(first.id);
  assert.deepEqual([big.count, big.drawn, big.waiting], [10, 10, false], 'not a Big Town');
  assert.equal(houses(big).length, 4);
  inWindow(big);
  if ((await state()).editing) {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
  }
  await play.shot('big-town-day');
  await play.button('#time-of-day');
  await play.wait(3);
  await play.shot('big-town-night');

  console.log(`${width}x${height}: ${after.stars} stars after one delivery; "${news.join('" / "')}"; "${third.join('" / "')}"`);
}
