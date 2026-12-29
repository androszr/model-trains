/**
 * The railway record, played with real mouse and key input: an earlier save is copied in, a half-built
 * railway survives a reload, a failed save says so, the last ride comes back and Undo returns, and the
 * ready-made railway is visited and left. The read-out is only used to find squares and to check.
 */
import assert from 'node:assert/strict';

const OLD_KEY = 'model-trains.saved-layout';
const RECORD_KEY = 'model-trains.railways';
const WIDE = 9;
const DEEP = 5;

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

export default async function record(play) {
  // Clear board is off the building screen: it is pressed where it is kept.
  const press = (selector) => play.evaluate(`document.querySelector('${selector}').click()`);
  const stored = (key) => play.evaluate(`localStorage.getItem('${key}')`);
  const railways = async () => JSON.parse(await stored(RECORD_KEY));
  const shown = (selector) => play.evaluate(`(() => { const el = document.querySelector('${selector}'); return Boolean(el) && !el.hidden && el.offsetParent !== null; })()`);
  const textOf = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const pieces = async () => (await play.state()).pieces.length;
  // My railways, then one card: 1 is the ready-made one, 2 the player's first.
  const card = async (n) => {
    if ((await play.state()).editing) {
      if (!(await shown('#build-railways'))) await play.button('[data-row="more"]');
      await play.button('#build-railways');
    } else await play.button('#my-railways');
    await play.button(`#railways-list .railway-tile:nth-child(${n}) .railway-card`);
  };
  const whole = async () => {
    await play.key('0');
    await play.wait(1);
  };
  // A picture of the table itself: the editor panel stands in front of it, so it is hidden for the shot alone.
  const tableShot = async (name) => {
    await play.evaluate(`document.querySelector('#edit').style.visibility = 'hidden'`);
    await play.wait(0.2);
    await play.shot(name);
    await play.evaluate(`document.querySelector('#edit').style.visibility = ''`);
  };
  const clearBoard = async () => {
    await press('#edit-clear');
    await press('#edit-confirm [data-confirm="yes"]');
  };
  const reload = async () => {
    await play.reopen();
    await play.wait(1);
    await whole();
  };

  // An earlier game's save is in the browser: the shipped map under another name.
  // Only the day of play has been written: no railway yet.
  assert.equal((await railways())?.railways.length ?? 0, 0);
  await whole();
  await play.key('b');
  await press('#edit-clear');
  await press('#edit-confirm [data-confirm="yes"]');
  const made = JSON.parse((await railways()).railways[0].drawing);
  const old = JSON.stringify({ format: 1, layout: { ...made.layout, pieces: [{ id: 'straight-1', kind: 'straight', col: 3, row: 3, rotation: 0 }] } });
  await play.evaluate(`localStorage.removeItem('${RECORD_KEY}'); localStorage.setItem('${OLD_KEY}', ${JSON.stringify(old)})`);
  await reload();
  assert.equal(await pieces(), 1, 'the earlier save was not opened');
  assert.equal((await railways()).railways[0].drawing, old, 'the earlier save was not copied in byte for byte');
  await play.shot('earlier-save-copied');

  // Start again from an empty table and draw two lines that do not meet.
  if (!(await play.state()).editing) await play.key('b');
  await clearBoard();
  await whole();
  let corner = patch(await play.state());
  const at = async (col, row) => {
    const { x, y, covered } = await play.square(corner.col + col, corner.row + row);
    assert.equal(covered, false, `square ${col},${row} of the patch is under a panel`);
    return [x, y];
  };
  const paint = async (from, to) => {
    const length = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
    const points = [];
    for (let i = 0; i <= length; i++) points.push(await at(from[0] + Math.sign(to[0] - from[0]) * i, from[1] + Math.sign(to[1] - from[1]) * i));
    await play.drag(points);
  };
  await play.key('p');
  await paint([0, 0], [6, 0]);
  await paint([1, 3], [3, 3]);
  assert.equal(await pieces(), 10, 'the two lines were not laid');
  await play.shot('half-built-panel-before-reload');
  await tableShot('half-built-before-reload');

  await reload();
  assert.equal((await play.state()).editing, true, 'a half-built railway did not open in the editor');
  assert.equal(await pieces(), 10, 'a piece was lost over a reload');
  assert.equal((await railways()).railways[0].sound, false);
  await play.shot('half-built-panel-after-reload');
  await tableShot('half-built-after-reload');

  // A save that fails says so, and the stored railway stays.
  const before = await stored(RECORD_KEY);
  await play.evaluate(`window.__setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }`);
  await clearBoard();
  assert.equal(await textOf('#save-note'), 'Could not save. Your earlier railway is safe.');
  assert.equal(await shown('#save-note'), true);
  assert.equal(await stored(RECORD_KEY), before);
  await play.shot('save-failed');
  await play.evaluate('Storage.prototype.setItem = window.__setItem');
  await play.button('[data-row="undo"]');
  assert.equal(await pieces(), 10);
  assert.equal(await shown('#save-note'), false, 'the note stayed after a good save');

  // One line is a railway that can be driven. Done editing is Drive.
  await clearBoard();
  await whole();
  corner = patch(await play.state());
  await play.key('p');
  await paint([0, 0], [6, 0]);
  assert.equal(await pieces(), 7);
  await play.key('b');
  assert.equal((await play.state()).editing, false, 'Done editing was refused');
  assert.ok((await railways()).railways[0].lastRide, 'the ride was not kept');

  // Change it, go back to the last ride, and Undo to the newer one.
  await play.key('b');
  await whole();
  corner = patch(await play.state());
  // Go back to my last ride is in the row's More line.
  await play.button('[data-row="more"]');
  assert.equal(await shown('#edit-last-ride'), false, 'the button shows with nothing to go back to');
  await play.key('p');
  // Shorter than the first line, or the drawing help would close the two into a loop.
  await paint([1, 3], [3, 3]);
  assert.equal(await pieces(), 10);
  assert.equal(await shown('#edit-last-ride'), true);
  await play.shot('changed-since-the-ride');
  await play.button('#edit-last-ride');
  assert.equal(await pieces(), 7, 'the last ride did not come back');
  await play.shot('back-to-last-ride');
  await tableShot('back-to-last-ride-table');
  await play.button('[data-row="undo"]');
  assert.equal(await pieces(), 10, 'Undo did not return to the newer railway');
  await play.button('[data-row="redo"]');
  await play.key('b');

  // The ready-made railway and back again.
  const mine = (await railways()).railways[0].drawing;
  await card(1);
  await play.wait(1);
  assert.ok((await pieces()) > 100, 'the ready-made railway did not open');
  await play.shot('ready-made');
  await reload();
  assert.ok((await pieces()) > 100, 'the ready-made railway was not the one open last');
  await card(2);
  await play.wait(1);
  assert.equal(await pieces(), 7, 'my railway did not come back');
  assert.equal((await railways()).railways[0].drawing, mine);
  assert.equal(await stored(OLD_KEY), old, 'the earlier save was changed');
  await whole();
  await play.shot('my-railway-again');

  await unreadableRecord(play, { stored, shown, textOf, pieces, reload });
  await startFailures(play, { stored, shown, textOf, pieces, card });
}

