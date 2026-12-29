/**
 * Two-way junctions, the box under the mouse, and track that replaces trees, played with real mouse and key
 * input from an empty table. The read-out is only used to find squares and to check what happened.
 */
import assert from 'node:assert/strict';

const RECORD_KEY = 'model-trains.railways';
const WIDE = 13;
const DEEP = 7;

/** The north-west square of a `WIDE` x `DEEP` patch with nothing over it, nearest the middle of the table. */
function patch(state) {
  const open = new Set(state.squares.filter((square) => !square.covered).map((square) => `${square.col},${square.row}`));
  const fits = [];
  for (let row = 0; row + DEEP <= state.board.rows; row++) {
    for (let col = 0; col + WIDE <= state.board.cols; col++) {
      let free = true;
      for (let dc = 0; dc < WIDE; dc++) for (let dr = 0; dr < DEEP; dr++) if (!open.has(`${col + dc},${row + dr}`)) free = false;
      if (free) fits.push({ col, row });
    }
  }
  const far = ({ col, row }) => Math.hypot(col + WIDE / 2 - state.board.cols / 2, row + DEEP / 2 - state.board.rows / 2);
  assert.ok(fits.length > 0, 'no clear patch of table is in view');
  return fits.sort((a, b) => far(a) - far(b))[0];
}

export default async function finishedBranch(play) {
  // The profile is new, so storage starts with no railway: only the day of play is written.
  assert.equal(await play.evaluate(`JSON.parse(localStorage.getItem('${RECORD_KEY}'))?.railways.length ?? 0`), 0);
  // The game opens close on the train; this is played on the whole table.
  await play.key('0');
  await play.wait(1);
  // Clear board and the tools this script needs are off the building screen: they are pressed where they are kept.
  const press = (selector) => play.evaluate(`document.querySelector('${selector}').click()`);
  const pick = (tool) => press(`[data-tool="${tool}"]`);
  await play.key('b');
  await press('#edit-clear');
  await press('#edit-confirm [data-confirm="yes"]');
  const bare = await play.state();
  assert.equal(bare.pieces.length, 0, 'the table was not cleared');
  const corner = patch(bare);
  const at = async (col, row) => {
    const { x, y } = await play.square(corner.col + col, corner.row + row);
    return [x, y];
  };
  /** A drag through the middle of each square from one end to the other, along a row or a column. */
  const paint = async (from, to) => {
    const length = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
    const points = [];
    for (let i = 0; i <= length; i++) points.push(await at(from[0] + Math.sign(to[0] - from[0]) * i, from[1] + Math.sign(to[1] - from[1]) * i));
    await play.drag(points);
  };
  const hover = async (col, row) => play.move(...(await at(col, row)));
  const click = async (col, row) => play.click(...(await at(col, row)));
  const pieces = async () => (await play.state()).pieces;
  const tag = () => play.evaluate(`(() => { const t = document.querySelector('#edit-hover-tag'); return t && !t.hidden ? t.textContent : null; })()`);
  const noQuestion = async () => assert.equal(await play.evaluate(`[...document.querySelectorAll('[role="alertdialog"]')].filter((box) => box.offsetParent !== null).length`), 0, 'a question box is open');

  // A long straight, then a branch square-on into its middle.
  await play.key('p');
  await paint([0, 1], [12, 1]);
  assert.equal((await pieces()).length, 13, 'the long straight was not laid');
  await play.shot('long-straight');
  await paint([4, 4], [4, 1]);
  const joined = await pieces();
  assert.equal(joined.filter((piece) => piece.kind.startsWith('turnout')).length, 3, 'the junction is not two-way');
  assert.equal(joined.filter((piece) => piece.kind === 'curve').length, 1, 'the junction has no joining curve');
  await play.shot('two-way-junction');

  // A house, then the box under the mouse: green over track with Remove, red over the house with Straight.
  await pick('building');
  await click(1, 3);
  await pick('remove');
  await hover(9, 1);
  assert.equal(await tag(), null, 'Remove over track was refused');
  await play.shot('hover-remove-over-track');
  await pick('straight');
  await hover(1, 3);
  assert.equal(await tag(), "That can't go there.", 'Straight over a house gave no reason');
  await play.shot('hover-straight-over-house');

  // Trees: three in the way of a line, and one for a single Straight tap.
  await pick('tree');
  for (const col of [6, 7, 8]) await click(col, 4);
  await click(11, 5);
  await play.shot('trees-planted');
  await pick('straight');
  await hover(11, 5);
  assert.equal(await tag(), null, 'Straight over a tree was refused');
  await play.shot('hover-straight-over-tree');
  const beforeTap = (await pieces()).length;
  await click(11, 5);
  assert.equal((await pieces()).length, beforeTap + 1, 'the tap did not build over the tree');
  await noQuestion();
  await play.shot('tap-replaced-tree');
  await play.button('[data-row="undo"]');
  assert.equal((await pieces()).length, beforeTap, 'Undo did not take the tapped piece back');

  // A line painted from the end of the branch through the trees.
  await play.key('p');
  await paint([4, 4], [11, 4]);
  await noQuestion();
  const through = await pieces();
  assert.equal(through.length, beforeTap + 7, 'the line through the trees was not laid whole');
  await play.shot('line-through-trees');
  await play.button('[data-row="undo"]');
  assert.equal((await pieces()).length, beforeTap, 'one Undo did not take the line back');
  await play.shot('after-undo-trees-back');
  await play.button('[data-row="redo"]');
  assert.equal((await pieces()).length, through.length, 'Redo did not lay the line again');
  await play.shot('after-redo');

  // DRIVE saves; the train then drives.
  await play.button('#build-drive');
  assert.equal((await play.state()).editing, false, 'Done editing was refused');
  const record = JSON.parse(await play.evaluate(`localStorage.getItem('${RECORD_KEY}')`));
  const saved = JSON.parse(record.railways[0].drawing).layout;
  assert.equal(saved.pieces.length, through.length, 'a piece was lost on saving');
  assert.equal(saved.scenery.filter((item) => item.kind === 'tree').length, 1, 'only the tree off the line should be left');
  assert.equal(saved.scenery.filter((item) => item.kind === 'building').length, 1, 'the house is gone');
  await play.shot('done-editing');
  const before = (await play.state()).train;
  assert.equal(before.placed, true, 'the train has nowhere to stand');
  await play.key('w');
  await play.key('w');
  await play.wait(3);
  const after = (await play.state()).train;
  assert.notEqual(after.distance, before.distance, 'the train did not move');
  await play.shot('driving');
}
