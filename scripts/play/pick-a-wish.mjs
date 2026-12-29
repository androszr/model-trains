/**
 * Pick one of two wishes, played with a real mouse only. (a) A loop and two stations from an empty table:
 * one wish, finished, then two cards; the second is clicked, the wagons change and roll up, and after GO
 * there is no choosing; then the other kind from the next offer. (b) Both cards of one offer are finished,
 * the table being put back in between. (c) A railway with one station shows one card. (d) A railway not yet
 * played on by a player with stars, a line with the train starting at the middle station: GO takes the
 * chosen wish to its flag, whichever way that lies. The read-out is only
 * used to find squares, to check what happened and to know when to press STOP; putting storage back is
 * setup only. Game time is every wait plus one second an action.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function pickAWish(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const face = () => play.evaluate(`document.querySelector('#go-stop').dataset.face`);
  let seconds = 0;
  const wait = async (s) => {
    seconds += s;
    await play.wait(s);
  };
  const click = async (x, y) => {
    seconds += 1;
    await play.click(x, y);
  };
  const button = async (selector) => {
    seconds += 1;
    await play.button(selector);
  };
  const at = async (col, row) => {
    const { x, y } = await play.square(col, row);
    return [x, y];
  };
  /** The small ticket as it is on screen: none when there is no other wish, or after GO. */
  const cards = () =>
    play.evaluate(`[...document.querySelectorAll('.wish-choice')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => {
      const box = b.getBoundingClientRect();
      const label = b.getAttribute('aria-label');
      return { load: b.querySelector('.wish-load').textContent, words: label.slice(label.indexOf(': ') + 2), width: box.width, height: box.height, left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    })`);
  /** The chosen wish, read from the big ticket. */
  const chosen = async () => ({
    load: (await state()).wish.load === 'people' ? 'People' : 'Goods',
    words: await play.evaluate(`document.querySelector('#wish-line').textContent`),
  });
  const box = (selector) =>
    play.evaluate(`(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; })()`);
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  /** Clicks the small ticket: the two wishes change places. */
  const pickOther = async () => {
    const [card] = await cards();
    assert.ok(card, 'no small ticket');
    await click(card.left + card.width / 2, card.top + card.height / 2);
  };
  const kindFor = (load) => (load === 'People' ? 'passenger' : 'freight');

  const newLoop = async (stations) => {
    await newRailway({ button });
    await wait(1);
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
    for (const [c, r] of cells) points.push(await at(c, r));
    seconds += 1;
    await play.drag(points);
    for (const square of stations) {
      await button('#build-bar [data-row="station"]');
      await click(...(await at(...square)));
    }
    assert.equal((await state()).stations.length, stations.length, 'a station was not built');
    await button('#build-bar [data-row="drive"]');
    await wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  /** GO when standing, STOP when it turns red, until the cheer begins; `once` runs right after the first GO. */
  const finish = async (label, once) => {
    let waited = 0;
    for (;;) {
      const s = await state();
      if (s.cheer !== null) return;
      if (s.train.speed === 0 && (await face()) === 'go') {
        await button('#go-stop');
        if (once) await once();
        once = undefined;
      } else if (s.ask?.stopNow && (await face()) === 'stop') await button('#go-stop');
      await wait(0.25);
      waited += 0.25;
      assert.ok(waited < 180, `${label}: never finished: ${JSON.stringify(s.ask)}`);
    }
  };
  const cheerOver = async () => {
    for (let i = 0; (await state()).cheer !== null; i += 1) {
      assert.ok(i < 40, 'the cheer never ended');
      await wait(0.25);
    }
  };
  /** Two wishes, people and goods: the chosen one on the big ticket, the train dressed for it, the other small. */
  const twoCards = async (label) => {
    const small = await cards();
    assert.equal(small.length, 1, `${label}: ${small.length} small tickets`);
    let offered = [await chosen(), small[0]];
    // Beside a request to build the small ticket is the chosen wish; a press shows the other, another goes back.
    if (await play.evaluate(`!document.querySelector('#build-ask').hidden`)) {
      await pickOther();
      await wait(1);
      offered = [small[0], (await cards())[0]];
      await pickOther();
      await wait(1);
    }
    assert.deepEqual(offered.map((c) => c.load).sort(), ['Goods', 'People'], `${label}: they ask for the same: ${JSON.stringify([offered, (await state()).wish, await play.evaluate(`[document.querySelector('#build-ask').hidden, document.querySelector('#build-ask').textContent, document.querySelector('#wish-line').textContent]`)])}`);
    for (const card of offered) assert.ok(card.words.split(/\s+/).length <= 12, `too many words: ${card.words}`);
    const s = await state();
    assert.equal(s.train.kind, kindFor(offered[0].load), `${label}: not dressed for the chosen wish`);
    assert.ok(s.train.vehicles > 0, `${label}: no vehicles`);
    return offered;
  };

  await wait(1);
  // (a) from an empty table.
  await newLoop([[7, 2], [8, 7]]);
  assert.equal((await cards()).length, 0, 'two cards before the first finished wish');
  await finish('first wish');
  const firstWishAt = seconds;
  assert.ok(firstWishAt < 600, `first wish after ${firstWishAt} s`);
  await cheerOver();
  await wait(1);
  const offered = await twoCards('second offer');
  console.log(`small ticket ${Math.round(offered[1].width)}x${Math.round(offered[1].height)}`);
  const go = await box('#go-stop');
  const mine = await box('#build-mine');
  const engine = (await state()).train.screenBox;
  const train = { left: engine.x, top: engine.y, right: engine.x + engine.width, bottom: engine.y + engine.height };
  await play.shot('a-two-cards');
  for (const card of [offered[1]]) {
    assert.ok(go.width * go.height > card.width * card.height, `a card is bigger than GO: ${Math.round(card.width)}x${Math.round(card.height)} against ${Math.round(go.width)}x${Math.round(go.height)}`);
    assert.ok(!overlap(card, mine), 'a card covers Build');
    assert.ok(!overlap(card, train), 'a card covers the train');
  }

  const before = (await state()).train.kind;
  await pickOther();
  // The click has taken half a second of the roll-up.
  await play.shot('a-rolling-up');
  await wait(1);
  assert.notEqual((await state()).train.kind, before, 'the wagons did not change');
  assert.equal((await state()).train.kind, kindFor(offered[1].load));
  assert.equal((await cards())[0].load, offered[0].load, 'the two did not swap');
  assert.equal((await chosen()).load, offered[1].load, 'the small one did not move to the big ticket');
  assert.equal(await play.evaluate('document.activeElement === document.body'), true, 'a card kept the focus');
  const coupled = async (kind) => play.shot(kind === 'passenger' ? 'a-coaches' : 'a-goods-wagons');
  await coupled((await state()).train.kind);
  const firstKind = (await state()).wish.load;
  await finish('second card', async () => {
    assert.equal((await cards()).length, 0, 'the other wish can still be picked after GO');
    assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 0, 'the small ticket is still there after GO');
    await play.shot('a-after-go');
  });
  await cheerOver();
  await wait(1);
  // The other kind from the next offer.
  const next = await twoCards('third offer');
  const other = next.findIndex((card) => card.load !== offered[1].load);
  if (other === 1) await pickOther();
  await wait(1);
  assert.notEqual((await state()).wish.load, firstKind, 'not the other kind');
  await coupled((await state()).train.kind);
  await finish('the other kind');
  await cheerOver();

  // (b) both cards of one offer, the table put back in between.
  await play.refresh();
  await wait(1);
  const saved = await play.evaluate('JSON.stringify(Object.entries(localStorage))');
  const offers = [];
  for (const index of [0, 1]) {
    await play.evaluate(`(() => { localStorage.clear(); for (const [k, v] of ${saved}) localStorage.setItem(k, v); })()`);
    await play.reopen();
    await wait(1);
    offers.push((await twoCards(`card ${index + 1}`)).map((c) => c.words));
    if (index === 1) await pickOther();
    await wait(1);
    await finish(`card ${index + 1} of one offer`);
    await cheerOver();
  }
  assert.deepEqual(offers[1], offers[0], 'a reload offered something else');

  // (c) one station, one card.
  await newLoop([[7, 2]]);
  assert.equal((await state()).wish.kind, 'ride');
  assert.equal((await cards()).length, 0);
  assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 0, 'a second ticket with one station');
  await play.shot('c-one-station');

  // (d) stars already, nothing finished on this railway: the first card may lie behind the train.
  const piece = (col) => ({ id: `l-${col}`, kind: 'straight', col, row: 3, rotation: 0 });
  const station = (id, name, col) => ({ id, kind: 'station', name, pieceIds: [col, col + 1, col + 2].map((c) => `l-${c}`), side: 'S' });
  const layout = {
    version: 1,
    name: 'long line',
    board: { cols: 18, rows: 8 },
    pieces: Array.from({ length: 16 }, (_, i) => piece(i + 1)),
    scenery: [],
    // The train starts at the first station laid: the middle one.
    structures: [station('station-2', 'Oak Hill', 7), station('station-1', 'Mill Street', 1), station('station-3', 'Elm End', 13)],
  };
  const behind = new Set();
  for (const stars of [1, 2, 3, 4]) {
    const record = {
      version: 1,
      player: { stars, openId: 'railway-1', lastOwnId: 'railway-1' },
      railways: [{ id: 'railway-1', drawing: JSON.stringify({ format: 1, layout }), sound: true, lastRide: null, towns: {}, nextStation: 4 }],
    };
    await play.evaluate(`localStorage.setItem('model-trains.railways', ${JSON.stringify(JSON.stringify(record))})`);
    await play.reopen();
    await wait(1);
    assert.equal((await cards()).length, 1, `d, ${stars} stars: no choice`);
    const { to } = (await state()).wish;
    if (to === 'station-1') behind.add(stars);
    // Forward is east, the longer way from the middle station; Mill Street lies west.
    assert.equal((await state()).train.direction, to === 'station-1' ? 'reverse' : 'forward', `d, ${stars} stars: GO would drive away from ${to}`);
    await finish(`d, ${stars} stars, to ${to}`);
    await cheerOver();
  }
  assert.ok(behind.size > 0, 'no chosen wish lay behind the train');

  console.log(`${width}x${height}: first wish from an empty table at ${firstWishAt} s of game time; ${seconds} s in all`);
  console.log(`offers: ${offered.map((c) => c.words).join(' / ')} then ${next.map((c) => c.words).join(' / ')}`);
}
