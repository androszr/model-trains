/**
 * A game played with fingers only, on a phone held upright and on its side (the first of each in the list of
 * `small-screens.mjs` for the play's size): the ready-made ride with the whistle held, Ideas, More and a new
 * railway, a loop drawn, two fingers on the table, a station, a tree and Undo, DRIVE, and the phone turned
 * while driving and while building with nothing lost. The read-out is only used to aim and to check.
 */
import assert from 'node:assert/strict';
import { isPhone, onItsSide, SMALL } from './small-screens.mjs';

export default async function phone(play) {
  const list = SMALL[`${play.size.width}x${play.size.height}`] ?? SMALL['1280x720'];
  const upright = list.find((s) => isPhone(s) && !onItsSide(s));
  const side = list.find((s) => isPhone(s) && onItsSide(s));
  play.autoHooray = false;
  const state = () => play.state();
  const centre = (selector) =>
    play.evaluate(`(() => { const el = [...document.querySelectorAll('${selector}')].find((e) => e.getClientRects().length > 0); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  const tap = async (selector) => {
    const at = await centre(selector);
    assert.ok(at, `nothing to press: ${selector}`);
    await play.finger.tap(...at);
  };
  const shown = async (selector) => (await centre(selector)) !== null;
  const until = async (label, done, seconds = 60) => {
    for (let waited = 0; !(await done()); waited += 0.25) {
      assert.ok(waited < seconds, `${label}: never happened`);
      await play.wait(0.25);
    }
  };
  const speed = async () => (await state()).train.speed;
  /** STOP, and the train stands. */
  const stop = async () => {
    await tap('#go-stop');
    await until('standing', async () => (await speed()) === 0);
    await until('the cheer over', async () => (await state()).cheer === null, 20);
  };
  const go = async () => {
    await tap('#go-stop');
    await until('moving', async () => (await speed()) > 0, 10);
  };
  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const pieces = async () => (await state()).pieces.length;

  await play.screen(upright);
  await play.wait(2);
  await go();
  await tap('[data-action="notch-down"]');
  await tap('[data-action="notch-up"]');
  await play.evaluate(`(() => { window.__cancelled = 0; addEventListener('pointercancel', () => (window.__cancelled += 1), true); })()`);
  await play.finger.hold(...(await centre('[data-sound="whistle"]')), 1);
  assert.equal(await play.evaluate('window.__cancelled'), 0, 'holding the whistle was cancelled');
  assert.equal(await play.evaluate('String(getSelection())'), '', 'holding the whistle selected words');
  await stop();
  await play.shot('upright-driving');
  await tap('#ideas-toggle');
  await play.wait(0.5);
  assert.equal(await shown('#ideas-card'), true, 'no Ideas card');
  await play.shot('upright-ideas');
  await tap('#idea-close');
  assert.equal(await shown('#ideas-card'), false, 'the Ideas card stayed');

  await tap('#drive-more');
  await tap('#my-railways');
  await play.wait(0.5);
  await play.shot('upright-railways');
  await tap('#railways-list .railway-new');
  await play.wait(2);
  assert.equal((await state()).editing, true, 'no new table');
  assert.equal(await pieces(), 0);
  const cells = [[4, 2]];
  for (const [col, row] of [[11, 2], [11, 7], [4, 7], [4, 2]]) {
    let [c, r] = cells.at(-1);
    while (c !== col || r !== row) {
      c += Math.sign(col - c);
      r += Math.sign(row - r);
      cells.push([c, r]);
    }
  }
  const points = [];
  for (const cell of cells) points.push(await square(...cell));
  await play.finger.drag(points);
  const drawn = await pieces();
  assert.ok(drawn >= 20, `only ${drawn} pieces were drawn with a finger`);

  // Two fingers move apart, so the table comes closer, and Table shows it all again.
  const across = async () => Math.abs((await square(11, 2))[0] - (await square(4, 2))[0]);
  const whole = await across();
  const [x, y] = [upright.width / 2, (await square(8, 5))[1]];
  await play.finger.pinch([[x - 40, y], [x - 110, y]], [[x + 40, y], [x + 110, y]]);
  assert.notEqual(Math.round(await across()), Math.round(whole), 'two fingers did not move the view');
  assert.equal(await pieces(), drawn, 'two fingers drew on the table');
  await tap('#build-tools [data-row="table"]');
  await play.wait(1);
  assert.ok(Math.abs((await across()) - whole) < 2, 'Table did not show the whole table again');

  await tap('#build-tools [data-row="station"]');
  await play.finger.tap(...(await square(7, 2)));
  assert.equal((await state()).stations.length, 1, 'a finger built no station');
  await play.wait(3.5);
  await play.shot('upright-building');
  await tap('#build-tools [data-row="decorate"]');
  await play.wait(0.5);
  await play.finger.tap(...(await square(8, 5)));
  assert.equal(await play.evaluate(`document.querySelector('#build-tools [data-row="undo"]').disabled`), false);
  await tap('#build-tools [data-row="undo"]');
  await tap('#build-drive');
  await play.wait(2);
  assert.equal((await state()).editing, false, 'DRIVE was refused');
  // More stays as it was left until it is pressed again.
  await tap('#drive-more');
  assert.equal(await shown('#my-railways'), false, 'More did not close');
  await go();
  await stop();

  // Turned while driving: the same railway, and the pieces work.
  const kept = async () => ({ pieces: await pieces(), stations: (await state()).stations.length });
  const before = await kept();
  await play.screen(side);
  await play.wait(1);
  assert.deepEqual(await kept(), before, 'turning the phone lost something');
  await play.shot('side-driving');
  await go();
  await stop();
  await tap('#build-mine');
  await play.wait(2);
  assert.equal((await state()).editing, true, 'Build did not open');
  await play.shot('side-building');
  // Turned while building.
  await play.screen(upright);
  await play.wait(1);
  assert.equal((await state()).editing, true, 'turning the phone left the building screen');
  assert.deepEqual(await kept(), before, 'turning the phone lost something');
  await play.shot('upright-building-again');
  await tap('#build-drive');
  await play.wait(2);
  assert.equal((await state()).editing, false);
  await play.screen();
}
