/**
 * The daily visitor and "Welcome back", played with a real mouse only over several days: day one builds a
 * loop with a station and has no visitor; a day later the own railway is there, the card says welcome back
 * and an elephant is brought once; the same day and a day back bring none; five days on the pumpkin waits,
 * and waits again the next day. The read-out is only used to aim and to check. Only for the last scenes
 * (no station, the rocket, a red square, the ready-made railway) is the saved record written by hand.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

const RECORD_KEY = 'model-trains.railways';

export default async function visitor(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const line = () => text('#wish-line');
  const record = async () => JSON.parse(await play.evaluate(`localStorage.getItem('${RECORD_KEY}')`));
  const goStop = () => play.button('#go-stop');
  const face = () => play.evaluate(`document.querySelector('#go-stop').dataset.face`);
  const words = (said) => assert.ok(said.split(/\s+/).length <= 12, `too many words: ${said}`);
  const until = async (label, done, seconds = 240, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await line()})`);
      await play.wait(step);
    }
  };
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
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

  await play.wait(1);
  const dayOne = await play.evaluate(`new Date().getTime()`);
  /** The day `n` days after day one, as `play.reopen` takes it. */
  const day = async (n) => {
    const at = new Date(dayOne);
    at.setDate(at.getDate() + n);
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  };
  const reopen = async (n) => {
    await play.reopen({ date: await day(n) });
    await play.wait(1.5);
    return state();
  };

  // Day one: a loop and a station of one's own; no welcome and no visitor.
  assert.equal((await state()).stars, 0, 'storage is not clear');
  await newRailway(play);
  await play.wait(1);
  const points = [];
  for (const [c, r] of loop()) points.push(await square(c, r));
  await play.drag(points);
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 2)));
  assert.equal((await state()).stations.length, 1, 'no station was built');
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);
  const first = await state();
  assert.equal(first.editing, false, 'DRIVE was refused');
  assert.equal(first.visitor.due, null, 'a visitor on the first day');
  assert.doesNotMatch(await line(), /Welcome|elephant/);
  await play.shot('day-one');

  // A day later: the own railway, welcome back and an elephant.
  const later = await reopen(1);
  assert.deepEqual(later.pieces, first.pieces, 'not the railway as built');
  assert.ok((await record()).player.openId, 'not the own railway');
  assert.equal(later.editing, false);
  assert.equal(later.visitor.due, 'elephant');
  assert.equal(later.visitor.riding, 'elephant', 'the elephant is not on the train');
  assert.equal(later.visitor.to, later.stations[0].id);
  const welcome = await line();
  assert.match(welcome, /^Welcome back! An elephant wants to see .+\.$/);
  words(welcome);
  await play.shot('welcome-back');

  const before = later.stars;
  await goStop();
  await play.wait(0.5);
  assert.match(await line(), /elephant|STOP|flag/);
  assert.doesNotMatch(await line(), /Welcome/);
  await play.wait(2);
  await play.shot('elephant-riding');
  await until('delivered', async () => {
    const now = await state();
    if (now.cheer !== null) return true;
    if (now.train.speed === 0 && (await face()) === 'go') await goStop();
    else if (now.ask?.stopNow && (await face()) === 'stop') await goStop();
    return false;
  });
  assert.equal(await text('#cheer-line'), 'The elephant is here!');
  await play.wait(2.3);
  assert.equal((await state()).visitor.standing, 'elephant', 'the elephant is not at the station');
  await play.shot('elephant-arrived');
  await until('the cheer to end', async () => (await state()).cheer === null, 10);
  const done = await state();
  const won = done.stars;
  assert.ok(won > before && won - before <= 3, `stars ${before} -> ${won}`);
  assert.equal(done.visitor.due, null);
  assert.equal(done.visitor.standing, 'elephant');
  assert.equal((await record()).player.visitorsDelivered, 1);
  await play.shot('after-the-elephant');

  // The same day again: no welcome, no visitor, no second reward.
  const same = await reopen(1);
  assert.equal(same.visitor.due, null, 'a second visitor the same day');
  assert.equal(same.stars, won);
  assert.doesNotMatch(await line(), /Welcome|elephant|pumpkin/);

  // The clock a day back.
  const back = await reopen(0);
  assert.equal(back.visitor.due, null, 'a visitor with the clock set back');
  assert.equal(back.stars, won);
  assert.doesNotMatch(await line(), /Welcome|elephant|pumpkin/);

  // Five days after the delivery: nothing lost, and the next visitor.
  const five = await reopen(6);
  assert.deepEqual(five.pieces, first.pieces);
  assert.equal(five.stars, won);
  assert.equal(five.visitor.due, 'pumpkin');
  assert.match(await line(), /^Welcome back! A giant pumpkin wants to see .+\.$/);
  words(await line());
  await play.shot('pumpkin-waiting');

  // Not brought: it is still waiting the next day.
  const next = await reopen(7);
  assert.equal(next.visitor.due, 'pumpkin', 'the missed visitor did not come back');
  assert.equal(next.visitor.riding, 'pumpkin');
  assert.equal(next.stars, won);
  assert.equal((await record()).player.visitorsDelivered, 1);

  // Set-up only: the station taken out of the saved drawing, and then the count moved on to the rocket.
  const kept = await record();
  const write = (value) => play.evaluate(`localStorage.setItem('${RECORD_KEY}', ${JSON.stringify(JSON.stringify(value))})`);
  const bare = structuredClone(kept);
  const own = bare.railways.find((r) => r.id === bare.player.openId);
  const drawing = JSON.parse(own.drawing);
  delete drawing.layout.structures;
  own.drawing = JSON.stringify(drawing);
  await write(bare);
  await reopen(8);
  assert.equal(await line(), 'Welcome back! Build a station for the pumpkin.');
  await play.shot('no-station');

  kept.player.visitorsDelivered = 2;
  await write(kept);
  const rocket = await reopen(9);
  assert.equal(rocket.visitor.riding, 'rocket');
  words(await line());
  await play.shot('rocket-waiting');

  // A drawing with a red square opens in building mode: the welcome is on the building line.
  const red = structuredClone(kept);
  const mine = red.railways.find((r) => r.id === red.player.openId);
  const turned = JSON.parse(mine.drawing);
  const piece = turned.layout.pieces.find((p) => p.row === 7 && p.kind === 'straight');
  piece.rotation = (piece.rotation + 1) % 4;
  mine.drawing = JSON.stringify(turned);
  mine.sound = false;
  await write(red);
  assert.equal((await reopen(10)).editing, true, 'a red square did not open in building mode');
  assert.equal(await text('#build-message'), 'Welcome back! Press DRIVE to meet the rocket.');
  await play.shot('building-welcome');
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);
  assert.match(await line(), /^Take the rocket to .+!$/, 'the welcome was said twice');

  // The ready-made railway, once the player has a star: the visitor comes there too.
  const ready = structuredClone(kept);
  ready.player.openId = null;
  await write(ready);
  const shipped = await reopen(11);
  assert.equal(shipped.visitor.riding, 'rocket');
  assert.match(await line(), /^Welcome back! A rocket wants to see .+\.$/);
  words(await line());
  await play.shot('ready-made-visitor');

  // Before the first star the ready-made railway's first ride comes first: welcomed, and still told what to do.
  const starless = structuredClone(ready);
  starless.player.stars = 0;
  await write(starless);
  const unstarred = await reopen(12);
  assert.equal(unstarred.visitor.riding, null, 'the visitor replaced the first ride');
  assert.equal(await line(), 'Welcome back! Take 3 crates to the Goods Yard!');
  await play.shot('ready-made-first-ride');

  console.log(`${width}x${height}: ${won - before} stars for the elephant; "${welcome}"`);
}
