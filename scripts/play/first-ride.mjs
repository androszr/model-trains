/**
 * The first ride, played with a real mouse only. First the ready-made railway: the wish, the flag and the
 * loaded engine on screen at opening, STOP when it turns red, STOP three seconds late, going past and Back.
 * Then a railway of one's own: a loop with a station from an empty table and its wish finished, and a loop
 * with no station. The read-out is only used to find squares and to check what happened.
 */
import assert from 'node:assert/strict';
import { newRailway as pressNewRailway } from './helpers.mjs';

export default async function firstRide(play) {
  const { width, height } = play.size;
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const line = () => text('#wish-line');
  const state = () => play.state();
  const clock = () => play.evaluate('performance.now() / 1000');
  const now = () => play.evaluate(`document.querySelector('#go-stop').dataset.now ?? null`);
  const lines = [];

  /** "Build my railway" is on screen with nothing over it, no text says Missed, and the card is short. */
  const check = async (label) => {
    const said = await line();
    if (said !== lines.at(-1)) lines.push(said);
    assert.ok(said.split(/\s+/).length <= 12, `${label}: too many words: ${said}`);
    assert.ok(!(await play.text()).includes('Missed'), `${label}: the page says Missed`);
    const covered = await play.evaluate(`(() => {
      const button = document.querySelector('#build-mine');
      const box = button.getBoundingClientRect();
      if (!box.width) return 'not shown';
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) return 'off the window';
      for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.1, 0.5, 0.9]) {
        const at = document.elementFromPoint(box.left + box.width * fx, box.top + box.height * fy);
        if (!button.contains(at)) return 'covered by ' + (at?.id || at?.tagName);
      }
      return null;
    })()`);
    assert.equal(covered, null, `${label}: Build my railway is ${covered}`);
    return said;
  };
  const shot = async (name) => {
    await check(name);
    await play.shot(name);
  };
  /** A box from the read-out is wholly on screen and under no panel. */
  const inSight = async (box, what) => {
    assert.ok(box, `${what} is not on screen`);
    const hit = await play.evaluate(`(() => {
      const b = ${JSON.stringify(box)};
      if (b.x < 0 || b.y < 0 || b.x + b.width > innerWidth || b.y + b.height > innerHeight) return 'the window edge';
      for (const selector of ['#wish-card', '.wish-choice', '#prize-bar', '#throttle button']) {
        for (const el of document.querySelectorAll(selector)) {
          const p = el.getBoundingClientRect();
          if (p.width && b.x < p.right && p.left < b.x + b.width && b.y < p.bottom && p.top < b.y + b.height) return selector;
        }
      }
      return null;
    })()`);
    assert.equal(hit, null, `${what} is hidden by ${hit} (${JSON.stringify(box)})`);
  };
  /** Waits, a little at a time, until `done`; answers the game seconds it took. */
  const until = async (label, done, seconds = 120, step = 0.25) => {
    const from = await clock();
    for (;;) {
      await check(label);
      if (await done()) return (await clock()) - from;
      assert.ok((await clock()) - from < seconds, `${label}: never happened; lines: ${lines.join(' | ')}`);
      await play.wait(step);
    }
  };
  const red = async () => (await state()).ask?.stopNow === true;
  const delivered = async () => (await line()) === 'Delivered!';
  const goStop = () => play.button('#go-stop');
  const nextIs = () => play.evaluate(`document.querySelector('#build-mine').hasAttribute('data-next')`);

  // The first screen: the wish, the flag and the loaded engine.
  await play.wait(1);
  assert.equal(await check('opening'), 'Take 3 crates to the Goods Yard!');
  const opening = await state();
  await inSight(opening.flag, 'the flag at opening');
  await inSight(opening.train.screenBox, 'the train at opening');
  assert.equal(await nextIs(), false, 'Build my railway is lit during a wish');
  assert.equal(await play.evaluate(`document.querySelector('[data-action="notch-up"]').disabled`), true, 'Faster is not greyed');
  await shot('opening');

  // GO, STOP when it is red.
  const started = await clock();
  await goStop();
  assert.equal(await now(), 'false', 'STOP is red at once');
  await play.key('w');
  await play.wait(1);
  assert.ok((await state()).train.speed <= 0.81, 'the first ride went faster than GO');
  await shot('going');
  await until('to the tunnel', async () => (await state()).train.travelled >= 6);
  await shot('in-the-tunnel');
  await until('to red', red);
  assert.equal(await line(), 'Press STOP now!');
  assert.equal(await now(), 'true');
  await shot('stop-now');
  await goStop();
  await until('delivering', delivered, 20);
  const took = (await clock()) - started;
  assert.ok(took < 60, `GO then STOP took ${took} s`);
  await shot('delivered');
  await until('build your own', async () => (await line()) === 'Now build your own!', 10, 0.5);
  assert.equal(await nextIs(), true, 'Build my railway is not lit');
  await shot('build-your-own');

  // Drive on out of the picture, look round the building view and come back without a change: the wish is in sight again.
  await goStop();
  await play.wait(12);
  await play.key('b');
  await play.wait(1);
  assert.equal((await state()).editing, true, 'B did not open building');
  for (let i = 0; i < 3; i += 1) await play.wheel(width / 2, height / 3, -300);
  await play.wait(1);
  await play.button('#build-bar [data-row="drive"]');
  await play.wait(4);
  assert.equal(await check('back from building'), 'Take 3 crates to the Goods Yard!');
  const back = await state();
  await inSight(back.flag, 'the flag back from building');
  await inSight(back.train.screenBox, 'the train back from building');
  await shot('back-from-building');

  // STOP three seconds after it turns red.
  await play.reopen();
  await play.wait(1);
  await goStop();
  await until('to red again', red);
  await play.wait(3);
  await goStop();
  await until('delivering late', delivered, 20);
  await shot('delivered-late');

  // Let it pass, then Back.
  await play.reopen();
  await play.wait(1);
  await goStop();
  await until('going past', async () => (await line()) === 'Too far! Press Back.');
  await goStop();
  await play.wait(2);
  assert.equal(await line(), 'Too far! Press Back.');
  await shot('too-far');
  await play.button('[data-action="reverse"]');
  await until('backing to red', red);
  await shot('backing');
  await goStop();
  await until('delivering after Back', delivered, 20);
  await shot('delivered-after-back');

  // A railway of one's own, from an empty table.
  const at = async (col, row) => {
    const { x, y } = await play.square(col, row);
    return [x, y];
  };
  const loop = async () => {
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
  const newRailway = async () => {
    await pressNewRailway(play);
    await play.wait(1);
    const made = await state();
    assert.equal(made.editing, true, 'no building screen');
    assert.equal(made.pieces.length, 0, 'the new table is not empty');
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };

  const own = await clock();
  await newRailway();
  await loop();
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await at(7, 2)));
  const [station] = (await state()).stations;
  assert.ok(station, 'no station was built');
  await drive();
  const ride = `Mia at ${station.name} wants a ride round.`;
  assert.ok([ride, 'Take Mia all the way round!'].includes(await check('own wish')), `not a ride: ${await line()}`);
  const mine = await state();
  await inSight(mine.train.screenBox, 'the train on the own railway');
  await shot('own-wish');
  await goStop();
  // A ride: the train may first have to be stopped at the station to take its passenger.
  if (!mine.wish.aboard) {
    await until('pickup', red);
    await goStop();
    await until('aboard', async () => (await state()).wish.aboard, 20);
    await goStop();
  }
  await until('own red', red);
  await shot('own-stop-now');
  await goStop();
  await until('own delivery', delivered, 20);
  const ownTook = (await clock()) - own;
  assert.ok(ownTook < 600, `building and finishing a wish took ${ownTook} s`);
  await shot('own-delivered');
  await until('the next wish', async () => (await line()) === 'Take Gran all the way round!', 10, 0.5);
  await shot('own-next-wish');

  // A loop with no station says what to build.
  await newRailway();
  await loop();
  await drive();
  assert.equal(await check('no station'), 'Build a station to get a wish.');
  assert.equal(await nextIs(), true);
  assert.equal((await state()).flag, null, 'a flag with no station');
  await shot('no-station');

  console.log(`${width}x${height}: first ride ${took.toFixed(1)} s, own railway built and wish done ${ownTook.toFixed(1)} s`);
  console.log(`card lines: ${lines.join(' | ')}`);
}
