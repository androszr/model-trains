/** Real input moves the game, the clock holds still, a real drag lays track, storage and date work. */
import assert from 'node:assert/strict';

/** Where the first square is drawn: it moves when the view does. */
async function drawn(play) {
  const corner = await play.square(0, 0);
  return [corner.x, corner.y];
}

const apart = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));

/** Runs of three free, uncovered squares in a row with a free square all round, nearest the middle first. */
function freeLines(state) {
  const taken = new Set(state.pieces.map((piece) => `${piece.col},${piece.row}`));
  const squares = new Map(state.squares.map((square) => [`${square.col},${square.row}`, square]));
  const lines = [];
  for (const square of state.squares) {
    const line = [0, 1, 2].map((step) => squares.get(`${square.col + step},${square.row}`));
    if (line.some((one) => !one || one.covered)) continue;
    let free = true;
    for (let col = square.col - 1; col <= square.col + 3; col++)
      for (let row = square.row - 1; row <= square.row + 1; row++) if (taken.has(`${col},${row}`)) free = false;
    if (free) lines.push(line);
  }
  const far = ([, middle]) => Math.hypot(middle.col - state.board.cols / 2, middle.row - state.board.rows / 2);
  return lines.sort((a, b) => far(a) - far(b));
}

export default async function smoke(play) {
  // (a) Real keys start the train, and it holds still between actions.
  const before = (await play.state()).train.distance;
  await play.key('w');
  await play.key('w');
  await play.wait(2);
  const moving = (await play.state()).train;
  assert.notEqual(moving.distance, before, 'the train did not move');
  assert.ok(moving.speed > 0, 'the train has no speed');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  assert.equal((await play.state()).train.distance, moving.distance, 'the train moved while nothing was being done');
  await play.shot('train-running');
  await play.key('Space');

  // (b) A moved view is not brought back: closing and opening again starts from the opening view.
  // Driving moved the view along with the train, so the opening view is taken from a fresh start.
  await play.reopen();
  await play.wait(1);
  const opened = await drawn(play);
  const { width, height } = play.size;
  await play.drag([
    [width / 2, height / 2],
    [width / 2 + 90, height / 2 + 50],
  ]);
  await play.wait(2);
  assert.ok(apart(opened, await drawn(play)) > 20, 'the drag did not move the view');
  await play.reopen();
  await play.wait(1);
  assert.ok(apart(opened, await drawn(play)) < 1, 'the game did not open on the opening view again');

  // (c) is played on the whole table: 0 is Focus board.
  await play.key('0');
  await play.wait(1);

  // (c) B, an empty table, then a real drag across three free squares. Clear board is off screen, so it is pressed by hand.
  const press = (selector) => play.evaluate(`document.querySelector('${selector}').click()`);
  await play.key('b');
  assert.equal((await play.state()).editing, true, 'the editor did not open');
  await press('#edit-clear');
  await press('#edit-confirm [data-confirm="yes"]');
  const bare = await play.state();
  assert.equal(bare.pieces.length, 0, 'the table was not cleared');
  const line = freeLines(bare)[0];
  assert.ok(line, 'no three free squares are in view');
  await play.drag([
    [line[0].x, line[0].y],
    [line[2].x, line[2].y],
  ]);
  assert.equal((await play.state()).pieces.length, 3, 'the drag did not lay track');
  // B again is DRIVE: the row goes away, so the picture shows what was laid.
  await play.key('b');
  const done = await play.state();
  assert.equal(done.editing, false, 'the editor did not close');
  assert.equal(done.pieces.length, 3, 'the laid track was not kept');
  for (const { col, row } of line) assert.equal((await play.square(col, row)).covered, false, 'the laid track is hidden');
  await play.shot('track-laid');

  // (d) A later day.
  await play.reopen({ date: '2027-01-02' });
  const day = await play.evaluate(`(() => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()]; })()`);
  assert.deepEqual(day, [2027, 1, 2]);
  await play.shot('a-later-day');
}
