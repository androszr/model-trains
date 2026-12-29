/**
 * Star prizes, played with a real mouse only. (a) From cleared storage: the ready-made first ride, a loop
 * and a station on an empty table, deliveries until "Bigger table!" shows, inside ten minutes of game
 * time, every piece still in its place on the table; Undo keeps the size; reopening keeps it. (b) The
 * saved star count is written ahead (set-up only) to 24, 49, 89, 139 and 1060, each followed by a real
 * delivery: the message, the paint, the bigger table, the bar and My prizes; all kept over a reopen.
 * The building screen is tried on every bigger size. The read-out is only used to aim and to check.
 */
import assert from 'node:assert/strict';
import { newRailway, strip } from './helpers.mjs';

/** The prizes by their stars, to write a record that has had those below it. */
const PRIZES = [
  ['table-1', 10], ['engine-blue', 25], ['table-2', 50], ['engine-red', 90], ['table-3', 140],
  ['wagons-yellow', 180], ['engine-purple', 260], ['wagons-green', 340], ['engine-orange', 420], ['wagons-blue', 500], ['engine-pink', 580],
  ['wagons-red', 660], ['engine-white', 740], ['wagons-orange', 820], ['engine-black', 900], ['wagons-purple', 980], ['engine-gold', 1060],
];
const RECORD = 'model-trains.railways';

