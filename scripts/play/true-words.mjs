/**
 * The card and the lines say what is true now, played with a real mouse only. Three times from an empty
 * table: a loop, the Station tool with "Click here" on a lit square, a click on those words, DRIVE, the
 * passenger picked up and the ride finished with the big button, reading the card every moment after each
 * STOP. The second run presses STOP late in the red window at the pickup. A second station on the first
 * railway then has to be explained. The read-out is only used to find squares and to check what happened.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

export default async function trueWords(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const clock = () => play.evaluate('performance.now() / 1000');
  const face = () => play.evaluate(`document.querySelector('#go-stop').dataset.face`);
  const goStop = () => play.button('#go-stop');
  const here = () =>
    play.evaluate(`(() => {
      const el = document.querySelector('.station-bubble.build-here');
      if (!el) return null;
      const box = el.getBoundingClientRect();
      return { text: el.textContent, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
  const lines = [];
  const check = async () => {
    const said = await text('#wish-line');
    if (said !== lines.at(-1)) lines.push(said);
    assert.ok(said.split(/\s+/).length <= 12, `too many words: ${said}`);
    return said;
  };
  const at = async (col, row) => {
    const { x, y } = await play.square(col, row);
    return [x, y];
  };
  // The train starts where the drawing was begun: from the top corner it stands at the station "Click
  // here" builds, from the bottom one it has to drive round to the passenger.
  const paintLoop = async (fromBottom) => {
    const corners = fromBottom ? [[4, 7], [11, 7], [11, 2], [4, 2], [4, 7]] : [[4, 2], [11, 2], [11, 7], [4, 7], [4, 2]];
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
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };

  let presses = 0;
  let stoppingShot = false;
  /** Presses STOP and reads the card until the train stands: it never asks again, nor looks ignored. */
  const pressStop = async (waiting) => {
    await goStop();
    presses += 1;
    for (let i = 0; ; i += 1) {
      await play.wait(0.1);
      const said = await check();
      assert.notEqual(said, 'Press STOP now!', 'asked for STOP after STOP');
      assert.notEqual(said, waiting, 'the STOP looked ignored');
      if (!stoppingShot && said === 'Stopping… hold on.') {
        stoppingShot = true;
        await play.shot('c-stopping');
      }
      const s = await state();
      if (s.train.speed === 0 || s.cheer !== null) return;
      assert.ok(i < 200, 'the train never stopped');
    }
  };
  /** GO when standing, STOP when asked, until `done`. */
  const playUntil = async (done, waiting, label) => {
    const from = await clock();
    for (;;) {
      const s = await state();
      if (done(s)) return;
      await check();
      if (s.train.speed === 0 && (await face()) === 'go') await goStop();
      else if (s.ask?.stopNow && (await face()) === 'stop') await pressStop(waiting);
      await play.wait(0.25);
      assert.ok((await clock()) - from < 300, `${label}: never got there; lines: ${lines.join(' | ')}`);
    }
  };
  /** Lets the red window go by once to time it, then presses STOP near its end the next time round. */
  const lateStop = async (waiting) => {
    const until = async (wanted) => {
      for (let i = 0; (await state()).ask.stopNow !== wanted; i += 1) {
        assert.ok(i < 900, `the red window never ${wanted ? 'came' : 'closed'}`);
        await play.wait(0.1);
      }
      return clock();
    };
    await goStop();
    const opened = await until(true);
    const open = (await until(false)) - opened;
    const again = await until(true);
    while ((await clock()) - again < open - 0.4) await play.wait(0.1);
    assert.equal((await state()).ask.stopNow, true, 'not late in the window');
    await pressStop(waiting);
    await play.wait(0.5);
    assert.equal((await state()).wish.aboard, true, `a late STOP left the passenger behind: ${await check()}`);
    return open;
  };

  const run = async (number) => {
    const from = await clock();
    // My railways opens only while the train stands.
    if ((await face()) === 'stop') await goStop();
    for (let i = 0; (await state()).train.speed !== 0; i += 1) {
      assert.ok(i < 100, 'the train never stood');
      await play.wait(0.25);
    }
    await newRailway(play);
    await play.wait(1);
    assert.equal((await state()).pieces.length, 0, 'the new table is not empty');
    await paintLoop(number > 1);
    await play.button('#build-bar [data-row="station"]');
    await play.wait(0.5);
    assert.equal(await text('#build-message'), 'Click here to build a station.');
    const spot = await here();
    assert.equal(spot?.text, 'Click here', 'no "Click here" on the table');
    if (number === 1) await play.shot('a-here');
    await play.click(spot.x, spot.y);
    await play.wait(0.5);
    assert.equal((await state()).stations.length, 1, 'clicking the words built no station');
    assert.equal(await here(), null, '"Click here" stayed');
    assert.notEqual(await text('#build-message'), 'Click here to build a station.');
    if (number === 1) await play.shot('b-built');
    const built = (await state()).stations[0];
    await drive();
    const waiting = await check();
    const aboard = (await state()).wish.aboard;
    let late = null;
    if (!aboard) {
      if (number === 2) late = await lateStop(waiting);
      else await playUntil((s) => s.wish?.aboard === true, waiting, `run ${number} pickup`);
    }
    await playUntil((s) => s.cheer !== null, waiting, `run ${number} ride`);
    const took = (await clock()) - from;
    assert.ok(took < 600, `run ${number}: ${took} s`);
    for (let i = 0; (await state()).cheer !== null; i += 1) {
      assert.ok(i < 40, 'the cheer never ended');
      await play.wait(0.25);
    }
    return { took, waiting, aboard, late, station: built };
  };

  /** A second station turns the ride into a journey, and the card says why until the train sets off. */
  const secondStation = async () => {
    await play.button('#build-mine');
    await play.wait(1);
    await play.button('#build-bar [data-row="station"]');
    await play.wait(0.5);
    assert.equal(await here(), null, '"Click here" with a station standing');
    assert.equal(await text('#build-message'), '');
    // The side of the loop the first station is not on.
    let added = false;
    for (const row of [2, 7]) {
      await play.click(...(await at(7, row)));
      await play.wait(0.5);
      added = (await state()).stations.length === 2;
      if (added) break;
    }
    assert.ok(added, 'no second station');
    await drive();
    const said = await check();
    assert.match(said, /^New station! /, 'the change was not explained');
    await play.wait(3);
    assert.equal(await check(), said, 'the reason did not stay');
    await play.shot('d-changed');
    await goStop();
    await play.wait(0.5);
    assert.doesNotMatch(await check(), /^New station! /, 'the reason stayed after GO');
    return said;
  };

  await play.wait(1);
  const runs = [];
  let changed = '';
  for (let number = 1; number <= 3; number += 1) {
    runs.push(await run(number));
    if (number === 1) changed = await secondStation();
  }
  assert.ok(runs.some((r) => !r.aboard), 'no run had a passenger to stop for');
  assert.ok(runs[1].late !== null, 'the late STOP was not tried');
  assert.ok(stoppingShot, 'never read "Stopping… hold on."');

  console.log(`${width}x${height}: loop, station and ride in ${runs.map((r) => `${r.took.toFixed(1)} s`).join(', ')}; ${presses} STOP presses; late STOP in a ${runs[1].late.toFixed(1)} s window`);
  console.log(`after a second station: "${changed}"`);
  console.log(`card lines: ${lines.join(' | ')}`);
}
