/**
 * The Ideas book, played with a real mouse only, from cleared storage: rocking back and forth earns
 * nothing, a lap of a drawn loop earns a sticker and two stars, then a road across the track, the track
 * raised over it, a night ride and a journey between two stations earn their own; the card never lies over the train or GO; all of it is
 * there after closing the game; the ready-made railway earns nothing. The read-out is only used to aim
 * and to check.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function ideas(play) {
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const name = (selector) => play.evaluate(`document.querySelector('${selector}').getAttribute('aria-label')`);
  const rect = (selector) => play.evaluate(`(({ left, top, right, bottom }) => ({ left, top, right, bottom }))(document.querySelector('${selector}').getBoundingClientRect())`);
  const hidden = (selector) => play.evaluate(`document.querySelector('${selector}').hidden`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 240, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const drag = async (...corners) => {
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
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  const stop = async () => {
    if ((await state()).train.speed === 0) return;
    await goStop();
    await until('the train to rest', async () => (await state()).train.speed === 0, 20, 0.1);
  };
  const has = async (code) => (await state()).stickers.includes(code);
  /** The names the sticker messages use. */
  const NAMES = { loop: 'Loop', level_crossing: 'Crossing', bridge: 'Bridge', night_ride: 'Night' };
  /** GO, run until the sticker comes, and picture its message. */
  const earn = async (code, shotName) => {
    const before = await state();
    assert.ok(!before.stickers.includes(code), `${code} was already there`);
    await goStop();
    await until(code, () => has(code), 240, 0.2);
    const after = await state();
    assert.equal(after.stars - before.stars, 2 * (after.stickers.length - before.stickers.length), `${code}: the stars did not rise by two`);
    await until(`the message for ${code}`, async () => !(await hidden('#idea-note')) && (await text('#idea-note')).includes(NAMES[code]), 10, 0.1);
    assert.equal(await text('#idea-note'), `${NAMES[code]} sticker! +2 stars.`);
    if (shotName) await play.shot(shotName);
  };
  const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  const clearCard = async () => {
    const card = await rect('#ideas-card');
    assert.ok(card.right > card.left, 'the card is not open');
    assert.ok(apart(card, await rect('#go-stop')), 'the card lies over GO');
    const train = (await state()).train.screenBox;
    assert.ok(train, 'no train to check');
    assert.ok(apart(card, { left: train.x, top: train.y, right: train.x + train.width, bottom: train.y + train.height }), 'the card lies over the train');
  };

  await play.wait(1);
  assert.deepEqual((await state()).stickers, [], 'storage is not clear');
  assert.equal(await name('#ideas-toggle'), 'Ideas 0 of 8');

  // A wide loop and a station on an empty table.
  await newRailway(play);
  await play.wait(1);
  await drag([1, 2], [14, 2], [14, 7], [1, 7], [1, 2]);
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 7)));
  assert.equal((await state()).stations.length, 1, 'no station was built');
  await drive();
  assert.deepEqual((await state()).stickers, [], 'building alone earned a sticker');
  await play.shot('card-closed');

  // Rocking back and forth.
  for (let turn = 0; turn < 4; turn++) {
    await goStop();
    await play.wait(2);
    await stop();
    await play.button('#throttle [data-action="reverse"]');
  }
  await stop();
  assert.deepEqual((await state()).stickers, [], 'rocking earned a sticker');

  await earn('loop', 'sticker-message');
  await stop();

  // A road across the track, drawn with the mouse.
  await play.button('#build-mine');
  await play.wait(1);
  await play.button('#build-bar [data-row="more"]');
  await play.button('#build-bar [data-row="road"]');
  await drag([7, 0], [7, 4]);
  await drive();
  await earn('level_crossing');
  await stop();

  // The track raised over that road with one drag of the Slope tool.
  await play.button('#build-mine');
  await play.wait(1);
  await play.button('#build-bar [data-row="more"]');
  await play.button('#build-bar [data-row="slope"]');
  await drag([2, 2], [12, 2]);
  await drive();
  await earn('bridge', 'sticker-bridge');
  await stop();

  // Night.
  await play.button('#time-of-day');
  await play.wait(3);
  await earn('night_ride');

  // The card while the train runs.
  await play.button('#ideas-toggle');
  await play.wait(0.5);
  assert.equal(await name('#ideas-toggle'), 'Ideas 4 of 8');
  const first = await text('#idea-text');
  assert.equal(first, 'Stop at two stations.');
  await play.button('#idea-another');
  await play.wait(0.3);
  assert.notEqual(await text('#idea-text'), first, 'Another idea showed the same one');
  await clearCard();
  await play.shot('card-open');
  for (let i = 0; i < 8; i++) {
    await play.wait(1);
    if (await hidden('#ideas-card')) break;
    await clearCard();
  }

  // A second station: one journey stops at both.
  await stop();
  if (!(await hidden('#ideas-card'))) await play.button('#idea-close');
  await play.button('#build-mine');
  await play.wait(1);
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(14, 4)));
  assert.equal((await state()).stations.length, 2, 'no second station');
  await drive();
  const red = async () => (await state()).ask?.stopNow === true;
  // The train opens already standing at one station, which is not a stop of the player's, and the bigger
  // table these stars open starts the count of stops again: a few deliveries, not one.
  for (let trip = 0; trip < 4 && !(await has('two_stations')); trip++) {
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
    if (await has('two_stations')) {
      // The stars have jumped, so the sticker names itself at once, above the cheer and clear of it.
      await until('the message for two stations', async () => !(await hidden('#idea-note')), 3, 0.05);
      assert.match(await text('#idea-note'), /2 stops/);
      assert.ok(apart(await rect('#idea-note'), await rect('#cheer')), 'the message lies over the cheer');
      await play.shot('sticker-over-cheer');
    }
    await until('the cheer to end', async () => (await state()).cheer === null, 15);
    await play.wait(1);
  }
  const seen = await state();
  assert.ok(seen.stickers.includes('two_stations'), `stopping at two stations earned nothing (${seen.stars} stars, ${seen.board.cols} wide)`);
  await play.wait(12);

  // Closed and opened again: the same stickers and stars, and nothing paid twice.
  await stop();
  const kept = await state();
  await play.reopen();
  await play.wait(1);
  const back = await state();
  assert.deepEqual(back.stickers, kept.stickers, 'the stickers were not kept');
  assert.equal(back.stars, kept.stars, 'the stars changed');
  await goStop();
  await play.wait(40);
  assert.equal((await state()).stars, kept.stars, 'a lap already earned paid again');
  await stop();

  // The ready-made railway earns nothing.
  await play.button('#my-railways');
  await play.button('#railways-list .railway-tile:nth-child(1) .railway-card');
  await play.wait(1);
  await play.button('#ideas-toggle');
  assert.equal(await text('#idea-text'), 'Build your own railway to earn stickers.');
  await play.button('#idea-close');
  await play.button('#time-of-day');
  await play.wait(3);
  const stars = (await state()).stars;
  await goStop();
  await play.wait(30);
  assert.deepEqual((await state()).stickers, kept.stickers, 'the ready-made railway earned a sticker');
  assert.equal((await state()).stars, stars);

  console.log(`${play.size.width}x${play.size.height}: ${kept.stickers.join(', ')}; ${kept.stars} stars`);
}
