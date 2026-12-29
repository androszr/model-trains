/**
 * A new railway built from an empty table with a real mouse and keys: the hand, the squares clear of every
 * panel, a loop, a station by one click, the station tag, trees and houses, Rub out and Undo, a stretch too
 * short, DRIVE and the train moving, then six railways and the replace question answered No. The read-out
 * is only used to find squares and to check what happened.
 */
import assert from 'node:assert/strict';
import { newRailway as pressNewRailway, strip } from './helpers.mjs';

const RECORD_KEY = 'model-trains.railways';

export default async function newRailway(play) {
  const stored = () => play.evaluate(`localStorage.getItem('${RECORD_KEY}')`);
  const railways = async () => JSON.parse(await stored()).railways;
  const shown = (selector) => play.evaluate(`(() => { const el = document.querySelector('${selector}'); return Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`);
  const message = () => play.evaluate(`document.querySelector('#build-message').textContent`);
  const row = (name) => strip(play, name);
  const at = async (col, line) => {
    const { x, y, covered } = await play.square(col, line);
    assert.equal(covered, false, `square ${col},${line} is covered`);
    return [x, y];
  };
  const click = async (col, line) => play.click(...(await at(col, line)));
  /** A drag through the middle of each square along the corners given, in order. */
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

  /** Every visible button of the row is inside the window and inside the row. */
  const nothingClipped = async (what) => {
    const clipped = await play.evaluate(`(() => {
      const bar = document.querySelector('#build-bar').getBoundingClientRect();
      return [...document.querySelectorAll('#build-bar button')].filter((b) => !b.closest('[hidden]')).filter((b) => {
        const box = b.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth + 0.5 || box.top < bar.top - 0.5 || box.bottom > innerHeight + 0.5;
      }).map((b) => b.textContent.trim());
    })()`);
    assert.deepEqual(clipped, [], `clipped buttons ${what}`);
  };
  const places = async () => (await play.state()).squares.map(({ x, y }) => [Math.round(x), Math.round(y)]);

  assert.equal((await stored()) === null ? 0 : (await railways()).length, 0, 'storage is not clear');
  await play.wait(1);
  await play.shot('driving-screen');

  // The browser refuses to save: building still opens, says so, and what was drawn is not swapped away.
  await play.evaluate(`window.keptSetItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('refused'); }; 0`);
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await play.state()).editing, true, 'no building when nothing can be saved');
  assert.deepEqual((await play.state()).board, { cols: 16, rows: 10 });
  assert.equal(await shown('#save-note'), true, 'nothing says it is not saved');
  await paint([3, 2], [9, 2]);
  await play.key('b');
  await play.wait(1);
  assert.equal((await play.state()).editing, false, 'the unsaved line cannot be driven');
  await pressNewRailway(play);
  assert.equal(await play.evaluate(`document.querySelector('#railways-question').textContent`), 'This one is not saved. Leave it anyway?');
  await play.shot('leave-unsaved');
  await play.button('#railways-no');
  assert.equal(await shown('#railways-ask'), false, 'No did not close the question');
  await play.button('#railways-back');
  assert.equal(await shown('#railways-screen'), false, 'My railways did not close');
  assert.equal((await play.state()).pieces.length, 7, 'New railway threw the unsaved railway away');
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await play.state()).editing, true, 'Build my railway did not open the unsaved railway');
  assert.equal((await play.state()).pieces.length, 7, 'Build my railway threw the unsaved railway away');
  await play.shot('not-saved');
  assert.equal((await railways()).length, 0, 'a refused write was kept');
  await play.evaluate(`Storage.prototype.setItem = window.keptSetItem; 0`);
  await play.reopen();
  await play.wait(1);

  await play.button('#build-mine');
  await play.wait(1);
  await play.shot('empty-table-with-hand');
  let state = await play.state();
  assert.equal(state.editing, true, 'the building screen did not open');
  assert.deepEqual(state.board, { cols: 16, rows: 10 });
  assert.equal(state.squares.length, 160);
  const covered = state.squares.filter((square) => square.covered).length;
  console.log(`${play.size.width}x${play.size.height} COVERED ${covered} of ${state.squares.length}`);
  assert.equal(covered, 0, 'something lies over the table');
  const { width, height } = play.size;
  for (const square of state.squares) assert.ok(square.x > 0 && square.x < width && square.y > 0 && square.y < height, 'a square is off the screen');
  assert.equal(await message(), 'Hold and drag to lay track.');
  await play.wait(5);
  assert.equal(await shown('#draw-hint'), false, 'the hand stayed');
  await play.shot('empty-table-squares');

  // A rectangle loop, closed back on its first square.
  await paint([3, 2], [12, 2], [12, 7], [3, 7], [3, 2]);
  state = await play.state();
  assert.equal(state.pieces.length, 28, 'the loop was not laid');
  assert.equal(state.pieces.filter((piece) => piece.kind === 'curve').length, 4, 'the loop is not four corners');
  await play.shot('loop-drawn');

  await row('station');
  assert.equal(await message(), 'Click here to build a station.');
  await play.shot('station-squares-lit');
  await click(7, 2);
  state = await play.state();
  assert.equal(state.stations.length, 1, 'no station was built');
  assert.equal(state.stations[0].name, 'Mill Street');
  assert.equal(state.stations[0].pieceIds.length, 5);
  assert.equal(await shown('#station-card'), true);
  await play.shot('station-card');
  state = await play.state();
  for (const piece of state.pieces) await at(piece.col, piece.row);
  const sideNow = async () => JSON.parse((await railways())[0].drawing).layout.structures[0].side;
  const side = await sideNow();
  await play.button('#station-card [data-card="flip"]');
  assert.notEqual(await sideNow(), side, 'Other side did nothing');
  await play.shot('station-other-side');

  await row('trees');
  await click(14, 8);
  await row('houses');
  await click(1, 8);
  const scenery = async () => JSON.parse((await railways())[0].drawing).layout.scenery.map((item) => item.kind).sort();
  assert.deepEqual(await scenery(), ['building', 'tree']);
  await play.shot('tree-and-house');

  await row('rub');
  await click(14, 8);
  assert.deepEqual(await scenery(), ['building'], 'Rub out left the tree');
  await row('undo');
  assert.deepEqual(await scenery(), ['building', 'tree'], 'Undo did not bring the tree back');
  await play.shot('rubbed-out-and-back');

  // A rub that goes out and comes back keeps what it rubbed.
  await paint([13, 8], [14, 8], [13, 8]);
  assert.deepEqual(await scenery(), ['building'], 'retracing brought the tree back');
  await row('undo');

  // T is refused while building, and 0 and 9 keep the whole table in view.
  await row('track');
  const overhead = await places();
  for (const name of ['t', '0', '9']) await play.key(name);
  await play.wait(2);
  assert.equal(await play.evaluate(`document.querySelector('#build-bar [data-row="track"]').getAttribute('aria-pressed')`), 'true', 'T switched to road');
  assert.deepEqual(await places(), overhead, '0 or 9 left the view of the table');

  // A smaller window: every square stays on the screen and no button is cut off.
  for (const [w, h] of [[960, 700], [800, 600]]) {
    await play.resize(w, h);
    for (const square of (await play.state()).squares) {
      assert.ok(square.x > 0 && square.x < w && square.y > 0 && square.y < h && !square.covered, `square ${square.col},${square.row} lost at ${w}x${h}`);
    }
    await nothingClipped(`at ${w}x${h}`);
    await row('more');
    await nothingClipped(`with More at ${w}x${h}`);
    await play.shot(`window-${w}`);
    await row('tools');
  }
  await play.resize(width, height);

  // A two-square straight elsewhere is too short for a station.
  await row('track');
  await paint([14, 1], [14, 2]);
  await row('station');
  await click(14, 1);
  assert.equal((await play.state()).stations.length, 1);
  assert.equal(await message(), 'Draw a longer straight here.');
  await play.shot('too-short');
  await row('undo');
  assert.equal((await play.state()).pieces.length, 28, 'the short straight stayed');

  assert.equal(await play.evaluate(`document.querySelector('#build-drive').dataset.ready`), 'glow', 'DRIVE does not glow');
  await play.shot('drive-glows');
  await play.button('#build-drive');
  await play.wait(1);
  state = await play.state();
  assert.equal(state.editing, false, 'DRIVE was refused');
  assert.equal(state.train.placed, true);
  const before = state.train.distance;
  await play.key('w');
  await play.key('w');
  await play.wait(3);
  const after = (await play.state()).train.distance;
  console.log(`train moved from ${before.toFixed(2)} to ${after.toFixed(2)}`);
  assert.notEqual(after, before, 'the train did not move');
  await play.shot('driving');
  await play.key('Space');

  // A reload comes back to the same railway.
  await play.reopen();
  await play.wait(1);
  assert.equal((await play.state()).pieces.length, 28, 'the railway was lost over a reload');

  // Five more tables, two squares on each, then New railway asks.
  for (let n = 2; n <= 6; n++) {
    if ((await play.state()).editing) {
      await row('more');
      await play.button('#build-more-new');
    } else await pressNewRailway(play);
    await play.wait(1);
    assert.equal((await railways()).length, n, `railway ${n} was not added`);
    await paint([2, 2], [3, 2]);
  }
  const six = await stored();
  await row('more');
  await play.button('#build-more-new');
  await play.wait(0.5);
  assert.equal(await shown('#railways-screen'), true, 'no question at six');
  await play.shot('replace-which');
  const entry = await play.evaluate(`(() => { const box = document.querySelector('#railways-list .railway-tile:nth-child(5) .railway-card').getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
  await play.doubleClick(...entry);
  assert.equal(await stored(), six, 'a double-click replaced a railway');
  assert.equal(await shown('#railways-ask'), true, 'the double-click did not pick');
  await play.shot('replace-sure');
  await play.button('#railways-no');
  await play.button('#railways-back');
  assert.equal(await shown('#railways-screen'), false);
  assert.equal(await stored(), six, 'No changed something');
  await play.shot('after-no');

  // A big table with track under a hill: Rub out keeps it, and the longest row still fits.
  const record = JSON.parse(six);
  const own = record.railways[0];
  const saved = JSON.parse(own.drawing);
  const under = saved.layout.pieces.filter((piece) => piece.row === 2 && piece.col >= 6 && piece.col <= 8);
  saved.layout.board = { cols: 20, rows: 12 };
  saved.layout.structures = [];
  saved.layout.hill = { id: 'hill-1', footprint: { col: 6, row: 1, cols: 3, rows: 3 }, height: 1.5, tunnel: { pieceIds: under.map((piece) => piece.id) } };
  own.drawing = JSON.stringify(saved);
  own.lastRide = null;
  record.player.openId = own.id;
  await play.evaluate(`localStorage.setItem('${RECORD_KEY}', ${JSON.stringify(JSON.stringify(record))})`);
  await play.reopen();
  await play.wait(1);
  if (!(await play.state()).editing) await play.button('#build-mine');
  await play.wait(1);
  await row('rub');
  const tunnel = await play.square(7, 2);
  await play.click(tunnel.x, tunnel.y);
  assert.equal((await play.state()).pieces.length, 28, 'Rub out lifted the track under the hill');
  await row('slope');
  for (const [w, h] of [[width, height], [1100, 700], [800, 600]]) {
    await play.resize(w, h);
    await nothingClipped(`on a big table with More and Slope at ${w}x${h}`);
    await play.shot(`big-table-${w}`);
  }
}
