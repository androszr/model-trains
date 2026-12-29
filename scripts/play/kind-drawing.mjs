/**
 * Kind drawing with a real mouse from an empty table: a wobbly loop let go two squares short (a picture while the
 * button is still held, and one after), a line that stops far short, the stroke that finishes it, and Undo after a
 * line drawn through planted trees. The read-out is only used to find squares and to check what happened.
 */
import assert from 'node:assert/strict';
import { strip } from './helpers.mjs';

export default async function kindDrawing(play) {
  const message = () => play.evaluate(`document.querySelector('#build-message').textContent`);
  const row = (name) => strip(play, name);
  const at = async (col, line) => {
    const { x, y, covered } = await play.square(col, line);
    assert.equal(covered, false, `square ${col},${line} is covered`);
    return [x, y];
  };
  /** The squares through the corners given, in order. */
  const cellsThrough = (corners) => {
    const cells = [corners[0]];
    for (const [col, line] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== line) {
        c += Math.sign(col - c);
        r += Math.sign(line - r);
        cells.push([c, r]);
      }
    }
    return cells;
  };
  const pointsThrough = async (corners) => {
    const points = [];
    for (const [c, r] of cellsThrough(corners)) points.push(await at(c, r));
    return points;
  };
  const draw = async (...corners) => play.drag(await pointsThrough(corners));
  const rows = async () => (await play.state()).pieces;

  await play.wait(1);
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await play.state()).editing, true);
  assert.equal((await rows()).length, 0, 'the table is not empty');
  await play.shot('empty-table');

  // (a) A wobbly loop, let go two squares short of its start.
  const loop = await pointsThrough([[6, 2], [8, 2], [8, 1], [10, 1], [10, 2], [12, 2], [12, 7], [3, 7], [3, 2], [4, 2]]);
  await play.drag(loop, { hold: true });
  await play.shot('loop-held-before-release');
  await play.release(loop.at(-1));
  await play.wait(0.5);
  let pieces = await rows();
  assert.equal(pieces.length, 28, 'the loop did not come out as a closed rectangle');
  assert.ok(pieces.every((p) => p.row !== 1), 'the wobble was not straightened');
  assert.equal(pieces.filter((p) => p.kind === 'curve').length, 4);
  assert.equal(await message(), "It's a loop!");
  await play.shot('loop-released');

  // (b) A line that stops far short, on a clear table.
  await row('undo');
  assert.equal((await rows()).length, 0);
  await draw([3, 2], [12, 2], [12, 7], [9, 7]);
  assert.equal(await message(), 'Nearly! Join the two ends.');
  await play.shot('stops-far-short');

  // (c) The stroke that finishes it, begun on the loose end.
  await draw([9, 7], [3, 7], [3, 2]);
  assert.equal((await rows()).length, 28, 'the second stroke did not close the loop');
  assert.equal(await message(), "It's a loop!");
  await play.shot('finished-in-two');

  // (d) Trees, a line through them, and Undo.
  await row('undo');
  await row('undo');
  await row('trees');
  for (const col of [5, 7, 9]) await play.click(...(await at(col, 4)));
  const trees = async () => (await play.evaluate(`JSON.parse(JSON.parse(localStorage.getItem('model-trains.railways')).railways[0].drawing).layout.scenery.length`));
  assert.equal(await trees(), 3, 'the trees were not planted');
  await play.shot('trees-planted');
  await row('track');
  await draw([2, 4], [13, 4]);
  assert.equal(await trees(), 0, 'the trees stayed');
  assert.equal((await rows()).length, 12);
  await play.shot('line-through-trees');
  await row('undo');
  assert.equal(await trees(), 3, 'Undo did not bring the trees back');
  assert.equal((await rows()).length, 0, 'Undo left the line');
  await play.shot('undo-brings-them-back');
}
