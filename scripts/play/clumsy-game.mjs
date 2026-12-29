/**
 * A clumsy game with a real mouse and keys: seeded actions from an empty table (at least half of them drags,
 * the rest station and tree clicks, rub-outs and Undo), DRIVE after every 20th and a reload after every 50th,
 * nothing lost. Then three set scenes: a loop beside a cut-off station line, a line ending against the side of
 * another, and DRIVE on an empty table. The read-out is only used to find squares and to check what happened.
 *
 * `fumble.mjs` and `fumble-long.mjs` play it at two lengths; the short one is the start of the long one.
 */
import assert from 'node:assert/strict';
import { strip } from './helpers.mjs';

const SEED = 20261224;
const NO_TRACK = 'Lay some track first.';

const sorted = (pieces) => pieces.map((p) => `${p.id} ${p.kind} ${p.col},${p.row}`).sort();

/** What the game's two halves do with their hands. */
function hands(play) {
  const message = () => play.evaluate(`document.querySelector('#build-message').textContent`);
  const row = (name) => strip(play, name);
  let squares = [];
  const at = (col, line) => {
    const found = squares.find((square) => square.col === col && square.row === line);
    return [found.x, found.y];
  };
  /** The squares through the corners given, dragged in one stroke. */
  const draw = async (...corners) => {
    const cells = [corners[0]];
    for (const [col, line] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== line) {
        c += Math.sign(col - c);
        r += Math.sign(line - r);
        cells.push([c, r]);
      }
    }
    await play.drag(cells.map(([c, r]) => at(c, r)));
  };
  const click = async (col, line) => play.click(...at(col, line));

  const build = async (byKey) => {
    if (!(await play.state()).editing) {
      if (byKey) await play.key('b');
      else await play.button('#build-mine');
      await play.wait(1);
    }
    const now = await play.state();
    assert.equal(now.editing, true, 'the building screen did not open');
    squares = now.squares;
  };
  /** Presses DRIVE; true when the train has the table, false when the table has no track. */
  const drive = async (byKey) => {
    const hadTrack = (await play.state()).pieces.length > 0;
    if (byKey) await play.key('b');
    else await row('drive');
    await play.wait(0.5);
    const first = await play.state();
    if (first.editing) {
      assert.equal(hadTrack, false, 'DRIVE was refused with track on the table');
      assert.equal(await message(), NO_TRACK);
      return false;
    }
    assert.equal(first.train.placed, true, 'no train');
    assert.equal(first.train.speed, 0, 'the train set off by itself');
    await play.button('#go-stop');
    let now = first;
    for (let waited = 0; waited < 30 && now.train.travelled - first.train.travelled < 5 && !now.train.atEnd; waited += 1) {
      await play.wait(1);
      now = await play.state();
    }
    assert.ok(now.train.travelled - first.train.travelled >= 5 || now.train.atEnd, `the train did not move: ${JSON.stringify(now.train)}`);
    return true;
  };
  const reload = async () => {
    const before = sorted((await play.state()).pieces);
    await play.reopen();
    await play.wait(1);
    assert.deepEqual(sorted((await play.state()).pieces), before, 'a piece was lost over a reload');
  };

  return { row, at, draw, click, build, drive, reload };
}