/** Junk where the record should be: one line says so, and the junk is still there after building. */
async function unreadableRecord(play, { stored, shown, textOf, pieces, reload }) {
  const press = (selector) => play.evaluate(`document.querySelector('${selector}').click()`);
  const good = await stored(RECORD_KEY);
  await play.evaluate(`localStorage.setItem('${RECORD_KEY}', '{junk')`);
  await reload();
  assert.equal(await textOf('#save-note'), 'Your railway cannot be opened. It is still saved.');
  assert.equal(await shown('#save-note'), true);
  assert.equal(await stored(RECORD_KEY), '{junk');
  await play.shot('unreadable-record');
  if (!(await play.state()).editing) await play.key('b');
  await press('#edit-clear');
  await press('#edit-confirm [data-confirm="yes"]');
  assert.equal(await pieces(), 0);
  assert.equal(await stored('model-trains.railways.unread'), '{junk', 'the unreadable record was lost');
  await play.evaluate(`localStorage.setItem('${RECORD_KEY}', ${JSON.stringify(good)}); localStorage.removeItem('model-trains.railways.unread')`);
}

// Runs before the page on every load: counts the loads and takes WebGL away, once or for good.
const NO_WEBGL = `(() => {
  const mode = sessionStorage.getItem('test:webgl');
  if (!mode) return;
  const load = Number(sessionStorage.getItem('test:loads')) + 1;
  sessionStorage.setItem('test:loads', String(load));
  if (mode === 'never' || (mode === 'once' && load === 1)) HTMLCanvasElement.prototype.getContext = () => null;
})();`;

/** A railway that will not start: one reload onto the ready-made one, the record kept, and no loop. */
async function startFailures(play, { stored, shown, textOf, pieces, card }) {
  const WOULD_NOT = 'Your railway would not start. It is still saved.';
  const loads = () => play.evaluate(`Number(sessionStorage.getItem('test:loads'))`);
  const arm = (mode) => play.evaluate(`sessionStorage.setItem('test:webgl', '${mode}'); sessionStorage.setItem('test:loads', '0')`);
  await play.inject(NO_WEBGL);

  await play.refresh();
  assert.equal(await pieces(), 7, 'the own railway is not open before the failure');
  const record = await stored(RECORD_KEY);
  play.takeErrors();

  await arm('once');
  await play.refresh();
  assert.equal(await loads(), 2, 'not exactly one reload');
  assert.ok((await pieces()) > 100, 'the ready-made railway did not open');
  assert.equal(await textOf('#save-note'), WOULD_NOT);
  assert.equal(await shown('#save-note'), true);
  assert.equal(await stored(RECORD_KEY), record, 'the record changed');
  assert.equal(await play.evaluate('location.search'), '');
  await play.shot('would-not-start');
  assert.ok(play.takeErrors().length > 0);
  await card(2);
  await play.wait(1);
  assert.equal(await pieces(), 7, 'Railway 1 did not bring the railway back');

  // It fails again when pressed from the fallback page: one more reload, not a dead page.
  await arm('once');
  await play.refresh();
  await arm('count');
  // The game keeps one renderer for its canvas, so a second start on this page asks for no context:
  // the canvas's own listeners are broken instead, which every start adds to. The reload undoes it.
  await play.evaluate(`document.querySelector('#scene').addEventListener = () => { throw new Error('test: will not start'); }`);
  await card(2);
  await play.wait(3);
  assert.equal(await loads(), 1, 'the press did not reload exactly once');
  assert.ok((await pieces()) > 100, 'the press left a dead page');
  assert.equal(await textOf('#save-note'), WOULD_NOT);
  assert.ok(play.takeErrors().some((error) => error.includes('test: will not start')), 'the press never met its fault');
  await card(2);
  await play.wait(1);
  assert.equal(await pieces(), 7);

  // No WebGL at all: one reload, then the plain sentence, and no word against the railway.
  await arm('never');
  await play.refresh();
  await play.wait(5);
  assert.equal(await loads(), 2, 'it reloaded again and again');
  assert.equal(await play.evaluate(`document.querySelector('#message').hidden`), false, 'no plain sentence without WebGL');
  assert.equal(await shown('#save-note'), false);
  await play.shot('no-webgl');
  play.takeErrors();
}
