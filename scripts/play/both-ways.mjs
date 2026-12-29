/**
 * A side track turns both ways beside a platform, with a real mouse from an empty table: a loop, a station on a side
 * track that reaches the main line, the join with its platform giving up a square, a train taking the join from the
 * north and from the south and leaving both ways, and an older one-way railway whose join one click finishes. The
 * read-out is only used to find squares and to check what happened; seeding the old railway is setup only.
 */
import assert from 'node:assert/strict';

const RECORD_KEY = 'model-trains.railways';
const ROOM_LINE = 'The platform made room. Trains can turn both ways!';

export default async function bothWays(play) {
  const state = () => play.state();
  const row = (name) => play.button(`#build-bar [data-row="${name}"]`);
  const message = () => play.evaluate(`document.querySelector('#build-message').textContent.trim()`);
  const layout = () => play.evaluate(`JSON.parse(JSON.parse(localStorage.getItem('${RECORD_KEY}')).railways[0].drawing).layout`);
  const at = async (col, line) => {
    const { x, y, covered } = await play.square(col, line);
    assert.equal(covered, false, `square ${col},${line} is covered`);
    return [x, y];
  };
  const pointsThrough = async (corners) => {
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
    return points;
  };
  const draw = async (...corners) => play.drag(await pointsThrough(corners));
  const turnouts = async () => (await state()).pieces.filter((p) => p.kind.startsWith('turnout'));
  const curvesBesideJoin = async () => (await state()).pieces.filter((p) => p.kind === 'curve' && p.col === 7);

  await play.wait(1);
  await play.button('#build-mine');
  await play.wait(1);
  assert.equal((await state()).pieces.length, 0, 'the table is not empty');

  // A loop (drawn from its far side), a side track up to the square beside it, and a station on that.
  await draw([13, 3], [13, 8], [8, 8], [8, 1], [13, 1], [13, 3]);
  assert.equal(await message(), "It's a loop!");
  await draw([1, 5], [7, 5]);
  await row('station');
  await play.click(...(await at(5, 5)));
  await play.wait(0.5);
  const [before] = (await state()).stations;
  assert.equal(before?.pieceIds.length, 5, 'no five-square station');
  const touching = (await state()).pieces.find((p) => p.col === 7 && p.row === 5);
  assert.ok(before.pieceIds.includes(touching.id), 'the platform does not reach the end of the side track');
  await play.shot('station-up-to-the-line');

  // The pictured join: into the side of the main line, the platform right up to it. Held, then let go.
  await row('track');
  const join = await pointsThrough([[6, 5], [8, 5]]);
  await play.drag(join, { hold: true });
  assert.equal(await message(), ROOM_LINE);
  await play.shot('join-held');
  await play.release(join.at(-1));
  await play.wait(0.5);
  assert.equal((await turnouts()).length, 3, 'the join is not two-way');
  assert.equal((await curvesBesideJoin()).length, 1, 'there is no short curve');
  assert.equal((await state()).stations[0].pieceIds.length, 4, 'the platform did not give up one square');
  assert.equal(await message(), ROOM_LINE);
  await play.shot('join-both-curves');

  // Drive. The points on the main line are the two in column 8; the third is at the start of the side track.
  const points = await turnouts();
  const main = points.filter((p) => p.col === 8);
  const branch = points.find((p) => p.col === 7);
  const partner = main.find((p) => p.row !== 5);
  assert.ok(main.length === 2 && branch && partner, 'the points are not where they should be');
  // The partner's side: the short curve leads that way; the points straight ahead lead the other way.
  const partnerSide = partner.row < 5 ? 'north' : 'south';
  const otherSide = partnerSide === 'north' ? 'south' : 'north';
  await row('drive');
  await play.wait(1);
  assert.equal((await state()).editing, false, 'DRIVE was refused');
  await play.key('0');
  await play.wait(1);
  const tap = async (piece) => {
    const { x, y } = await play.square(piece.col, piece.row);
    await play.click(x, y);
    await play.wait(0.5);
  };
  for (const piece of main) await tap(piece);
  await play.shot('levers-set');

  /** Where the train is: whether any of it is well down the side track, and which half of the table it is in. */
  const look = async () => {
    const s = await state();
    const square = (col, line) => s.squares.find((q) => q.col === col && q.row === line);
    const box = s.train.screenBox;
    return { inside: box.x < square(5, 5).x, far: box.x > square(10, 5).x, side: box.y + box.height / 2 < square(8, 5).y ? 'north' : 'south' };
  };
  const until = async (what, done, seconds = 90) => {
    for (let waited = 0; waited < seconds; waited += 0.25) {
      const now = await look();
      if (done(now)) return now;
      await play.wait(0.25);
    }
    await play.shot(`never-${what.replaceAll(' ', '-')}`);
    assert.fail(`the train never ${what}`);
  };
  await play.button('#go-stop');
  const arrivals = [];
  const departures = [];
  // Out straight ahead first, then round the corner, then straight again.
  let branchSet = 'through';
  for (const [visit, lever] of ['through', 'diverging', 'through'].entries()) {
    if (lever !== branchSet) {
      // The points stay as they are under the train: flip them once it is on the far side of the loop.
      await until(`got to the far side before visit ${visit + 1}`, (now) => now.far);
      await tap(branch);
      branchSet = lever;
    }
    let last = await look();
    await until(`came in on visit ${visit + 1}`, (now) => {
      if (!now.inside) last = now;
      return now.inside;
    });
    arrivals.push(last.side);
    await play.shot(`visit-${visit + 1}-in-from-${last.side}`);
    const out = await until(`came out on visit ${visit + 1}`, (now) => !now.inside);
    departures.push(out.side);
    await play.shot(`visit-${visit + 1}-out-to-${out.side}`);
  }
  assert.deepEqual(departures, [otherSide, partnerSide, otherSide], `left ${departures.join(', ')}`);
  assert.deepEqual(arrivals.slice(1), [partnerSide, otherSide], `came from ${arrivals.join(', ')}`);

  // With the main levers straight again the train goes past the side track.
  for (const piece of main) await tap(piece);
  for (let waited = 0; waited < 30; waited += 0.5) {
    assert.equal((await look()).inside, false, 'the train went in with the points straight');
    await play.wait(0.5);
  }
  await play.shot('passes-by');

  // An older railway with a one-way join: the old drawing as it was saved, then one click.
  const piece = (id, kind, col, line, rotation) => ({ id, kind, col, row: line, rotation });
  const old = {
    version: 1,
    name: 'one way',
    board: { cols: 16, rows: 10 },
    pieces: [
      ...[1, 2, 3].map((line) => piece(`n-${line}`, 'straight', 8, line, 1)),
      piece('points', 'turnout-right', 8, 4, 1),
      ...[5, 6, 7].map((line) => piece(`s-${line}`, 'straight', 8, line, 1)),
      ...[4, 5, 6, 7].map((col) => piece(`w-${col}`, 'straight', col, 4, 0)),
    ],
    scenery: [],
  };
  await play.evaluate(`(() => {
    const kept = JSON.parse(localStorage.getItem('${RECORD_KEY}'));
    const entry = kept.railways[0];
    entry.drawing = ${JSON.stringify(JSON.stringify({ format: 1, layout: old }))};
    delete entry.lastRide;
    entry.sound = false;
    kept.player.openId = entry.id;
    localStorage.setItem('${RECORD_KEY}', JSON.stringify(kept));
  })()`);
  await play.refresh();
  await play.wait(1);
  if (!(await state()).editing) await play.key('b');
  await play.wait(1);
  assert.equal((await turnouts()).length, 1, 'the old railway did not open');
  await play.shot('old-one-way');
  await row('track');
  await play.move(...(await at(8, 4)));
  await play.wait(0.5);
  assert.equal(await play.evaluate(`document.querySelector('#edit-hover-tag')?.textContent`), 'Click to turn both ways.');
  await play.shot('old-hover');
  await play.click(...(await at(8, 4)));
  await play.wait(0.5);
  assert.equal((await turnouts()).length, 3, 'one click did not finish the join');
  assert.equal(await message(), '', 'the click said something it should not');
  const finished = await layout();
  await play.shot('old-clicked');
  await play.click(...(await at(8, 4)));
  await play.wait(0.5);
  assert.deepEqual(await layout(), finished, 'a second click changed the finished join');
  await row('undo');
  await play.wait(0.5);
  assert.deepEqual(await layout(), old, 'Undo did not give the old railway back');
  await play.shot('old-undone');
  await row('redo');
  await play.wait(0.5);
  assert.deepEqual(await layout(), finished, 'Redo did not finish the join again');
  await play.shot('old-redone');
}