export default async function prizes(play) {
  const { width, height } = play.size;
  // This run reads the messages and presses them itself.
  play.autoHooray = false;
  const state = () => play.state();
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const shown = (selector) => play.evaluate(`document.querySelector('${selector}').getClientRects().length > 0`);
  const player = () => play.evaluate(`JSON.parse(localStorage.getItem('${RECORD}')).player`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 240, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (card: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const short = async (selector) => {
    const said = await text(selector);
    assert.ok(said.split(/\s+/).length <= 12, `too many words: ${said}`);
    return said;
  };

  /** After a table grows GO is lit, unless the game is asking for something to be built: then Build is. */
  const assertNext = async (label) => {
    const lit = await play.evaluate(`document.querySelector('#go-stop').dataset.lit ?? null`);
    if (!(await shown('#build-ask'))) return assert.equal(lit, 'true', `${label}: GO is not lit`);
    assert.equal(lit, null, `${label}: GO is lit beside a request`);
    assert.equal(await play.evaluate(`document.querySelector('#build-mine').hasAttribute('data-next')`), true, `${label}: Build is not lit`);
  };

  /** GO, STOP when it turns red, on to the end of the cheer. */
  const deliver = async () => {
    const red = async () => (await state()).ask?.stopNow === true;
    await goStop();
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', red);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
    await until('to red', red);
    await goStop();
    await until('the cheer', async () => (await state()).cheer !== null, 30, 0.1);
    assert.equal(await shown('#prize-message'), false, 'a prize message over the cheer');
    await until('the cheer to end', async () => (await state()).cheer === null, 15);
    await play.wait(0.5);
  };
  /** Reads and presses away the messages up now; answers their titles. */
  const hooray = async (shotName) => {
    const titles = [];
    for (;;) {
      await play.wait(1);
      if (!(await shown('#prize-message'))) return titles;
      titles.push(await short('#prize-title'));
      if (await shown('#prize-line')) await short('#prize-line');
      if (shotName) await play.shot(`${shotName}-${titles.length}`);
      await play.button('#prize-hooray');
    }
  };

  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const drag = async (cells) => {
    const points = [];
    for (const [c, r] of cells) points.push(await square(c, r));
    await play.drag(points);
  };
  const loop = () => {
    const corners = [[4, 2], [11, 2], [11, 7], [4, 7], [4, 2]];
    const cells = [corners[0]];
    for (const [col, row] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== row) {
        c += Math.sign(col - c);
        r += Math.sign(row - r);
        cells.push([c, r]);
      }
    }
    return cells;
  };
  /** Where each piece is measured from the middle of the table: its place in the world. */
  const places = (read) => Object.fromEntries(read.pieces.map((p) => [p.id, `${p.col - read.board.cols / 2},${p.row - read.board.rows / 2}`]));
  const wholeTable = async () => {
    await play.button('#reset-view');
    await play.wait(2);
  };
  const build = async () => {
    await play.button('#build-mine');
    await play.wait(1);
    assert.equal((await state()).editing, true, 'building did not open');
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(1);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
    await hooray();
  };
  const barFits = async () => {
    const problem = await play.evaluate(`(() => {
      const bar = document.querySelector('#prize-bar').getBoundingClientRect();
      if (bar.left < 0 || bar.top < 0 || bar.right > innerWidth || bar.bottom > innerHeight) return 'off the window';
      for (const selector of ['#wish-card', '.wish-choice', '#throttle button']) {
        for (const element of document.querySelectorAll(selector)) {
          const other = element.getBoundingClientRect();
          if (other.width && bar.left < other.right && other.left < bar.right && bar.top < other.bottom && other.top < bar.bottom) return 'over ' + selector;
        }
      }
      return null;
    })()`);
    assert.equal(problem, null, `the prize bar is ${problem}`);
    const train = (await state()).train.screenBox;
    const bar = await play.evaluate(`(() => { const b = document.querySelector('#prize-bar').getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; })()`);
    assert.ok(!train || train.x > bar.right || train.x + train.width < bar.left || train.y > bar.bottom || train.y + train.height < bar.top, 'the bar covers the train');
  };

  /** The building screen on a bigger table: every button, every square, the arrows and the far corner. */
  const checkBuild = async (cols, rows) => {
    await build();
    assert.deepEqual((await state()).board, { cols, rows });
    const clipped = await play.evaluate(`[...document.querySelectorAll('#build-bar button')].filter((b) => b.getClientRects().length > 0).filter((b) => {
      const box = b.getBoundingClientRect();
      const bar = document.querySelector('#build-bar').getBoundingClientRect();
      return box.left < 0 || box.right > innerWidth || box.top < bar.top || box.bottom > innerHeight;
    }).map((b) => b.textContent.trim())`);
    assert.deepEqual(clipped, [], `clipped buttons at ${cols}x${rows}`);
    const whole = async () => {
      await strip(play, 'whole');
      await play.wait(0.5);
      const read = await state();
      assert.equal(read.squares.length, cols * rows);
      const hidden = read.squares.filter((s) => s.covered || s.x < 0 || s.y < 0 || s.x > width || s.y > height);
      assert.deepEqual(hidden.map((s) => `${s.col},${s.row}`), [], `covered squares at ${cols}x${rows}`);
    };
    await whole();
    await play.shot(`build-${cols}x${rows}`);
    await play.wheel(width / 2, height / 3, -600);
    await play.wait(0.5);
    for (const arrow of ['view-left', 'view-up', 'view-down', 'view-right']) {
      const was = await play.square(cols / 2, rows / 2);
      await strip(play, arrow);
      await play.wait(0.3);
      const now = await play.square(cols / 2, rows / 2);
      assert.ok(Math.hypot(now.x - was.x, now.y - was.y) > 5, `${arrow} did not move the view at ${cols}x${rows}`);
    }
    await whole();
    const before = await state();
    await strip(play, 'track');
    await drag([0, 1, 2, 3, 4].map((n) => [cols - 6 + n, rows - 2]));
    const drawn = await state();
    assert.equal(drawn.pieces.length, before.pieces.length + 5, 'no stroke in the far corner');
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await square(cols - 4, rows - 2)));
    assert.equal((await state()).stations.length, before.stations.length + 1, 'no station in the far corner');
    await play.shot(`build-${cols}x${rows}-corner`);
    await play.button('#build-bar [data-row="undo"]');
    await play.button('#build-bar [data-row="undo"]');
    await play.wait(0.5);
    assert.equal((await state()).pieces.length, before.pieces.length, 'Undo did not take the corner away');
    assert.deepEqual((await state()).board, { cols, rows }, 'Undo shrank the table');
    await drive();
  };

  // (a) From cleared storage, in one visit: the clock is the page's own.
  await play.wait(1);
  const startedAt = await play.evaluate('performance.now()');
  assert.equal((await state()).stars, 0, 'storage is not clear');
  assert.equal(await text('#prize-next'), 'Next prize: a bigger table');
  assert.equal(await text('#prize-togo'), '10 stars to go');
  await barFits();
  await play.shot('first-ride-bar');
  await deliver();
  assert.deepEqual(await hooray(), []);
  await newRailway(play);
  await play.wait(1);
  assert.deepEqual((await state()).board, { cols: 16, rows: 10 });
  await drag(loop());
  await play.button('#build-bar [data-row="station"]');
  await play.click(...(await square(7, 2)));
  await drive();
  // The own railway on the small table, as a game from before the prizes would have stored it.
  const smallRecord = await play.evaluate(`localStorage.getItem('${RECORD}')`);

  let before;
  let titles = [];
  for (let trips = 0; titles.length === 0; trips += 1) {
    assert.ok(trips < 12, 'no prize after twelve deliveries');
    await wholeTable();
    before = await state();
    await play.shot('before-growth');
    await deliver();
    titles = await hooray('bigger-table');
  }
  const seconds = ((await play.evaluate('performance.now()')) - startedAt) / 1000;
  assert.deepEqual(titles, ['Bigger table!']);
  assert.ok(seconds < 600, `the table grew after ${Math.round(seconds)} game seconds`);
  const after = await state();
  assert.deepEqual(after.board, { cols: 20, rows: 12 });
  assert.equal(after.editing, false);
  assert.equal(after.train.speed, 0, 'the train is not standing');
  await assertNext('GO');
  assert.deepEqual(places(after), places(before), 'a piece moved');
  const [first] = before.pieces;
  const grown = after.pieces.find((p) => p.id === first.id);
  assert.deepEqual([grown.col - first.col, grown.row - first.row], [2, 1]);
  await wholeTable();
  await play.shot('after-growth');

  // Undo of a step made on the small table: the station goes, the table stays big.
  await build();
  await play.button('#build-bar [data-row="undo"]');
  await play.wait(0.5);
  assert.equal((await state()).stations.length, 0, 'Undo did not take back the step from before the growth');
  assert.deepEqual((await state()).board, { cols: 20, rows: 12 }, 'Undo shrank the table');
  await play.button('#build-bar [data-row="redo"]');
  await play.wait(0.5);
  assert.equal((await state()).stations.length, 1);
  await drive();
  await checkBuild(20, 12);
  await play.reopen();
  await play.wait(1);
  assert.deepEqual((await state()).board, { cols: 20, rows: 12 }, 'the bigger table was not kept');
  assert.equal(await shown('#prize-message'), false, 'the prize was said twice');

  // (b) Set-up only: the stars written ahead, the prizes below them already said.
  const seed = async (stars, except = []) => {
    const said = PRIZES.filter(([id, need]) => need <= stars && !except.includes(id)).map(([id]) => id);
    await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      record.player.stars = ${stars};
      record.player.prizesOpened = ${JSON.stringify(said)};
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(1);
    if ((await state()).editing) await drive();
  };
  const engineShot = async (name) => {
    await play.button('#follow-train');
    await play.wait(2);
    await play.shot(name);
    await play.button('#follow-train');
  };
  const win = async (stars, title, shotName) => {
    await seed(stars);
    assert.deepEqual(await hooray(), [], `a message before the delivery at ${stars}`);
    await barFits();
    await deliver();
    assert.deepEqual(await hooray(shotName), [title], `at ${stars}`);
    assert.ok((await state()).stars > stars);
  };

  await win(24, 'New engine colour!', 'blue-message');
  assert.equal((await player()).prizesChosen.engine, 'engine-blue');
  await engineShot('blue-engine');

  // The bar opens My prizes while the train stands, and not while it runs.
  await goStop();
  await play.wait(1);
  await play.button('#prize-bar');
  await play.wait(0.5);
  assert.equal(await shown('#prize-shelf'), false, 'My prizes opened over a running train');
  await goStop();
  await until('standing', async () => (await state()).train.speed === 0, 30);
  await play.button('#prize-bar');
  await play.wait(0.5);
  assert.equal(await shown('#prize-shelf'), true, 'My prizes did not open');
  assert.equal(await text('#prize-shelf-title'), 'My prizes');
  await play.shot('my-prizes');
  const stars = (await state()).stars;
  await play.button('[data-part="engine"][data-prize="default"]');
  assert.equal((await player()).prizesChosen.engine, 'default');
  await play.button('[data-part="engine"][data-prize="engine-blue"]');
  await play.button('[data-part="wagons"][data-prize="wagons-yellow"]');
  assert.equal((await player()).prizesChosen.wagons, undefined, 'a locked colour was picked');
  await play.key('Space');
  assert.equal((await state()).train.speed, 0);
  await play.key('Escape');
  await play.wait(0.5);
  assert.equal(await shown('#prize-shelf'), false, 'Escape did not close My prizes');
  assert.equal((await state()).stars, stars);
  await play.reopen();
  await play.wait(1);
  assert.equal((await player()).prizesChosen.engine, 'engine-blue', 'the colour was not kept');
  await engineShot('blue-engine-reopened');

  // GO during the cheer with a bigger table owed: the cheer ends, the train stands and the message gets its turn.
  await seed(49);
  const red = async () => (await state()).ask?.stopNow === true;
  await goStop();
  await until('to red', red);
  await goStop();
  await until('the cheer', async () => (await state()).cheer !== null, 30, 0.1);
  await goStop();
  await play.wait(1);
  assert.equal((await state()).cheer, null, 'GO did not end the cheer');
  assert.equal((await state()).train.speed, 0, 'the train set off past a bigger table');
  assert.ok((await state()).stars >= 50);
  assert.deepEqual(await hooray('table-2'), ['Bigger table!']);
  assert.deepEqual((await state()).board, { cols: 28, rows: 16 });
  await checkBuild(28, 16);

  await win(89, 'New engine colour!', 'red-message');
  assert.equal((await player()).prizesChosen.engine, 'engine-red');
  await engineShot('red-engine');

  await win(139, 'Bigger table!', 'table-3');
  assert.deepEqual((await state()).board, { cols: 40, rows: 24 });
  await checkBuild(40, 24);

  await seed(1060, ['engine-gold']);
  assert.deepEqual(await hooray('gold-message'), ['New engine colour!']);
  await deliver();
  assert.deepEqual(await hooray(), []);
  assert.equal(await text('#prize-next'), 'Every prize is yours!');
  await barFits();
  await play.shot('bar-at-1060');
  await play.button('#prize-bar');
  await play.wait(0.5);
  await play.button('[data-part="wagons"][data-prize="wagons-green"]');
  await play.shot('my-prizes-all');
  await play.button('#prize-close');
  await engineShot('gold-engine-green-wagons');

  await play.reopen();
  await play.wait(1);
  const back = await state();
  assert.deepEqual(back.board, { cols: 40, rows: 24 });
  assert.ok(back.stars >= 1060);
  const kept = await player();
  assert.deepEqual([kept.prizesChosen.engine, kept.prizesChosen.wagons], ['engine-gold', 'wagons-green']);
  await play.shot('all-kept');

  // A small table kept from before: with the stars and nothing said, or the table prize said elsewhere. It
  // opens, grows where it is seen, lights GO and is kept.
  for (const [name, said] of [['unsaid', []], ['said', ['table-1']]]) {
    await play.evaluate(`(() => {
      const record = JSON.parse(${JSON.stringify(smallRecord)});
      record.player.stars = 12;
      record.player.prizesOpened = ${JSON.stringify(said)};
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(1);
    assert.deepEqual(await hooray(), said.length ? [] : ['Bigger table!'], name);
    await play.wait(2);
    assert.deepEqual((await state()).board, { cols: 20, rows: 12 }, `${name}: the table did not grow`);
    assert.equal((await state()).editing, false);
    await assertNext(name);
    assert.equal(await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      const own = record.railways.find((r) => r.id === record.player.openId);
      return JSON.stringify(JSON.parse(own.drawing)).includes('"cols":20');
    })()`), true, `${name}: the bigger drawing was not kept`);
    await play.shot(`old-table-${name}`);
  }

  console.log(`${width}x${height}: the table grew after ${Math.round(seconds)} game seconds`);
}
