/**
 * Screen-straight rectangles with a real mouse on an empty table: each upright side keeps one screen x, so the
 * slanted view carries it over a column of squares, and the hand shakes a few pixels. Also Undo, a rectangle
 * begun in the middle of a side, and a step drawn on purpose. The read-out is only used to find squares and
 * to check what happened.
 */
import assert from 'node:assert/strict';

const SHAKE = [3, -3, 2, -2, 3, -1];

export default async function neatRectangles(play) {
  const message = () => play.evaluate(`document.querySelector('#build-message').textContent`);
  const pieces = async () => (await play.state()).pieces;
  const undo = () => play.button('#build-bar [data-row="undo"]');
  const at = async (col, row) => {
    const { x, y, covered } = await play.square(col, row);
    assert.equal(covered, false, `square ${col},${row} is covered`);
    return [x, y];
  };
  /** The corners, with four shaken waypoints in between each two. */
  const sweep = (corners) => {
    const points = [corners[0]];
    let n = 0;
    for (let i = 1; i < corners.length; i++) {
      const [ax, ay] = corners[i - 1];
      const [bx, by] = corners[i];
      const across = Math.abs(bx - ax) > Math.abs(by - ay);
      for (let k = 1; k <= 4; k++) {
        const shake = SHAKE[n++ % SHAKE.length];
        points.push([ax + ((bx - ax) * k) / 5 + (across ? 0 : shake), ay + ((by - ay) * k) / 5 + (across ? shake : 0)]);
      }
      points.push(corners[i]);
    }
    return points;
  };
  /** Four curves, every other piece on one of the four sides, and no loose end. */
  const assertRectangle = async (what) => {
    const laid = await pieces();
    const cols = laid.map((p) => p.col);
    const rows = laid.map((p) => p.row);
    const [west, east, north, south] = [Math.min(...cols), Math.max(...cols), Math.min(...rows), Math.max(...rows)];
    assert.equal(laid.filter((p) => p.kind === 'curve').length, 4, `${what}: not four corners`);
    assert.ok(laid.every((p) => p.col === west || p.col === east || p.row === north || p.row === south), `${what}: a side has a kink`);
    assert.equal(laid.length, 2 * (east - west) + 2 * (south - north), `${what}: a side has a gap`);
    assert.ok(east - west >= 8 && south - north >= 4, `${what}: not the rectangle drawn`);
    assert.equal(await message(), "It's a loop!", what);
  };

  await play.wait(1);
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await play.state()).editing, true);
  assert.equal((await pieces()).length, 0, 'the table is not empty');

  // Straight on the screen: each upright side keeps one screen x. It starts a little inside its top square, as a
  // hand does, so the slant carries it over the next column line on the way down.
  const [topLeft, top] = await at(2, 1);
  const [beside] = await at(3, 1);
  const [topRight] = await at(13, 1);
  const inward = (beside - topLeft) / 4;
  const [left, right] = [topLeft + inward, topRight - inward];
  const [, bottom] = await at(2, 8);
  const rectangle = sweep([[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]);
  await play.drag(rectangle, { hold: true });
  await play.shot('held-before-release');
  const heldSeen = (await pieces()).length;
  await play.release(rectangle.at(-1));
  await play.wait(0.5);
  assert.equal(heldSeen, 0, 'the drawing changed before release');
  await assertRectangle('from the corner');
  await play.shot('released');

  await undo();
  assert.equal((await pieces()).length, 0, 'Undo left track');

  // Begun halfway along the top side.
  const middle = [(left + right) / 2, top];
  await play.drag(sweep([middle, [right, top], [right, bottom], [left, bottom], [left, top], middle]));
  await play.wait(0.5);
  await assertRectangle('from the middle of a side');
  await play.shot('from-mid-side');
  await undo();

  // A one-square step drawn on purpose, through square centres.
  const stepped = [];
  for (let col = 3; col <= 8; col++) stepped.push(await at(col, 4));
  for (let col = 8; col <= 13; col++) stepped.push(await at(col, 5));
  await play.drag(stepped);
  await play.wait(0.5);
  const line = await pieces();
  assert.equal(line.filter((p) => p.kind === 'curve').length, 2, 'the step did not keep its two curves');
  assert.deepEqual([...new Set(line.map((p) => p.row))].sort(), [4, 5]);
  await play.shot('step-kept');
}
