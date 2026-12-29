/**
 * My railways, played with a real mouse and keys: no menu on start, six railways made and switched between,
 * New at six answered No and then Yes, the card's last-ride button and Undo, the ready-made one, and a
 * reload a day later. The read-out and the stored record are only used to aim and to check.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

const RECORD_KEY = 'model-trains.railways';

export default async function myRailways(play) {
  const stored = () => play.evaluate(`localStorage.getItem('${RECORD_KEY}')`);
  const record = async () => JSON.parse(await stored());
  const drawings = async () => (await record()).railways.map((entry) => entry.drawing);
  const shown = (selector) => play.evaluate(`(() => { const el = document.querySelector('${selector}'); return Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`);
  const textOf = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const pieces = async () => (await play.state()).pieces.length;
  const row = (name) => play.button(`#build-bar [data-row="${name}"]`);
  const at = async (col, line) => {
    const { x, y, covered } = await play.square(col, line);
    assert.equal(covered, false, `square ${col},${line} is covered`);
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
  /** The More line is opened when the button is under it. */
  const underMore = async (selector) => {
    if (!(await shown(selector))) await row('more');
    await play.button(selector);
    await play.wait(1);
  };
  const openScreen = async () => {
    if ((await play.state()).editing) await underMore('#build-railways');
    else {
      await play.button('#my-railways');
      await play.wait(1);
    }
    assert.equal(await shown('#railways-screen'), true, 'the screen did not open');
  };
  /** Tile 1 is the ready-made one, tile `n + 1` Railway `n`, the last New railway. */
  const tile = (n) => `#railways-list .railway-tile:nth-child(${n})`;
  const open = async (n) => {
    await openScreen();
    await play.button(`${tile(n + 1)} .railway-card`);
    await play.wait(1);
    assert.equal(await shown('#railways-screen'), false, 'the screen stayed');
  };
  /** Every tile and the Back button lie inside the window, and nothing scrolls. */
  const allInside = async (count) => {
    const found = await play.evaluate(`(() => {
      const screen = document.querySelector('#railways-screen');
      const boxes = [...screen.querySelectorAll('.railway-tile, #railways-back')].map((el) => el.getBoundingClientRect());
      return {
        tiles: screen.querySelectorAll('.railway-tile').length,
        outside: boxes.filter((b) => b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5).length,
        scrolls: screen.scrollHeight > screen.clientHeight || screen.scrollWidth > screen.clientWidth,
      };
    })()`);
    assert.deepEqual(found, { tiles: count, outside: 0, scrolls: false });
  };

  await play.wait(1);
  assert.equal((await record())?.railways.length ?? 0, 0, 'storage is not clear');
  assert.equal(await shown('#railways-screen'), false, 'a menu stands on the first screen');
  await play.shot('first-screen');
  await openScreen();
  await allInside(2);
  await play.shot('none-of-my-own');
  await play.button('#railways-back');
  assert.equal(await shown('#railways-screen'), false);

  // Six railways, a line of a different length on each.
  await newRailway(play);
  await play.wait(1);
  for (let n = 1; n <= 6; n++) {
    if (n > 1) await underMore('#build-more-new');
    await paint([2, n], [3 + n, n]);
    assert.equal(await pieces(), 2 + n, `railway ${n} was not drawn`);
  }
  const six = await drawings();
  assert.equal(six.length, 6);
  await openScreen();
  await allInside(8);
  assert.equal(await textOf(`${tile(7)} .railway-mark`), 'Playing now');
  await play.shot('six-railways');
  // Keys do not reach the game behind the screen, and Escape closes it.
  await play.key('b');
  assert.equal((await play.state()).editing, true, 'B reached the game');
  await play.key('Escape');
  assert.equal(await shown('#railways-screen'), false, 'Escape did not close');

  await open(1);
  assert.equal(await pieces(), 3, 'the first railway changed');
  await open(3);
  assert.equal(await pieces(), 5, 'the third railway changed');
  assert.deepEqual(await drawings(), six, 'switching changed a drawing');

  // New at six: No changes nothing.
  await openScreen();
  await play.button(`${tile(8)} .railway-new`);
  await play.wait(1);
  assert.equal(await textOf('#railways-title'), 'Pick one to replace with a new one.');
  await allInside(7);
  await play.shot('which-to-replace');
  const before = await stored();
  await play.button(`${tile(3)} .railway-card`);
  await play.wait(1);
  assert.equal(await textOf('#railways-question'), 'Replace Railway 2 for good?');
  await play.shot('replace-sure');
  await play.button('#railways-no');
  assert.equal(await stored(), before, 'No changed something');
  await play.shot('after-no');

  // Yes empties that one only.
  await play.button(`${tile(3)} .railway-card`);
  await play.wait(1);
  await play.button('#railways-yes');
  await play.wait(1);
  const after = await drawings();
  assert.equal(after.length, 6);
  after.forEach((drawing, i) => {
    if (i === 1) assert.equal(JSON.parse(drawing).layout.pieces.length, 0, 'the new one is not empty');
    else assert.equal(drawing, six[i], `railway ${i + 1} changed`);
  });
  assert.equal((await play.state()).editing, true);
  assert.equal(await pieces(), 0);

  // A loop with a station, driven, then one more stretch: the card's button goes back and Undo returns.
  await paint([3, 2], [12, 2], [12, 7], [3, 7], [3, 2]);
  await row('station');
  await play.click(...(await at(7, 2)));
  assert.equal((await play.state()).stations.length, 1, 'no station was built');
  await play.button('#build-drive');
  await play.wait(1);
  assert.equal((await play.state()).editing, false, 'DRIVE was refused');
  await play.button('#build-mine');
  await play.wait(1);
  await paint([14, 1], [14, 3]);
  assert.equal(await pieces(), 31);
  await openScreen();
  assert.equal(await textOf(`${tile(3)} .railway-ride`), 'Go back to my last ride');
  await allInside(8);
  await play.shot('with-last-ride-button');
  await play.button(`${tile(3)} .railway-ride`);
  await play.wait(1);
  assert.equal(await pieces(), 28, 'the last ride did not come back');
  await play.shot('back-to-last-ride');
  await row('undo');
  assert.equal(await pieces(), 31, 'Undo did not bring the newer drawing back');
  await play.shot('after-undo');

  await open(0);
  assert.ok((await pieces()) > 100, 'the ready-made railway did not open');
  await openScreen();
  assert.equal(await textOf(`${tile(1)} .railway-mark`), 'Playing now');
  await play.shot('ready-made-playing');
  await play.button('#railways-back');
  await open(4);
  assert.equal(await pieces(), 6);

  // A day later: the railway played last, and no menu.
  await play.reopen({ date: '2026-12-26' });
  await play.wait(1);
  assert.equal(await shown('#railways-screen'), false, 'a menu stands in the way');
  assert.equal(await pieces(), 6, 'another railway opened');
  assert.equal((await record()).player.openId, 'railway-4');
  await play.shot('a-day-later');

  // Another tab replaced the railway on this table and six are kept: a change here has nowhere to go, and
  // DRIVE must not make the game forget that. Leaving asks first, and No keeps the drawing.
  await play.button('#build-mine');
  await play.wait(1);
  await play.evaluate(`(() => {
    const kept = JSON.parse(localStorage.getItem('${RECORD_KEY}'));
    kept.railways.find((entry) => entry.id === 'railway-4').id = 'railway-99';
    localStorage.setItem('${RECORD_KEY}', JSON.stringify(kept));
  })()`);
  await paint([2, 8], [6, 8]);
  const drawn = await pieces();
  await play.button('#build-drive');
  await play.wait(1);
  assert.equal((await play.state()).editing, false, 'DRIVE was refused');
  await openScreen();
  await play.button(`${tile(2)} .railway-card`);
  assert.equal(await textOf('#railways-question'), 'This one is not saved. Leave it anyway?');
  await play.shot('leave-after-other-tab');
  await play.button('#railways-no');
  await play.button('#railways-back');
  assert.equal(await pieces(), drawn, 'the unsaved drawing was lost');
}
