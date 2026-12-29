/**
 * The driving bar, played with a real mouse only: a new railway with a loop and a station built from an empty
 * table, GO, STOP and Back, building and DRIVE again, a straight line the train goes up and down, then the
 * ready-made railway's card, Day / Night and Whole table. The read-out is only used to find squares and to
 * check what happened.
 */
import assert from 'node:assert/strict';
import { newRailway as pressNewRailway, strip } from './helpers.mjs';

export default async function drivingBar(play) {
  const { width, height } = play.size;
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const face = () => play.evaluate(`document.querySelector('#go-stop').dataset.face`);
  const train = async () => (await play.state()).train;
  const row = (name) => strip(play, name);
  const lines = new Set();

  /** The card has a short line, nothing overlaps or runs off the window, and every button word is whole. */
  const check = async (label) => {
    const line = await text('#wish-line');
    lines.add(line);
    assert.ok(line.length > 0, `${label}: the card is empty`);
    assert.ok(line.split(/\s+/).length <= 12, `${label}: too many words: ${line}`);
    const problems = await play.evaluate(`(() => {
      const shown = (el) => el.getClientRects().length > 0;
      const things = [...document.querySelectorAll('#throttle button, #prize-bar, #wish-card, .wish-choice')].filter(shown);
      const name = (el) => el.id || el.textContent.trim().split('\\n')[0];
      const boxes = things.map((el) => el.getBoundingClientRect());
      const out = [];
      for (let i = 0; i < things.length; i++) {
        const a = boxes[i];
        if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) out.push(name(things[i]) + ' runs off the window');
        if (things[i].scrollWidth > things[i].clientWidth + 1) out.push(name(things[i]) + ' is cut off');
        for (let j = i + 1; j < things.length; j++) {
          const b = boxes[j];
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(name(things[i]) + ' overlaps ' + name(things[j]));
        }
      }
      const area = (el) => { const b = el.getBoundingClientRect(); return b.width * b.height; };
      const big = document.querySelector('#go-stop');
      // Build is bigger than the other tiles when there is nothing to deliver, and still not GO.
      for (const other of things) if (other !== big && !other.hasAttribute('data-next') && other.tagName === 'BUTTON' && area(other) >= area(big)) out.push(name(other) + ' is as big as GO');
      return out;
    })()`);
    assert.deepEqual(problems, [], label);
    return line;
  };
  const shot = async (name) => {
    await check(name);
    await play.shot(name);
  };
  const trainClearOfBar = async (label) => {
    const box = (await train()).screenBox;
    assert.ok(box, `${label}: no train on screen`);
    const top = await play.evaluate(`document.querySelector('#throttle').getBoundingClientRect().top`);
    assert.ok(box.y + box.height <= top, `${label}: the train is behind the bar (${Math.round(box.y + box.height)} > ${Math.round(top)})`);
  };

  const newRailway = async () => {
    await pressNewRailway(play);
    await play.wait(1);
    const state = await play.state();
    assert.equal(state.editing, true, 'no building screen');
    assert.equal(state.pieces.length, 0, 'the new table is not empty');
  };
  const at = async (col, line) => {
    const { x, y } = await play.square(col, line);
    return [x, y];
  };
  const paint = async (...corners) => {
    const cells = [corners[0]];
    for (const [col, line] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== line) {
        c += Math.sign(col - c);
        r += Math.sign(line - r);
        cells.push([c, r]);
      }
    }
    const points = [];
    for (const [c, r] of cells) points.push(await at(c, r));
    await play.drag(points);
  };
  const drive = async () => {
    await row('drive');
    await play.wait(1);
    assert.equal((await play.state()).editing, false, 'DRIVE was refused');
  };
  const standing = async (label) => {
    const before = await train();
    await play.wait(5);
    const after = await train();
    assert.equal(after.speed, 0, `${label}: the train is moving`);
    assert.equal(after.travelled, before.travelled, `${label}: the train moved`);
    assert.equal(await face(), 'go', `${label}: the button is not GO`);
    assert.equal(await text('#go-stop .label'), 'GO');
  };
  const go = async () => {
    const before = (await train()).travelled;
    await play.button('#go-stop');
    await play.wait(3);
    assert.equal(await face(), 'stop', 'the button did not become STOP');
    assert.equal(await text('#go-stop .label'), 'STOP');
    assert.ok((await train()).travelled > before, 'GO did not move the train');
  };
  const stop = async () => {
    await play.button('#go-stop');
    await play.wait(3);
    assert.equal((await train()).speed, 0, 'STOP did not halt the train');
    assert.equal(await face(), 'go', 'the button did not become GO');
  };

  // A loop with a station, from an empty table.
  await play.wait(1);
  await newRailway();
  await paint([4, 2], [11, 2], [11, 7], [4, 7], [4, 2]);
  await row('station');
  await play.click(...(await at(7, 2)));
  assert.equal((await play.state()).stations.length, 1, 'no station was built');
  const station = (await play.state()).stations[0].name;

  // Trees dragged over the track: the message says which squares and why.
  await row('decorate');
  await paint([4, 4], [4, 6]);
  const refusal = await text('#build-message');
  assert.match(refusal, /^Red squares?: .+ in the way\.$/);
  await play.shot('loop-trees-refused');

  await drive();
  await standing('after DRIVE');
  await trainClearOfBar('after DRIVE');
  await shot('standing');
  await go();
  await shot('going');
  await stop();
  await shot('stopped');

  // GO, then STOP until the train stands beside the station.
  let arrived = false;
  for (let turn = 0; turn < 40 && !arrived; turn++) {
    await play.button('#go-stop');
    await play.wait(0.8);
    await check(`on the way ${turn}`);
    await play.button('#go-stop');
    await play.wait(2);
    arrived = (await check(`halt ${turn}`)) === 'Delivered!';
  }
  assert.ok(arrived, `the crates never reached ${station}: ${[...lines].join(' | ')}`);
  await shot('at-the-station');

  // Back, standing and then moving.
  const facing = (await train()).direction;
  await play.button('[data-action="reverse"]');
  await play.wait(3);
  assert.notEqual((await train()).direction, facing, 'Back did not turn the train round');
  assert.ok((await train()).speed !== 0, 'Back did not set the train off');
  await shot('backing');
  await play.button('[data-action="reverse"]');
  await play.wait(5);
  assert.equal((await train()).direction, facing, 'Back while moving did not turn the train round');
  await play.button('[data-action="notch-up"]');
  await play.button('[data-action="notch-down"]');
  await stop();

  // Building and DRIVE again, while it was going: it stands.
  await go();
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await play.state()).editing, true);
  await drive();
  await standing('after building again');
  await shot('after-building');

  // A straight line with a station: GO goes to the end and comes back.
  await newRailway();
  await paint([3, 4], [12, 4]);
  await row('station');
  await play.click(...(await at(7, 4)));
  assert.equal((await play.state()).stations.length, 1, 'no station on the line');
  await drive();
  await standing('the line');
  await play.button('#go-stop');
  const turns = [(await train()).direction];
  for (let second = 0; second < 40 && turns.length < 3; second++) {
    await play.wait(1);
    const { direction } = await train();
    if (direction !== turns.at(-1)) {
      turns.push(direction);
      await shot(`line-turn-${turns.length - 1}`);
    }
    // A ride to the end and back can finish at a buffer stop: the train then stays, and GO sends it on.
    if ((await face()) === 'go') {
      assert.equal(await check('on the line'), 'Delivered!', 'the button left STOP on the line');
      await play.button('#go-stop');
    }
    assert.equal(await face(), 'stop', 'the button left STOP on the line');
    await check('on the line');
  }
  assert.equal(turns.length, 3, `the train did not go to both ends: ${turns}`);
  await stop();

  // The ready-made railway: the card's line, Day / Night and Whole table.
  await play.button('#my-railways');
  await play.button('#railways-list .railway-card');
  await play.wait(1);
  assert.equal(await check('ready-made'), 'Take 3 crates to the Goods Yard!');
  await trainClearOfBar('ready-made');
  await shot('ready-made');
  assert.equal(await text('#time-of-day'), 'Day');
  await play.button('#time-of-day');
  await play.wait(4);
  assert.equal(await text('#time-of-day'), 'Night');
  await shot('night');
  await play.button('#time-of-day');
  await play.wait(4);
  assert.equal(await text('#time-of-day'), 'Day');
  const corner = await play.square(0, 0);
  await play.button('#reset-view');
  await play.wait(2);
  const moved = await play.square(0, 0);
  assert.ok(Math.hypot(moved.x - corner.x, moved.y - corner.y) > 20, 'Whole table did not move the view');
  await shot('whole-table');
  console.log(`${width}x${height} card lines: ${[...lines].join(' | ')}`);
}
