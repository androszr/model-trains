/**
 * Rides round and wishes at any station, played with a real mouse only. (a) A loop and one station from
 * an empty table, a ride round, stars up and a new card with no click; (b) nudging at the station earns
 * nothing; (c) a second station and a journey each way; (d) building in the middle of a wish keeps it;
 * (e) a seeded railway with a station on a passing loop shows the sign; (f) (a) three times from cleared
 * storage, timed. The read-out is only used to find squares and to check what happened; seeding storage
 * is setup only.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

const RECORD_KEY = 'model-trains.railways';

/** A loop with a passing loop inside its east side, a station on the west side and one on the passing loop. */
function passingRailway() {
  const straight = (id, col, row, rotation) => ({ id, kind: 'straight', col, row, rotation });
  const curve = (id, col, row, rotation) => ({ id, kind: 'curve', col, row, rotation });
  const pieces = [
    curve('nw', 3, 1, 1),
    straight('top-4', 4, 1, 0),
    straight('top-5', 5, 1, 0),
    curve('ne', 6, 1, 2),
    { id: 't-n', kind: 'turnout-right', col: 6, row: 2, rotation: 1 },
    ...[3, 4, 5].map((row) => straight(`e-${row}`, 6, row, 1)),
    { id: 't-s', kind: 'turnout-left', col: 6, row: 6, rotation: 3 },
    curve('se', 6, 7, 3),
    straight('bot-5', 5, 7, 0),
    straight('bot-4', 4, 7, 0),
    curve('sw', 3, 7, 0),
    ...[2, 3, 4, 5, 6].map((row) => straight(`w-${row}`, 3, row, 1)),
    curve('p-ne', 5, 2, 1),
    ...[3, 4, 5].map((row) => straight(`p-${row}`, 5, row, 1)),
    curve('p-se', 5, 6, 0),
  ];
  const station = (id, name, prefix) => ({ id, kind: 'station', name, pieceIds: [3, 4, 5].map((row) => `${prefix}-${row}`), side: 'W' });
  return {
    version: 1,
    name: 'passing loop',
    board: { cols: 12, rows: 10 },
    pieces,
    scenery: [],
    structures: [station('station-1', 'Mill Street', 'w'), station('station-2', 'Oak Hill', 'p')],
  };
}

