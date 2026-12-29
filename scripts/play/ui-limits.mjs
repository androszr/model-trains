/**
 * How much of the picture the controls take, played with a real mouse at both sizes: the first screen; a
 * railway of one's own from an empty table with two stations and two wishes, by day and night, standing,
 * going, at STOP, on the whole table and following the train; the same on the 40x24 table; a request to
 * build; the Ideas card; a press on Railways while the train moves; and the computer's dark setting, where
 * every piece must look as it does in the light one; building in each of its sets, the cheer, a new prize
 * and a question box, each held to its own limit. The read-out is only used to aim and to check; star counts and towns are written
 * ahead as set-up.
 */
import assert from 'node:assert/strict';
import { newRailway, strip } from './helpers.mjs';
import { coverOf, LIMITS, measure } from './ui-measure.mjs';

const RECORD = 'model-trains.railways';

export default async function uiLimits(play) {
  const size = `${play.size.width}x${play.size.height}`;
  const state = () => play.state();
  const shown = (selector) => play.evaluate(`(document.querySelector('${selector}')?.getClientRects().length ?? 0) > 0`);
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 200, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (ticket: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const failures = [];
  const figures = [];

  /** No control lies over a station, a platform or the train. */
  const covered = async (boxes) => {
    const read = await state();
    const things = [...read.stationBoxes.map((s) => [s.id, s.box]), ...(read.train.screenBox ? [['the train', read.train.screenBox]] : [])];
    return things.flatMap(([what, box]) =>
      boxes.filter((c) => box.x < c.right && c.left < box.x + box.width && box.y < c.bottom && c.top < box.y + box.height).map((c) => `${what} under ${c.name}`),
    );
  };

  /**
   * Measures now and holds it to `kind`'s limits; `report` only prints. `clear: false` leaves out the
   * station and train check, for a view the player chose and for a card the player opened.
   */
  const check = async (label, { kind = 'driving', report = false, clear = true } = {}) => {
    // The pointer is moved off, so no piece is measured hovered over.
    await play.move(play.size.width / 2, play.size.height / 2);
    const m = await measure(play);
    await play.shot(label);
    const limit = LIMITS.cover[kind][size];
    figures.push(`${label} ${m.cover.toFixed(1)}% (${kind} ${limit}%), ${m.rowButtons} buttons, ${m.words} words, sizes ${m.sizes.join(' ')}, ${m.faces.join(' + ')}`);
    const wrong = [];
    if (limit !== undefined && m.cover > limit) wrong.push(`covers ${m.cover.toFixed(1)}%, more than ${limit}%: ${m.boxes.map((b) => `${b.name} ${Math.round(b.right - b.left)}x${Math.round(b.bottom - b.top)}`).join(', ')}`);
    if (m.rowButtons > LIMITS.rowButtons) wrong.push(`${m.rowButtons} buttons in the row`);
    if (kind === 'driving' && m.words > LIMITS.words) wrong.push(`${m.words} words: ${m.said.join(' / ')}`);
    if (m.sizes.length > LIMITS.typeSizes) wrong.push(`type sizes ${m.sizes.join(' ')}`);
    if (m.faces.length > LIMITS.typefaces) wrong.push(`typefaces ${m.faces.join(', ')}`);
    for (const t of m.targets) {
      if (Math.max(t.width, t.height) < LIMITS.targetLong || Math.min(t.width, t.height) < LIMITS.targetShort) wrong.push(`${t.name} is ${Math.round(t.width)}x${Math.round(t.height)}`);
    }
    wrong.push(...m.offLook);
    if (clear) wrong.push(...(await covered(m.boxes)));
    if (wrong.length > 0 && !report) failures.push(`${label}: ${wrong.join('; ')}`);
    else if (wrong.length > 0) figures.push(`  (not failed) ${label}: ${wrong.join('; ')}`);
    return m;
  };

  const night = async () => {
    await play.button('#time-of-day');
    await play.wait(3);
  };
  const byDayAndNight = async (label, options) => {
    await check(`${label}-day`, options);
    await night();
    await check(`${label}-night`, options);
    await night();
  };

  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const loop = async (west, east, north, south) => {
    const corners = [[west, north], [east, north], [east, south], [west, south], [west, north]];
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
  const station = async (col, row) => {
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await square(col, row)));
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(3);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  /** Set-up only: the record changed by `change`, then the page read again. */
  const writeAhead = async (change) => {
    await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      const own = record.railways.find((r) => r.id === record.player.openId);
      (${change})(record, own);
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(2);
    if ((await state()).editing) await drive();
  };
  const toRed = async () => {
    await goStop();
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', async () => (await state()).ask?.stopNow === true);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
    await play.wait(1.5);
  };
  const standStill = async () => {
    if ((await play.evaluate(`document.querySelector('#go-stop').dataset.face`)) === 'stop') await goStop();
    await until('standing', async () => (await state()).train.speed === 0, 30);
    await until('the cheer over', async () => (await state()).cheer === null, 20);
    await play.wait(1);
  };
  /** A whole round of views on a railway with two wishes. */
  const rounds = async (label) => {
    assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 1, `${label}: there are not two wishes`);
    await byDayAndNight(`${label}-standing`);
    await toRed();
    await byDayAndNight(`${label}-going`);
    await until('to red', async () => (await state()).ask?.stopNow === true);
    await check(`${label}-stop`);
    await goStop();
    await until('the cheer', async () => (await state()).cheer !== null, 40, 0.1);
    // The card is up for two seconds only: measured early, and it must be among what was measured.
    await play.wait(0.8);
    const cheer = await check(`${label}-cheer`, { kind: 'opened' });
    // Nor may the cheer clip the speed bar or GO's frame.
    const card = cheer.boxes.find((box) => box.name === '#cheer');
    assert.ok(card, `${label}: measured with no cheer on screen`);
    for (const piece of cheer.boxes.filter((box) => box.name === '#go-stop' || box.name.includes('gauge'))) {
      assert.ok(!(card.left < piece.right && piece.left < card.right && card.top < piece.bottom && piece.top < card.bottom), `${label}: the cheer clips ${piece.name}: ${JSON.stringify([card, piece])}`);
    }
    await standStill();
    // Whole table and Follow train are the player's own views.
    await play.button('#reset-view');
    await play.wait(3);
    await check(`${label}-whole-table`, { clear: false });
    await play.button('#follow-train');
    await play.wait(4);
    await check(`${label}-follow`, { clear: false });
    await play.button('#follow-train');
  };

  // The first screen.
  await play.scheme('light');
  await play.wait(3);
  await byDayAndNight('first');
  const lightFirst = await check('first-light');

  // A railway of one's own, from an empty table.
  await newRailway(play);
  await play.wait(1);
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await station(8, 7);
  assert.equal((await state()).stations.length, 2, 'two stations were not built');
  await check('building', { kind: 'building', clear: false });
  for (const set of ['trees', 'more', 'slope']) {
    await strip(play, set === 'trees' ? 'trees' : set === 'more' ? 'road' : 'slope');
    await check(`building-${set}`, { kind: 'building', clear: false });
  }
  await strip(play, 'station');
  await play.click(...(await square(7, 2)));
  await play.wait(3.5);
  await check('building-picked-station', { kind: 'building', clear: false });
  await drive();
  await writeAhead((record) => (record.player.stars = 2));
  const lightTwo = await check('two-wishes-light');
  await rounds('own');
  // The Ideas card open while standing, with the two wishes still on screen.
  await play.button('#ideas-toggle');
  await play.wait(0.5);
  const standing = await check('ideas-standing', { kind: 'opened', clear: false });
  for (const piece of ['#ideas-card', '#wish-card']) assert.ok(standing.boxes.some((box) => box.name === piece), `${piece} is not on screen with Ideas open`);
  await play.button('#idea-close');

  // A press on Railways while the train moves says why, and opens nothing.
  await goStop();
  await play.wait(1);
  await play.button('#my-railways');
  await play.wait(0.5);
  assert.equal(await shown('#railways-screen'), false, 'My railways opened over a moving train');
  assert.equal(await text('#gate-note'), 'Press STOP first.');
  await check('refused', { clear: false });
  await play.button('#prize-bar');
  assert.equal(await shown('#prize-screen'), false, 'My prizes opened over a moving train');
  await play.wait(3.5);
  assert.equal(await shown('#gate-note'), false, 'the line stayed');

  // Ideas opened while the train runs.
  await play.button('#ideas-toggle');
  await play.wait(0.5);
  assert.equal(await play.evaluate(`getComputedStyle(document.querySelector('#ideas-card')).visibility === 'visible' && !document.querySelector('#ideas-card').hidden`), true, 'the Ideas card is not on screen');
  const open = await check('ideas', { kind: 'opened', clear: false });
  assert.ok(open.boxes.some((box) => box.name === '#ideas-card'), 'the Ideas card was not measured');
  // With the card open, a press on Railways still says why nothing opens.
  await play.button('#my-railways');
  await play.wait(0.3);
  assert.equal(await shown('#railways-screen'), false, 'My railways opened over a moving train');
  assert.equal(await play.evaluate(`getComputedStyle(document.querySelector('#gate-note')).visibility === 'visible' && !document.querySelector('#gate-note').hidden`), true, 'with Ideas open the refusal is not on screen');
  assert.equal(await text('#gate-note'), 'Press STOP first.');
  if (await shown('#ideas-card')) await play.button('#idea-close');
  await standStill();

  // The 40x24 table: the stars written ahead, the prizes below them already said.
  await writeAhead((record) => {
    record.player.stars = 140;
    record.player.prizesOpened = ['table-1', 'engine-blue', 'table-2', 'engine-red', 'table-3'];
  });
  await newRailway(play);
  await play.wait(1);
  assert.deepEqual((await state()).board, { cols: 40, rows: 24 });
  await loop(1, 38, 1, 21);
  await station(20, 1);
  await station(20, 21);
  await drive();
  await rounds('big');

  // A request to build: one station, two deliveries already made.
  await newRailway(play);
  await play.wait(1);
  await loop(1, 38, 1, 21);
  await station(20, 1);
  await drive();
  await writeAhead((record, own) => {
    own.towns = { [JSON.parse(own.drawing).layout.structures[0].id]: 2 };
    own.builder = { seen: [], since: 0, fresh: null };
  });
  assert.equal(await shown('#build-ask'), true, 'no request on the ticket');
  await byDayAndNight('request');

  // A new prize: nine stars written ahead, one delivery, the banner.
  await play.evaluate('localStorage.clear()');
  await play.reopen();
  await play.wait(1);
  await newRailway(play);
  await play.wait(1);
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await drive();
  await writeAhead((record) => (record.player.stars = 9));
  play.autoHooray = false;
  await toRed();
  await until('to red', async () => (await state()).ask?.stopNow === true);
  await goStop();
  await until('the banner', async () => (await shown('#prize-message')), 40, 0.1);
  await play.wait(2.5);
  const won = await check('prize', { kind: 'opened' });
  assert.ok(won.boxes.some((box) => box.name === '#prize-message'), 'the prize was measured with no banner on screen');
  await play.button('#prize-hooray');
  play.autoHooray = true;
  // A question box, by itself: six railways, New, one picked.
  await writeAhead((record) => {
    const [first] = record.railways;
    for (let n = record.railways.length; n < 6; n += 1) record.railways.push({ ...first, id: `copy-${n}` });
  });
  await play.button('#build-mine');
  await play.wait(1);
  await strip(play, 'road');
  await play.button('#build-more-new');
  await play.button('#railways-list .railway-card:not(:disabled)');
  await play.wait(1);
  const asked = await measure(play);
  await play.shot('question');
  const box = coverOf(asked.boxes.filter((b) => b.name === '#railways-ask'), asked.width, asked.height);
  figures.push(`question box ${box.toFixed(1)}% (${LIMITS.cover.question[size]}%)`);
  if (!(box > 0 && box <= LIMITS.cover.question[size])) failures.push(`question box covers ${box.toFixed(1)}%`);
  await play.button('#railways-no');
  await play.button('#railways-back');
  if ((await state()).editing) await drive();

  // The computer set to dark, storage cleared: every piece as in the light one.
  await play.evaluate('localStorage.clear()');
  await play.scheme('dark');
  await play.reopen();
  await play.wait(3);
  const darkFirst = await check('first-dark');
  assert.deepEqual(darkFirst.colours, lightFirst.colours, 'the first screen changed with the computer’s dark setting');
  await newRailway(play);
  await play.wait(1);
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await station(8, 7);
  await drive();
  await writeAhead((record) => (record.player.stars = 2));
  const darkTwo = await check('two-wishes-dark');
  assert.deepEqual(darkTwo.colours, lightTwo.colours, 'the two-wish screen changed with the computer’s dark setting');
  await play.scheme('light');

  console.log(`${size}\n${figures.join('\n')}`);
  assert.deepEqual(failures, [], failures.join('\n'));
}
