/**
 * Build to get a new wish, played with a real mouse only, from cleared storage: a loop and one station,
 * two deliveries, then the game asks for a second station with Build lit and GO unlit; GO still works;
 * the station is built and brings the first card "New station!"; then a road across the track brings milk;
 * and after a reopen nothing is asked twice. The read-out is only used to aim and to check. "A third
 * station has been built" is written into the saved note ahead (set-up only), so the next thing is the road.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

const RECORD = 'model-trains.railways';

export default async function buildToPlay(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const attr = (selector, name) => play.evaluate(`document.querySelector('${selector}').getAttribute('${name}')`);
  const shown = (selector) => play.evaluate(`document.querySelector('${selector}').getClientRects().length > 0`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 240, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const note = () =>
    play.evaluate(`(() => { const r = JSON.parse(localStorage.getItem('${RECORD}')); return r.railways.find((x) => x.id === r.player.openId).builder ?? null; })()`);
  const cardWords = async () => [await play.evaluate(`document.querySelector('#wish-line').textContent`)];
  /** A bigger table's message is pressed away, as a player would, and the game it restarts is given time. */
  const settle = async () => {
    await play.wait(1);
    for (let i = 0; i < 5 && (await shown('#prize-message')); i += 1) {
      await play.button('#prize-hooray');
      await play.wait(1.5);
    }
  };
  /** The request card and the grown Build button lie over no station and not over the train. */
  const uncovered = async (label) => {
    for (const selector of ['#wish-card', '#build-mine']) await clearOfAll(selector, label);
  };
  const clearOfAll = async (selector, label) => {
    const card = await play.evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })()`);
    const read = await state();
    const boxes = [...read.stationBoxes.map((s) => [s.id, s.box]), ['train', read.train.screenBox]];
    assert.ok(read.stationBoxes.length > 0 && read.train.screenBox, `${label}: nothing to check`);
    for (const [what, box] of boxes) {
      const over = box.x < card.right && card.left < box.x + box.width && box.y < card.bottom && card.top < box.y + box.height;
      assert.ok(!over, `${label}: ${selector} lies over ${what}`);
    }
  };

  /** GO, STOP when it turns red, and on to the cheer's end. Answers the cheer's next line. */
  const deliver = async () => {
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
    await play.wait(1.5);
    const next = await text('#cheer-next');
    await until('the cheer to end', async () => (await state()).cheer === null, 10);
    await settle();
    return next;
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
  /** The loop's outline as it lies now: a bigger table moves every square. */
  const outline = async () => {
    const { pieces } = await state();
    const cols = pieces.map((p) => p.col);
    const rows = pieces.map((p) => p.row);
    return { left: Math.min(...cols), right: Math.max(...cols), top: Math.min(...rows), bottom: Math.max(...rows) };
  };
  const row = (name) => play.button(`#build-bar [data-row="${name}"]`);
  const driveOff = async () => {
    await row('drive');
    await settle();
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  const requested = async (line) => {
    assert.equal(await shown('#build-ask'), true, 'no request on the card');
    assert.equal(await text('#build-ask'), line);
    assert.equal(await attr('#build-mine', 'data-next'), 'request', 'Build is not lit');
    const area = (selector) => play.evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return r.width * r.height; })()`);
    for (const other of ['#ideas-toggle', '#my-railways']) assert.ok((await area('#build-mine')) > (await area(other)), `Build is not bigger than ${other}`);
    // Build is the brightest thing: gold, while GO has lost its green.
    const colour = (selector) => play.evaluate(`getComputedStyle(document.querySelector('${selector}')).backgroundColor`);
    assert.equal(await colour('#build-mine'), 'rgb(255, 210, 63)', 'Build is not gold');
    assert.equal(await colour('#go-stop'), 'rgb(242, 239, 230)', 'GO is still green');
    assert.notEqual(await attr('#go-stop', 'data-lit'), 'true', 'GO is lit beside a request');
    assert.equal(await play.evaluate(`document.querySelector('#go-stop').disabled`), false, 'GO is locked');
    // The request is the big ticket, with a hammer; the wish is the small one beside it.
    assert.equal(await shown('#wish-line'), false, 'the wish line is still on the big ticket');
    assert.equal(await attr('#wish-picture', 'href'), '#p-hammer');
    assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 1, 'no small ticket');
    // The view takes a moment to make room for the taller card.
    await play.wait(2);
    await uncovered(line);
    const tall = await play.evaluate(`document.querySelector('#wish-card').getBoundingClientRect().height`);
    assert.ok(tall < 200, `the card is ${tall} high`);
  };

  const SECOND = 'Gran lives far away. Build her a station!';
  const MILK = 'Draw a road across your track for milk!';

  // The prize messages are pressed away by `settle`, after each step that can bring one.
  play.autoHooray = false;
  await play.wait(1);
  assert.equal((await state()).stars, 0, 'storage is not clear');
  await newRailway(play);
  await play.wait(1);
  await drag(loop());
  await row('station');
  await play.click(...(await square(7, 2)));
  assert.equal((await state()).stations.length, 1, 'no station was built');
  await driveOff();
  assert.equal(await shown('#build-ask'), false, 'asked before any delivery');

  const first = await deliver();
  assert.notEqual(first, SECOND, 'the cheer asked after one delivery');
  assert.equal(await shown('#build-ask'), false, 'asked after one delivery');
  assert.equal(await deliver(), SECOND, 'the cheer did not ask');
  await requested(SECOND);
  await play.shot('request-station');

  // GO still works and the ordinary wish still counts.
  const stars = (await state()).stars;
  await deliver();
  assert.ok((await state()).stars > stars, 'the ordinary wish did not count');
  await requested(SECOND);

  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await state()).editing, true);
  assert.equal(await text('#build-message'), 'Press Station, then click your track.');
  await play.shot('building-line-station');
  const around = await outline();
  await row('station');
  await play.click(...(await square(Math.round((around.left + around.right) / 2), around.bottom)));
  assert.equal((await state()).stations.length, 2, 'no second station');
  await driveOff();
  assert.match((await cardWords())[0] ?? (await text('#wish-line')), /^New station! /);
  assert.equal(await shown('#build-ask'), false, 'still asking after it was built');
  assert.equal((await note()).fresh, 'station2');
  await play.shot('new-station-wish');
  await deliver();
  assert.equal((await note()).fresh, null, 'the new wish was delivered and is still new');

  // Set-up only: a third station counts as built, so the road is what is asked next.
  await play.evaluate(`(() => {
    const record = JSON.parse(localStorage.getItem('${RECORD}'));
    const own = record.railways.find((r) => r.id === record.player.openId);
    own.builder.seen.push('station3');
    own.builder.since = Object.values(own.towns).reduce((a, b) => a + b, 0);
    localStorage.setItem('${RECORD}', JSON.stringify(record));
  })()`);
  await play.refresh();
  await settle();
  if ((await state()).editing) await driveOff();
  assert.equal(await shown('#build-ask'), false, 'asked at once');
  await deliver();
  assert.equal(await deliver(), MILK, 'the cheer did not ask for a road');
  await requested(MILK);
  await play.shot('request-road');

  await play.button('#build-mine');
  await play.wait(1);
  assert.equal(await text('#build-message'), 'Press More, then Road. Draw across your track.');
  await play.shot('building-line-road');
  await row('more');
  await row('road');
  const now = await outline();
  const across = now.top + 2;
  await drag([-2, -1, 0, 1, 2].map((dx) => [now.left + dx, across]));
  await driveOff();
  const cards = await cardWords();
  assert.match(cards[0] ?? (await text('#wish-line')), /^New road! Take \d churns /);
  assert.equal((await state()).wish.load, 'milk');
  await play.shot('new-road-wish');
  await deliver();
  const done = await note();
  assert.deepEqual([done.seen.includes('crossing'), done.fresh], [true, null]);

  await play.reopen();
  await settle();
  assert.deepEqual(await note(), done, 'the note was not kept');
  assert.equal(await shown('#build-ask'), false, 'asked again after a reopen');
  assert.doesNotMatch(`${(await cardWords()).join(' ')} ${await text('#wish-line')}`, /New (road|station)!/);
  await play.shot('reopened');

  console.log(`${width}x${height}: asked for a station and a road, built both, "${cards[0]}"`);
}