export default async function rides(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const line = () => text('#wish-line');
  const clock = () => play.evaluate('performance.now() / 1000');
  const face = () => play.evaluate(`document.querySelector('#go-stop').dataset.face`);
  const goStop = () => play.button('#go-stop');
  const lines = [];

  const check = async () => {
    const said = await line();
    if (said !== lines.at(-1)) lines.push(said);
    assert.ok(said.split(/\s+/).length <= 12, `too many words: ${said}`);
    return said;
  };
  const at = async (col, row) => {
    const { x, y } = await play.square(col, row);
    return [x, y];
  };
  const paintLoop = async () => {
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
    for (const [c, r] of cells) points.push(await at(c, r));
    await play.drag(points);
  };
  const addStation = async (col, row) => {
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await at(col, row)));
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  /**
   * GO when standing, STOP when it turns red, until the cheer begins; answers how often STOP was pressed.
   */
  const finish = async (label) => {
    const from = await clock();
    for (;;) {
      const s = await state();
      if (s.cheer !== null) return;
      await check();
      if (s.train.speed === 0 && (await face()) === 'go') await goStop();
      else if (s.ask?.stopNow && (await face()) === 'stop') await goStop();
      await play.wait(0.25);
      assert.ok((await clock()) - from < 240, `${label}: never finished; lines: ${lines.join(' | ')}`);
    }
  };
  const cheerOver = async () => {
    for (let i = 0; (await state()).cheer !== null; i += 1) {
      assert.ok(i < 40, 'the cheer never ended');
      await play.wait(0.25);
    }
  };

  /** (a): from the ready-made railway's "Build my railway" table to a finished ride. */
  const firstRide = async (label, shots) => {
    const from = await clock();
    await newRailway(play);
    await play.wait(1);
    assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
    await paintLoop();
    await addStation(7, 2);
    const [station] = (await state()).stations;
    assert.ok(station, 'no station was built');
    await drive();
    const before = await state();
    assert.equal(before.wish?.kind, 'ride', `${label}: not a ride: ${await line()}`);
    const card = await check();
    assert.match(card, /wants a ride round\.$|all the way round!$/);
    if (shots) await play.shot('a-ride-asked');
    await finish(label);
    const took = (await clock()) - from;
    if (shots) {
      await play.wait(1.6);
      await play.shot('a-ride-done');
      assert.equal(await text('#cheer-next'), '2 more trips for a windmill!');
    }
    assert.ok((await state()).stars > before.stars, 'the stars did not go up');
    await cheerOver();
    const next = await state();
    assert.equal(next.wish?.kind, 'ride', 'no new wish with no click');
    assert.equal(next.wish.phase, 'open');
    assert.equal(next.wish.aboard, true, 'not aboard at once');
    assert.equal(await play.evaluate(`document.querySelector('#go-stop').dataset.lit`), 'true', 'GO is not lit');
    const second = await check();
    assert.match(second, /all the way round!$/);
    if (shots) await play.shot('a-next-ride');
    return { station, took, card, second };
  };

  await play.wait(1);
  const first = await firstRide('a', true);

  // (b) a little forward and back at the station, many times over.
  const stars = (await state()).stars;
  for (let i = 0; i < 6; i += 1) {
    await goStop();
    await play.wait(1);
    await goStop();
    await play.wait(1.5);
    await play.button('[data-action="reverse"]');
    await play.wait(1);
    await goStop();
    await play.wait(1.5);
  }
  const nudged = await state();
  assert.equal(nudged.stars, stars, 'nudging earned stars');
  assert.equal(nudged.wish.phase, 'open', 'nudging finished a ride');
  await play.shot('b-nudged');

  // (c) a second station: a journey each way.
  await play.button('#build-mine');
  await play.wait(1);
  await addStation(8, 7);
  assert.equal((await state()).stations.length, 2, 'no second station');
  await drive();
  const one = (await state()).wish;
  assert.equal(one.kind, 'journey', `not a journey: ${await line()}`);
  await check();
  await play.shot('c-journey-asked');
  await finish('journey one');
  await cheerOver();
  const two = (await state()).wish;
  assert.deepEqual([two.from, two.to], [one.to, one.from], 'the second journey does not go back');
  assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 1, 'no choice of two');
  assert.equal(two.aboard, true, 'not aboard at once');
  const secondCard = await check();
  await play.shot('c-journey-back');
  await finish('journey two');
  await cheerOver();

  // (d) building in the middle of a wish.
  const held = (await state()).wish;
  await goStop();
  await play.wait(2);
  await play.key('b');
  await play.wait(1);
  assert.equal((await state()).editing, true, 'B did not open building');
  assert.equal((await state()).wish, null);
  await play.wait(2);
  await drive();
  const kept = (await state()).wish;
  assert.deepEqual([kept.from, kept.to, kept.kind, kept.load], [held.from, held.to, held.kind, held.load], 'the wish did not wait');
  await check();
  await play.shot('d-same-wish');

  // (e) a station on a passing loop, seeded.
  const layout = passingRailway();
  const record = {
    version: 1,
    player: { stars: 0, openId: 'railway-1', lastOwnId: 'railway-1' },
    railways: [{ id: 'railway-1', drawing: JSON.stringify({ format: 1, layout }), sound: true, lastRide: null, towns: {}, nextStation: 3 }],
  };
  await play.evaluate(`localStorage.setItem('${RECORD_KEY}', ${JSON.stringify(JSON.stringify(record))})`);
  await play.reopen();
  await play.wait(1);
  assert.equal((await state()).editing, false, `the seeded railway did not open: ${await line()}`);
  assert.deepEqual((await state()).bubbles, ['station-2'], 'no sign on the side-line station');
  assert.equal(await text('.station-bubble'), 'Put me on the main line.');
  const sideCard = await check();
  assert.equal((await state()).wish?.to, 'station-1');
  await play.shot('e-side-line-sign');

  // (f) three times from cleared storage.
  const times = [];
  for (let run = 1; run <= 3; run += 1) {
    await play.evaluate('localStorage.clear()');
    await play.reopen();
    await play.wait(1);
    const { took } = await firstRide(`f${run}`, false);
    assert.ok(took < 600, `run ${run}: ${took} s`);
    times.push(took);
    await play.shot(`f-run-${run}`);
  }

  console.log(`${width}x${height}: loop, station and ride in ${times.map((t) => `${t.toFixed(1)} s`).join(', ')} (first pass ${first.took.toFixed(1)} s)`);
  console.log(`ride card: "${first.card}" then "${first.second}"; journey back: "${secondCard}"; side line card: "${sideCard}"`);
  console.log(`card lines: ${lines.join(' | ')}`);
}
