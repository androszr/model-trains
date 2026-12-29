/**
 * How much of the picture the controls take, played with a real mouse at both sizes: the first screen; a
 * railway of one's own from an empty table with two stations and two wishes, by day and night, standing,
 * going, at STOP, on the whole table and following the train; the same on the 40x24 table; a request to
 * build; the Ideas card; a press on Railways while the train moves; and the computer's dark setting, where
 * every piece must look as it does in the light one; building in each of its sets, the cheer, a new prize
 * and a question box, each held to its own limit. The read-out is only used to aim and to check; star counts and towns are written
 * ahead as set-up.
 *
 * Every view by day is then tried on the small screens of `small-screens.mjs` (with More pressed too while
 * driving), and at the end every control the page has must have been in one of them: a new screen is one new
 * view here. `UI_SAME_AS=<commit>` holds the computer's, tablet's and small laptop's views against that
 * commit's stylesheet, to half a pixel.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { newRailway, strip } from './helpers.mjs';
import { ROOT } from './server.mjs';
import { isPhone, judge, judgeRoom, meet, SMALL } from './small-screens.mjs';
import { coverOf, everyControl, LIMITS, looks, measure, screenRead } from './ui-measure.mjs';

const RECORD = 'model-trains.railways';

export default async function uiLimits(play) {
  const size = `${play.size.width}x${play.size.height}`;
  const state = () => play.state();
  const shown = (selector) => play.evaluate(`(document.querySelector('${selector}')?.getClientRects().length ?? 0) > 0`);
  const text = (selector) => play.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const goStop = () => play.button('#go-stop');
  const until = async (label, done, seconds = 200, step = 0.25) => {
    for (let waited = 0; ; waited += step) {
      if (await done()) return;
      assert.ok(waited < seconds, `${label}: never happened (ticket: ${await text('#wish-line')})`);
      await play.wait(step);
    }
  };
  const failures = [];
  const figures = [];
  const smallSizes = SMALL[size] ?? [];
  const existing = new Set();
  const measured = new Set();
  const same = process.env.UI_SAME_AS;
  const oldSheet = same
    ? execFileSync('git', ['show', `${same}:styles/controls.css`], { cwd: ROOT, encoding: 'utf8' }).replace(/@font-face\s*\{[^}]*\}/g, '')
    : null;

  /** No control lies over a station, a platform or the train. */
  const covered = async (boxes) => {
    const read = await state();
    const things = [...read.stationBoxes.map((s) => [s.id, s.box]), ...(read.train.screenBox ? [['the train', read.train.screenBox]] : [])];
    return things.flatMap(([what, box]) =>
      boxes.filter((c) => box.x < c.right && c.left < box.x + box.width && box.y < c.bottom && c.top < box.y + box.height).map((c) => `${what} under ${c.name}`),
    );
  };

  /** The view as it is now, under this stylesheet and under `same`'s: nothing may differ. */
  const sameAs = async (label, at) => {
    if (!oldSheet) return;
    // The fonts are kept in a sheet of their own, so they stay when the new one is put away.
    const fresh = await play.evaluate(`(() => {
      if (document.querySelector('#same-faces')) return false;
      const link = document.querySelector('link[rel="stylesheet"]');
      const faces = [...link.sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule)
        .map((rule) => rule.cssText.replace(/url\\("?([^")]+)"?\\)/g, (_, url) => 'url("' + new URL(url, link.href).href + '")'));
      const style = document.createElement('style');
      style.id = 'same-faces';
      style.textContent = faces.join('\\n') + ' *, *::before, *::after { animation: none !important; transition: none !important; }';
      document.head.append(style);
      return true;
    })()`);
    if (fresh) await play.wait(0.3);
    const now = await looks(play);
    await play.evaluate(`(() => {
      const style = document.createElement('style');
      style.id = 'same-old';
      style.textContent = ${JSON.stringify(oldSheet)};
      document.head.append(style);
      document.querySelector('link[rel="stylesheet"]').sheet.disabled = true;
      const more = document.querySelector('#drive-more');
      if (more) more.style.display = 'none';
    })()`);
    const before = await looks(play);
    await play.evaluate(`(() => {
      document.querySelector('link[rel="stylesheet"]').sheet.disabled = false;
      document.querySelector('#same-old').remove();
      const more = document.querySelector('#drive-more');
      if (more) more.style.display = '';
    })()`);
    const differ = [];
    if (now.length !== before.length) differ.push(`${now.length} things now, ${before.length} before: ${now.map((t) => t.name).join(' ')} / ${before.map((t) => t.name).join(' ')}`);
    else {
      for (const [i, thing] of now.entries()) {
        const old = before[i];
        if (thing.name !== old.name) differ.push(`${thing.name} stands where ${old.name} did`);
        else if (thing.at.some((v, k) => Math.abs(v - old.at[k]) > 0.5)) differ.push(`${thing.name} at ${thing.at.map((v) => v.toFixed(1))}, was ${old.at.map((v) => v.toFixed(1))}`);
        else if (thing.look !== old.look) differ.push(`${thing.name} looks ${thing.look}, was ${old.look}`);
      }
    }
    if (differ.length > 0) failures.push(`${label} at ${at}, not as ${same}: ${differ.join('; ')}`);
    else figures.push(`${label} ${at}: same as ${same}`);
  };

  /** GO, Slower, Faster, the ticket and the stars under nothing; answers their names. */
  const uncovered = (read, label, at, keys) =>
    keys.map((key) => {
      const i = read.controls.findIndex((control) => control.key === key);
      const piece = read.controls[i];
      const over = piece ? read.controls.filter((other, j) => j !== i && !other.holds.includes(i) && !piece.holds.includes(j) && meet(piece.box, other.box)) : [];
      if (!piece || over.length > 0 || piece.answers === false) failures.push(`${label} at ${at}: ${key} is ${piece ? `under ${over.map((o) => o.name).join(', ') || 'something'}` : 'not on screen'}`);
      return piece?.name === 'GO' || piece?.name === 'STOP' ? 'GO/STOP' : (piece?.name ?? key);
    });

  /** One reading on one small screen, judged; `kind` says how much may be covered. */
  const onScreen = async (label, kind, clear, screen) => {
    const at = `${screen.width}x${screen.height}`;
    const read = await screenRead(play, screen.touch);
    for (const control of read.controls) measured.add(control.key);
    const wrong = judge(read, screen);
    const m = await measure(play);
    let room = '';
    if (kind === 'building') {
      const seen = await state();
      const picture = await play.evaluate(`(() => { const b = document.querySelector('#scene').getBoundingClientRect(); return (100 * b.width * b.height) / (innerWidth * innerHeight); })()`);
      // The distance between neighbouring squares, on a table as small as a new one.
      const spot = (col, row) => seen.squares.find((s) => s.col === col && s.row === row);
      const [a, b, c] = [spot(7, 4), spot(8, 4), spot(7, 5)];
      const square = seen.board.cols <= 16 && a && b && c ? Math.min(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y)) : null;
      wrong.push(...judgeRoom({ kind, picture, square }, screen));
      room = `picture ${picture.toFixed(1)}%${square === null ? '' : `, square ${square.toFixed(1)}px`}`;
    } else if (kind !== 'screen') {
      wrong.push(...judgeRoom({ kind, free: 100 - m.cover }, screen));
      room = `${(100 - m.cover).toFixed(1)}% free`;
    }
    if (kind !== 'screen') wrong.push(...m.offLook);
    if (clear && kind !== 'screen' && kind !== 'building') wrong.push(...(await covered(m.boxes)));
    await play.shot(`${label}-${at}`);
    figures.push(`  ${label} ${at} ${room}`.trimEnd());
    if (wrong.length > 0) failures.push(`${label} at ${at}: ${wrong.join('; ')}`);
    return read;
  };

  const pressMore = () => play.evaluate(`document.querySelector('#drive-more').click()`);

  const atSmallSizes = async (label, kind, clear) => {
    for (const screen of smallSizes) {
      const at = `${screen.width}x${screen.height}`;
      await play.screen(screen);
      // The card shuts when the train runs under it: opened again, so that it is the card that is judged.
      if (label.startsWith('ideas') && !(await shown('#ideas-card'))) await play.button('#ideas-toggle');
      if (!isPhone(screen)) await sameAs(label, at);
      // The game holds its view while the cheer is up, so a picture resized under it is not a view it chose.
      const read = await onScreen(label, kind, clear && !label.endsWith('-cheer'), screen);
      const card = label.startsWith('ideas') ? '#ideas-card' : label.endsWith('-cheer') ? '#cheer' : label === 'prize' ? '#prize-message' : null;
      if (card && !read.controls.some((control) => control.key === card)) failures.push(`${label} at ${at}: measured with no ${card}`);
      if (label.startsWith('ideas')) figures.push(`    ${at} uncovered: ${uncovered(read, label, at, ['#go-stop', '[notch-down]', '[notch-up]', '#wish-card', '#prize-bar']).join(', ')}`);
      if (label.endsWith('-cheer')) figures.push(`    ${at} uncovered: ${uncovered(read, label, at, ['#go-stop', '[notch-down]', '[notch-up]', '#prize-bar']).join(', ')}`);
      // While driving, the four pieces behind More are judged too. Pressed from the page, so no game time passes.
      if (kind === 'driving' && (await shown('#drive-more'))) {
        await pressMore();
        await onScreen(`${label}-more`, kind, clear, screen);
        await pressMore();
      }
    }
    await play.screen();
  };

  /** A view with no computer limit of its own: a screen over the whole picture. */
  const view = async (label) => {
    await play.move(play.size.width / 2, play.size.height / 2);
    await play.shot(label);
    for (const key of await everyControl(play)) existing.add(key);
    await sameAs(label, size);
    await atSmallSizes(label, 'screen', false);
  };

  /**
   * Measures now and holds it to `kind`'s limits; `report` only prints. `clear: false` leaves out the
   * station and train check, for a view the player chose and for a card the player opened.
   */
  const check = async (label, { kind = 'driving', report = false, clear = true } = {}) => {
    // The pointer is moved off, so no piece is measured hovered over.
    await play.move(play.size.width / 2, play.size.height / 2);
    const m = await measure(play);
    await play.shot(label);
    const limit = LIMITS.cover[kind][size];
    figures.push(`${label} ${m.cover.toFixed(1)}% (${kind} ${limit}%), ${m.rowButtons} buttons, ${m.words} words, sizes ${m.sizes.join(' ')}, ${m.faces.join(' + ')}`);
    const wrong = [];
    if (limit !== undefined && m.cover > limit) wrong.push(`covers ${m.cover.toFixed(1)}%, more than ${limit}%: ${m.boxes.map((b) => `${b.name} ${Math.round(b.right - b.left)}x${Math.round(b.bottom - b.top)}`).join(', ')}`);
    if (m.rowButtons > LIMITS.rowButtons) wrong.push(`${m.rowButtons} buttons in the row`);
    if (kind === 'driving' && m.words > LIMITS.words) wrong.push(`${m.words} words: ${m.said.join(' / ')}`);
    if (m.sizes.length > LIMITS.typeSizes) wrong.push(`type sizes ${m.sizes.join(' ')}`);
    if (m.faces.length > LIMITS.typefaces) wrong.push(`typefaces ${m.faces.join(', ')}`);
    for (const t of m.targets) {
      if (Math.max(t.width, t.height) < LIMITS.targetLong || Math.min(t.width, t.height) < LIMITS.targetShort) wrong.push(`${t.name} is ${Math.round(t.width)}x${Math.round(t.height)}`);
    }
    wrong.push(...m.offLook);
    if (clear) wrong.push(...(await covered(m.boxes)));
    if (wrong.length > 0 && !report) failures.push(`${label}: ${wrong.join('; ')}`);
    else if (wrong.length > 0) figures.push(`  (not failed) ${label}: ${wrong.join('; ')}`);
    for (const key of await everyControl(play)) existing.add(key);
    if (!label.endsWith('-night') && !label.endsWith('-dark')) {
      await sameAs(label, size);
      await atSmallSizes(label, kind, clear);
    }
    return m;
  };

  const night = async () => {
    await play.button('#time-of-day');
    await play.wait(3);
  };
  const byDayAndNight = async (label, options) => {
    await check(`${label}-day`, options);
    await night();
    await check(`${label}-night`, options);
    await night();
  };

  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  const loop = async (west, east, north, south) => {
    const corners = [[west, north], [east, north], [east, south], [west, south], [west, north]];
    const cells = [corners[0]];
    for (const [col, row] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== row) {
        c += Math.sign(col - c);
        r += Math.sign(row - r);
        cells.push([c, r]);
      }
    }
    const points = [];
    for (const [c, r] of cells) points.push(await square(c, r));
    await play.drag(points);
  };
  const station = async (col, row) => {
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await square(col, row)));
  };
  const drive = async () => {
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(3);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
  };
  /** Set-up only: the record changed by `change`, then the page read again. */
  const writeAhead = async (change) => {
    await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      const own = record.railways.find((r) => r.id === record.player.openId);
      (${change})(record, own);
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(2);
    if ((await state()).editing) await drive();
  };
  const toRed = async () => {
    await goStop();
    if ((await state()).wish?.aboard === false) {
      await until('at the pickup', async () => (await state()).ask?.stopNow === true);
      await goStop();
      await until('aboard', async () => (await state()).wish?.aboard === true, 30, 0.1);
      await goStop();
    }
    await play.wait(1.5);
  };
  const standStill = async () => {
    if ((await play.evaluate(`document.querySelector('#go-stop').dataset.face`)) === 'stop') await goStop();
    await until('standing', async () => (await state()).train.speed === 0, 30);
    await until('the cheer over', async () => (await state()).cheer === null, 20);
    await play.wait(1);
  };
  /** A whole round of views on a railway with two wishes. */
  const rounds = async (label) => {
    assert.equal(await play.evaluate(`document.querySelectorAll('.wish-choice').length`), 1, `${label}: there are not two wishes`);
    await byDayAndNight(`${label}-standing`);
    await toRed();
    await byDayAndNight(`${label}-going`);
    await until('to red', async () => (await state()).ask?.stopNow === true);
    await check(`${label}-stop`);
    // The other screens took a moment: the train may have run past, and then comes round again.
    await until('to red again', async () => (await state()).ask?.stopNow === true);
    await goStop();
    await until('the cheer', async () => (await state()).cheer !== null, 40, 0.1);
    // The card is up for two seconds only: measured early, and it must be among what was measured.
    await play.wait(0.8);
    const cheer = await check(`${label}-cheer`, { kind: 'opened' });
    // Nor may the cheer clip the speed bar or GO's frame.
    const card = cheer.boxes.find((box) => box.name === '#cheer');
    assert.ok(card, `${label}: measured with no cheer on screen`);
    for (const piece of cheer.boxes.filter((box) => box.name === '#go-stop' || box.name.includes('gauge'))) {
      assert.ok(!(card.left < piece.right && piece.left < card.right && card.top < piece.bottom && piece.top < card.bottom), `${label}: the cheer clips ${piece.name}: ${JSON.stringify([card, piece])}`);
    }
    await standStill();
    // Whole table and Follow train are the player's own views.
    await play.button('#reset-view');
    await play.wait(3);
    await check(`${label}-whole-table`, { clear: false });
    await play.button('#follow-train');
    await play.wait(4);
    await check(`${label}-follow`, { clear: false });
    await play.button('#follow-train');
  };

  // The first screen.
  await play.scheme('light');
  await play.wait(3);
  await byDayAndNight('first');
  const lightFirst = await check('first-light');

  // A railway of one's own, from an empty table.
  await newRailway(play);
  await play.wait(1);
  // The empty table, with the message that says what to do.
  await check('building-empty', { kind: 'building', clear: false });
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await station(8, 7);
  assert.equal((await state()).stations.length, 2, 'two stations were not built');
  await check('building', { kind: 'building', clear: false });
  for (const set of ['trees', 'more', 'slope']) {
    await strip(play, set === 'trees' ? 'trees' : set === 'more' ? 'road' : 'slope');
    await check(`building-${set}`, { kind: 'building', clear: false });
  }
  await strip(play, 'station');
  await play.click(...(await square(7, 2)));
  await play.wait(3.5);
  await check('building-picked-station', { kind: 'building', clear: false });
  await drive();
  await writeAhead((record) => (record.player.stars = 2));
  const lightTwo = await check('two-wishes-light');
  // My railways and My prizes, opened standing.
  await play.button('#my-railways');
  await play.wait(0.5);
  await view('railways');
  await play.button('#railways-back');
  await play.button('#prize-bar');
  await play.wait(0.5);
  await view('prizes');
  await play.button('#prize-close');
  await rounds('own');
  // The Ideas card open while standing, with the two wishes still on screen.
  await play.button('#ideas-toggle');
  await play.wait(0.5);
  const standing = await check('ideas-standing', { kind: 'opened', clear: false });
  for (const piece of ['#ideas-card', '#wish-card']) assert.ok(standing.boxes.some((box) => box.name === piece), `${piece} is not on screen with Ideas open`);
  await play.button('#idea-close');

  // A press on Railways while the train moves says why, and opens nothing.
  await goStop();
  await play.wait(1);
  await play.button('#my-railways');
  await play.wait(0.5);
  assert.equal(await shown('#railways-screen'), false, 'My railways opened over a moving train');
  assert.equal(await text('#gate-note'), 'Press STOP first.');
  await check('refused', { clear: false });
  await play.button('#prize-bar');
  assert.equal(await shown('#prize-screen'), false, 'My prizes opened over a moving train');
  await play.wait(3.5);
  assert.equal(await shown('#gate-note'), false, 'the line stayed');

  // Ideas opened while the train runs.
  await play.button('#ideas-toggle');
  await play.wait(0.5);
  assert.equal(await play.evaluate(`getComputedStyle(document.querySelector('#ideas-card')).visibility === 'visible' && !document.querySelector('#ideas-card').hidden`), true, 'the Ideas card is not on screen');
  const open = await check('ideas', { kind: 'opened', clear: false });
  assert.ok(open.boxes.some((box) => box.name === '#ideas-card'), 'the Ideas card was not measured');
  // With the card open, a press on Railways still says why nothing opens.
  await play.button('#my-railways');
  await play.wait(0.3);
  assert.equal(await shown('#railways-screen'), false, 'My railways opened over a moving train');
  assert.equal(await play.evaluate(`getComputedStyle(document.querySelector('#gate-note')).visibility === 'visible' && !document.querySelector('#gate-note').hidden`), true, 'with Ideas open the refusal is not on screen');
  assert.equal(await text('#gate-note'), 'Press STOP first.');
  if (await shown('#ideas-card')) await play.button('#idea-close');
  await standStill();

  // The 40x24 table: the stars written ahead, the prizes below them already said.
  await writeAhead((record) => {
    record.player.stars = 140;
    // Its sticker won already, so that its words do not come up over the big table's cheer.
    record.player.stickers = [...new Set([...record.player.stickers, 'two_stations'])];
    record.player.prizesOpened = ['table-1', 'engine-blue', 'table-2', 'engine-red', 'table-3'];
  });
  await newRailway(play);
  await play.wait(1);
  assert.deepEqual((await state()).board, { cols: 40, rows: 24 });
  await loop(1, 38, 1, 21);
  await station(20, 1);
  await station(20, 21);
  // A table bigger than a new one has a set of pieces for moving about it.
  await strip(play, 'whole');
  await check('building-table', { kind: 'building', clear: false });
  await drive();
  await play.button('#prize-bar');
  await play.wait(0.5);
  await view('prizes-all');
  await play.button('#prize-close');
  await rounds('big');

  // A request to build: one station, two deliveries already made.
  await newRailway(play);
  await play.wait(1);
  await loop(1, 38, 1, 21);
  await station(20, 1);
  await drive();
  await writeAhead((record, own) => {
    own.towns = { [JSON.parse(own.drawing).layout.structures[0].id]: 2 };
    own.builder = { seen: [], since: 0, fresh: null };
  });
  assert.equal(await shown('#build-ask'), true, 'no request on the ticket');
  await byDayAndNight('request');

  // A new prize: nine stars written ahead, one delivery, the banner.
  await play.evaluate('localStorage.clear()');
  await play.reopen();
  await play.wait(1);
  await newRailway(play);
  await play.wait(1);
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await drive();
  await writeAhead((record) => (record.player.stars = 9));
  play.autoHooray = false;
  await toRed();
  await until('to red', async () => (await state()).ask?.stopNow === true);
  await goStop();
  await until('the banner', async () => (await shown('#prize-message')), 40, 0.1);
  await play.wait(2.5);
  const won = await check('prize', { kind: 'opened' });
  assert.ok(won.boxes.some((box) => box.name === '#prize-message'), 'the prize was measured with no banner on screen');
  await play.button('#prize-hooray');
  play.autoHooray = true;
  // A question box, by itself: six railways, New, one picked.
  await writeAhead((record) => {
    const [first] = record.railways;
    for (let n = record.railways.length; n < 6; n += 1) record.railways.push({ ...first, id: `copy-${n}` });
  });
  await play.button('#build-mine');
  await play.wait(1);
  // Something changed since the last ride, so the way back to it is a piece of the More set.
  await strip(play, 'trees');
  await play.click(...(await square(2, 2)));
  await strip(play, 'road');
  assert.equal(await shown('#edit-last-ride'), true, 'no Last ride piece');
  await check('building-last-ride', { kind: 'building', clear: false });
  await play.button('#build-more-new');
  await play.button('#railways-list .railway-card:not(:disabled)');
  await play.wait(1);
  const asked = await measure(play);
  await play.shot('question');
  const box = coverOf(asked.boxes.filter((b) => b.name === '#railways-ask'), asked.width, asked.height);
  figures.push(`question box ${box.toFixed(1)}% (${LIMITS.cover.question[size]}%)`);
  if (!(box > 0 && box <= LIMITS.cover.question[size])) failures.push(`question box covers ${box.toFixed(1)}%`);
  await view('question');
  await play.button('#railways-no');
  await play.button('#railways-back');
  if ((await state()).editing) await drive();

  // The computer set to dark, storage cleared: every piece as in the light one.
  await play.evaluate('localStorage.clear()');
  await play.scheme('dark');
  await play.reopen();
  await play.wait(3);
  const darkFirst = await check('first-dark');
  assert.deepEqual(darkFirst.colours, lightFirst.colours, 'the first screen changed with the computer’s dark setting');
  await newRailway(play);
  await play.wait(1);
  await loop(4, 11, 2, 7);
  await station(7, 2);
  await station(8, 7);
  await drive();
  await writeAhead((record) => (record.player.stars = 2));
  const darkTwo = await check('two-wishes-dark');
  assert.deepEqual(darkTwo.colours, lightTwo.colours, 'the two-wish screen changed with the computer’s dark setting');
  await play.scheme('light');

  for (const key of await everyControl(play)) existing.add(key);
  for (const key of existing) if (!measured.has(key)) failures.push(`${key} was in no view: add a view that shows it`);

  console.log(`${size}\n${figures.join('\n')}`);
  assert.deepEqual(failures, [], failures.join('\n'));
}
