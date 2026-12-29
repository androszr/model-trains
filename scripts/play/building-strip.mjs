/**
 * The building strip, the cheer, a new prize and a question box, played with a real mouse only, from cleared
 * storage: a loop and two stations on an empty table, every set of the strip with Undo, Redo and DRIVE held
 * to the same boxes, a picked station, a red square and the longest notes; a delivery that makes a house
 * appear and stars go up, both still there after closing and opening the game; a bigger table seen to grow
 * with its banner up, GO working at once; every set on a phone's window, upright and on its side; and a question answered No. The read-out is only used to aim and
 * to check; the star count and the six railways are written ahead as set-up.
 */
import assert from 'node:assert/strict';
import { newRailway, strip } from './helpers.mjs';
import { LIMITS, measure } from './ui-measure.mjs';

const RECORD = 'model-trains.railways';
/** The longest lines the game can put in the strip. */
const LONGEST = ['Press More, then Road. Draw across your track.', 'Red squares: the station platform is in the way.', 'Too close to a building for two curves. Move it, then draw again.'];

export default async function buildingStrip(play) {
  const { width, height } = play.size;
  const size = `${width}x${height}`;
  // This run reads the prize banner itself.
  play.autoHooray = false;
  const state = () => play.state();
  const shown = (selector) => play.evaluate(`(() => { const el = document.querySelector('${selector}'); return Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; })()`);
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 200, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened`);
      await play.wait(step);
    }
  };
  const houses = (read) => read.towns.flatMap((town) => town.squares.filter((s) => s.kind === 'house'));
  const houseSquares = (read) => houses(read).map((s) => `${s.col},${s.row}`);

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
    await play.button('#build-drive');
    await play.wait(2);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  /** Set-up only: the record changed by `change`, then the page read again. */
  const writeAhead = async (change) => {
    await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      (${change})(record);
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(2);
    if ((await state()).editing) await drive();
  };

  /** The strip is within its limit and nothing in it is cut off; answers where Undo, Redo and DRIVE stand. */
  const strips = async (label) => {
    await play.move(width / 2, height / 3);
    const m = await measure(play);
    await play.shot(label);
    const limit = LIMITS.cover.building[size];
    assert.ok(m.cover <= limit, `${label}: ${m.cover.toFixed(1)}% covered, more than ${limit}%`);
    assert.deepEqual(m.offLook, [], label);
    assert.deepEqual(m.boxes.map((b) => b.name), ['#build-bar'], `${label}: something else lies over the table`);
    const found = await play.evaluate(`(() => {
      const bar = document.querySelector('#build-bar').getBoundingClientRect();
      const pieces = [...document.querySelectorAll('#build-bar button, #build-bar output')].filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
      const clipped = pieces.filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < 0 || b.right > innerWidth + 0.5 || b.top < bar.top || b.bottom > innerHeight || (el.scrollWidth > el.clientWidth + 1 && el.id !== 'station-card-name');
      }).map((el) => el.id || el.textContent.trim());
      const box = (selector) => { const b = document.querySelector(selector).getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); };
      return { clipped, kept: [box('#build-tools [data-row="undo"]'), box('#build-tools [data-row="redo"]'), box('#build-drive')] };
    })()`);
    assert.deepEqual(found.clipped, [], `${label}: cut off`);
    return found.kept;
  };

  /** No control lies over the train, a station with its platform, or a house. */
  const clear = async (label) => {
    const m = await measure(play);
    const read = await state();
    assert.ok(read.stationBoxes.length > 0 && read.train.screenBox, `${label}: nothing to check`);
    const things = [...read.stationBoxes.map((s) => [s.id, s.box]), ['the train', read.train.screenBox], ...houses(read).map((s) => ['a house', { x: s.x - 6, y: s.y - 6, width: 12, height: 12 }])];
    const under = things.flatMap(([what, box]) =>
      m.boxes.filter((c) => box.x < c.right && c.left < box.x + box.width && box.y < c.bottom && c.top < box.y + box.height).map((c) => `${what} under ${c.name}`),
    );
    assert.deepEqual(under, [], label);
    return m;
  };

  await play.wait(1);
  assert.equal((await state()).stars, 0, 'storage is not clear');
  await newRailway(play);
  await play.wait(1);
  assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
  const kept = await strips('main-empty');
  const same = async (label) => assert.deepEqual(await strips(label), kept, `${label}: Undo, Redo or DRIVE moved`);
  await drag(loop());
  await strip(play, 'station');
  await play.click(...(await square(7, 2)));
  await play.click(...(await square(8, 7)));
  assert.equal((await state()).stations.length, 2, 'two stations were not built');
  await play.wait(3.5);
  await strip(play, 'track');
  await same('main');
  // A double-click on Trees: Houses comes to stand under the pointer and must not be taken.
  const spot = await play.evaluate(`(() => { const b = document.querySelector('#build-tools [data-row="decorate"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  await play.doubleClick(...spot);
  assert.equal(await play.evaluate(`document.querySelector('#build-tools [data-row="trees"]').getAttribute('aria-pressed')`), 'true', 'a double-click on Trees picked Houses');
  await strip(play, 'track');
  await strip(play, 'trees');
  await same('set-trees');
  await drag([[4, 4], [4, 5]]);
  assert.match(await text('#build-message'), /^Red squares?: /);
  await same('red-square-message');
  await strip(play, 'road');
  await same('set-more');
  await strip(play, 'slope');
  await same('set-slope');
  await strip(play, 'station');
  await play.click(...(await square(7, 2)));
  await play.wait(3.5);
  assert.equal(await shown('#station-card'), true, 'no station tag');
  assert.equal(await shown('#build-message'), false, 'the message stands beside the tag');
  await same('picked-station');
  // The longest lines fit their piece.
  await strip(play, 'track');
  for (const [i, line] of LONGEST.entries()) {
    const fits = await play.evaluate(`(() => {
      const el = document.querySelector('#build-message');
      el.hidden = false;
      el.textContent = ${JSON.stringify(line)};
      el.dataset.size = '18';
      return el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
    })()`);
    assert.equal(fits, true, `the note does not fit: ${line}`);
    await play.shot(`long-note-${i + 1}`);
  }

  // A delivery: a house appears and stars go up.
  await drive();
  const before = await state();
  assert.equal(houses(before).length, 0);
  const red = async () => (await state()).ask?.stopNow === true;
  const deliver = async () => {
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
  };
  await deliver();
  await play.wait(0.3);
  await play.shot('cheer-before-the-house');
  // The house pops at 1.2 s and the card goes at 2 s. The pop is waited for by name, so a slow machine does not
  // overshoot it, and the rest is read with the game's clock stopped, at about 1.7 s.
  await until('the house to pop', async () => (await state()).cheer === 'house', 3, 0.1);
  await play.wait(0.4);
  await play.shot('cheer-with-the-house');
  const popped = houses(await state());
  assert.equal(popped.length, 1, 'no house popped');
  assert.ok(popped.every((s) => s.x >= 0 && s.x <= width && s.y >= 0 && s.y <= height), `the new house is off the screen: ${JSON.stringify(popped)}`);
  const during = await clear('cheer');
  const card = during.boxes.find((box) => box.name === '#cheer');
  assert.ok(card, 'the cheer was measured with no card on screen');
  // The measured box already takes in the outlines.
  const cardSize = [card.right - card.left, card.bottom - card.top];
  assert.ok(cardSize[0] <= 386 && cardSize[1] <= 120, `the cheer is ${cardSize.map(Math.round).join('x')}`);
  assert.equal(await shown('#wish-card'), false, 'the ticket shows beside the cheer');
  assert.ok(during.cover <= LIMITS.cover.opened[size], `the cheer view is ${during.cover.toFixed(1)}% covered`);
  await until('the cheer to end', async () => (await state()).cheer === null, 10);
  assert.equal(await shown('#wish-card'), true, 'no ticket after the cheer');
  const after = await state();
  assert.equal(houses(after).length, 1, 'no new house');
  assert.ok(after.stars > before.stars, `stars ${before.stars} -> ${after.stars}`);

  await play.reopen();
  await play.wait(2);
  const reopened = await state();
  assert.deepEqual(houseSquares(reopened), houseSquares(after), 'the house was not kept');
  assert.equal(reopened.stars, after.stars, 'the stars were not kept');
  await play.shot('reopened');

  // The first bigger table: the banner, the pull back, and GO with the banner up.
  await writeAhead((record) => (record.player.stars = 9));
  await deliver();
  await until('the banner', () => shown('#prize-message'), 20, 0.1);
  await play.shot('banner');
  await play.wait(1);
  await play.shot('table-growing');
  await play.wait(2);
  await play.shot('table-grown');
  assert.deepEqual((await state()).board, { cols: 20, rows: 12 }, 'the table did not grow');
  assert.equal(await shown('#prize-message'), true, 'the banner went by itself too soon');
  const banner = await play.evaluate(`(() => { const b = document.querySelector('#prize-message').getBoundingClientRect(); return [b.width + 6, b.height + 9]; })()`);
  assert.ok(banner[0] <= 386 && banner[1] <= 120, `the banner is ${banner.map(Math.round).join('x')}`);
  const won = await clear('prize');
  assert.ok(won.boxes.some((box) => box.name === '#prize-message'), 'the prize was measured with no banner on screen');
  assert.ok(won.cover <= LIMITS.cover.opened[size], `the prize view is ${won.cover.toFixed(1)}% covered`);
  const stood = (await state()).train.travelled;
  await goStop();
  await play.wait(2);
  assert.ok((await state()).train.travelled > stood, 'GO did not move the train with the banner up');
  assert.equal(await shown('#prize-message'), false, 'the banner stayed after GO');
  await goStop();
  await until('standing', async () => (await state()).train.speed === 0, 30);

  // The bigger table has a set of pieces for moving about it.
  await play.button('#build-mine');
  await play.wait(2);
  const big = await strips('main-big');
  await strip(play, 'whole');
  assert.deepEqual(await strips('set-table'), big, 'Undo, Redo or DRIVE moved in the table set');

  // On a phone, upright or on its side, every piece of every set can still be reached, and the longest notes are whole.
  for (const [w, h] of [[390, 844], [360, 640], [640, 360]]) {
    await play.resize(w, h);
    await play.wait(0.5);
    let stood = null;
    for (const [piece, set] of [['track', 'main'], ['trees', 'trees'], ['road', 'more'], ['slope', 'slope'], ['whole', 'table']]) {
      await strip(play, piece);
      await play.shot(`phone-${w}-${set}`);
      const phone = await play.evaluate(`(() => {
        const bar = document.querySelector('#build-bar').getBoundingClientRect();
        const pieces = [...document.querySelectorAll('#build-bar button')].filter((el) => el.getClientRects().length > 0);
        const box = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
        const out = pieces.filter((el) => { const [l, t, r, b] = box(el); return l < 0 || r > innerWidth || t < bar.top || b > innerHeight; });
        const over = pieces.filter((el, i) => pieces.slice(i + 1).some((other) => { const a = box(el); const b = box(other); return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }));
        return { set: document.querySelector('#build-bar [data-sub]:not([hidden])').dataset.sub, bad: [...out, ...over].map((el) => el.textContent.trim()), kept: ['undo', 'redo', 'drive'].map((row) => box(document.querySelector('#build-bar [data-row="' + row + '"]'))) };
      })()`);
      assert.equal(phone.set, set);
      assert.deepEqual(phone.bad, [], `${w}x${h}, ${set}: off the window or over another piece`);
      stood ??= phone.kept;
      assert.deepEqual(phone.kept, stood, `${w}x${h}, ${set}: Undo, Redo or DRIVE moved`);
    }
    await strip(play, 'track');
    for (const line of LONGEST) {
      const fits = await play.evaluate(`(() => {
        const el = document.querySelector('#build-message');
        const was = [el.hidden, el.textContent];
        el.hidden = false;
        el.textContent = ${JSON.stringify(line)};
        el.dataset.size = '18';
        const whole = el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
        [el.hidden, el.textContent] = was;
        return whole;
      })()`);
      assert.equal(fits, true, `${w}x${h}: the note does not fit: ${line}`);
    }
  }
  await play.resize(width, height);
  await play.wait(0.5);

  // Six railways, New, and the question answered No.
  await writeAhead((record) => {
    const [first] = record.railways;
    for (let n = record.railways.length; n < 6; n += 1) record.railways.push({ ...first, id: `copy-${n}` });
  });
  const stored = () => play.evaluate(`localStorage.getItem('${RECORD}')`);
  await play.button('#build-mine');
  await play.wait(1);
  await strip(play, 'road');
  await play.button('#build-more-new');
  await play.wait(0.5);
  const six = await stored();
  await play.button('#railways-list .railway-card:not(:disabled)');
  await play.wait(1);
  await play.shot('question');
  assert.equal(await shown('#railways-list'), true, 'the question does not stand on the list');
  await play.button('#railways-no');
  assert.equal(await shown('#railways-ask'), false);
  assert.equal(await stored(), six, 'No changed something');
  console.log(`${size}: ${after.stars} stars and ${houses(after).length} house kept over a reopen`);
}