/** The seeded part: `actions` of them from an empty table. The same calls, however many are asked for. */
export async function clumsyActions(play, actions, hand = hands(play)) {
  const { row, at, click, build, drive, reload } = hand;
  let state32 = SEED;
  const random = () => {
    state32 = (state32 + 0x6d2b79f5) | 0;
    let t = Math.imul(state32 ^ (state32 >>> 15), 1 | state32);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (n) => Math.floor(random() * n);
  console.log(`fumble seed: ${SEED}`);
  const usable = (selector) => play.evaluate(`(() => { const el = document.querySelector('${selector}'); return Boolean(el) && !el.disabled && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`);

  await play.wait(1);
  await build(false);
  assert.equal((await play.state()).pieces.length, 0, 'the table is not empty');

  const walk = () => {
    const cells = [[pick(16), pick(10)]];
    for (let i = 3 + pick(7); i > 0; i -= 1) {
      const [dc, dr] = [[1, 0], [-1, 0], [0, 1], [0, -1]][pick(4)];
      // Carry straight on as often as not, as a child's hand does.
      for (let n = 1 + pick(3); n > 0; n -= 1) {
        const [x, y] = cells.at(-1);
        if (x + dc >= 0 && x + dc < 16 && y + dr >= 0 && y + dr < 10) cells.push([x + dc, y + dr]);
      }
    }
    return cells;
  };
  let drags = 0;
  let drives = 0;
  let mostPieces = 0;
  let tool = 'track';
  const choose = async (name) => {
    if (tool === name) return;
    await row(name);
    tool = name;
  };
  const stroke = async () => {
    await choose('track');
    const cells = walk();
    await play.drag(cells.map(([c, r]) => at(c, r)));
    drags += 1;
  };

  for (let action = 1; action <= actions; action += 1) {
    const kind = pick(20);
    if (kind < 12) await stroke();
    else if (kind < 14) {
      await choose('station');
      const { pieces } = await play.state();
      const piece = pieces[pick(Math.max(1, pieces.length))];
      await click(...(piece ? [piece.col, piece.row] : [pick(16), pick(10)]));
    } else if (kind < 16) {
      await choose('trees');
      await click(pick(16), pick(10));
    } else if (kind < 18) {
      await choose('rub');
      await click(pick(16), pick(10));
    } else if (await usable('#build-bar [data-row="undo"]')) await row('undo');
    else await stroke();

    if (action % 20 === 0) {
      mostPieces = Math.max(mostPieces, (await play.state()).pieces.length);
      drives += 1;
      const before = sorted((await play.state()).pieces);
      const drove = await drive(drives % 2 === 0);
      assert.deepEqual(sorted((await play.state()).pieces), before, 'DRIVE lost a piece');
      if (drives % 10 === 0) await play.shot(`drive-${drives}`);
      console.log(`action ${action}: ${before.length} pieces, DRIVE ${drove ? 'moved the train' : 'asked for track'}`);
      await build(drives % 3 === 0);
      tool = 'track';
      await row('track');
    }
    if (action % 50 === 0) {
      await reload();
      await build(false);
      tool = 'track';
      await row('track');
    }
  }
  return { drags, drives, mostPieces };
}

export async function clumsyGame(play, actions) {
  const hand = hands(play);
  const { row, draw, click, build, drive, reload } = hand;
  const { drags, drives, mostPieces } = await clumsyActions(play, actions, hand);
  console.log(`${play.size.width}x${play.size.height}: ${actions} actions, ${drags} drags, ${drives} drives, most pieces ${mostPieces}`);
  assert.ok(drags >= actions / 2, `only ${drags} drags`);
  assert.ok(mostPieces > 20, 'hardly anything was built');
  await play.shot(`after-${actions}`);

  const fresh = async () => {
    await play.evaluate(`localStorage.removeItem('model-trains.railways'); 0`);
    await play.reopen();
    await play.wait(1);
    await build(false);
    assert.equal((await play.state()).pieces.length, 0, 'the table is not empty');
  };

  // A loop, and beside it a line with a station that is not joined to it.
  await fresh();
  await draw([3, 1], [12, 1], [12, 4], [3, 4], [3, 1]);
  await draw([3, 7], [11, 7]);
  // One station each: the loop is the longer piece, so the line's station is the one left out.
  await row('station');
  await click(7, 1);
  await click(7, 7);
  const now = await play.state();
  assert.equal(now.stations.length, 2, 'a station is missing');
  const cutOff = now.stations[1].id;
  await row('track');
  await play.wait(0.5);
  assert.deepEqual((await play.state()).bubbles, [cutOff], 'no bubble while building');
  await play.shot('cut-off-building');
  const scene = sorted((await play.state()).pieces);
  assert.equal(await drive(false), true);
  await play.key('0');
  await play.wait(2);
  assert.deepEqual((await play.state()).bubbles, [cutOff], 'no bubble while driving');
  assert.deepEqual(sorted((await play.state()).pieces), scene, 'DRIVE lost the loose line');
  await play.shot('cut-off-driving');
  await reload();

  // A line ending against the side of another.
  await fresh();
  await draw([2, 3], [13, 3]);
  await draw([7, 8], [7, 4]);
  assert.equal((await play.state()).pieces.length, 17, 'the two lines were not laid as drawn');
  await play.shot('side-on-building');
  assert.equal(await drive(false), true);
  const start = (await play.state()).train.travelled;
  await play.wait(30);
  assert.ok((await play.state()).train.travelled - start > 10, 'the train did not come back from the end');
  await play.key('0');
  await play.wait(2);
  await play.shot('side-on-driving');

  // DRIVE on an empty table.
  await fresh();
  assert.equal(await drive(false), false);
  await play.shot('empty-table-drive');
}
