/**
 * Nothing covered, played with a real mouse only: no station and no train under a button or the driving
 * panel, and a station in front of the standing train seen through. The ready-made railway's opening and
 * first ride; from cleared storage a loop with a station north and one south, its wish finished inside ten
 * minutes; then the three bigger tables (the star count written ahead, set-up only). The read-out is only
 * used to aim and to check.
 */
import assert from 'node:assert/strict';
import { newRailway } from './helpers.mjs';

const RECORD = 'model-trains.railways';
const PANELS = ['#wish-card', '.wish-choice', '#prize-bar', '#throttle button', '#throttle-gauge .gauge-speed', '#save-note'];
/** The bigger tables: the stars that open each, and what has been said by then. */
const TABLES = [
  { cols: 20, rows: 12, stars: 10, said: ['table-1'] },
  { cols: 28, rows: 16, stars: 50, said: ['table-1', 'engine-blue', 'table-2'] },
  { cols: 40, rows: 24, stars: 140, said: ['table-1', 'engine-blue', 'table-2', 'engine-red', 'table-3'] },
];

export default async function nothingCovered(play) {
  const { width, height } = play.size;
  const state = () => play.state();
  const clock = () => play.evaluate('performance.now() / 1000');
  const goStop = () => play.button('#go-stop');
  const panels = () =>
    play.evaluate(`${JSON.stringify(PANELS)}.flatMap((selector) => [...document.querySelectorAll(selector)]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => { const r = el.getBoundingClientRect(); return { name: selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }))`);
  /** What lies under a panel now: `station-1 under #throttle`. */
  const offenders = async (read) => {
    const boxes = [...read.stationBoxes.map((s) => ({ what: s.id, box: s.box }))];
    if (read.train.screenBox) boxes.push({ what: 'train', box: read.train.screenBox });
    const found = [];
    for (const panel of await panels()) {
      for (const { what, box } of boxes) {
        if (box.x < panel.right && panel.left < box.x + box.width && box.y < panel.bottom && panel.top < box.y + box.height) found.push(`${what} under ${panel.name}`);
      }
    }
    return found;
  };
  const clear = async (label) => {
    const read = await state();
    assert.ok(read.stationBoxes.length >= 1, `${label}: no station boxes`);
    assert.ok(read.train.screenBox, `${label}: no train`);
    assert.deepEqual(await offenders(read), [], label);
    return read;
  };

  let before = [];
  /** One second on: nothing may lie under a panel in two looks in a row. The cheer is its own picture. */
  const tick = async (label) => {
    await play.wait(1);
    const read = await state();
    if (read.cheer !== null) {
      before = [];
      return read;
    }
    const now = await offenders(read);
    const stayed = now.filter((found) => before.includes(found));
    if (stayed.length > 0) await play.shot(`covered-${label}`);
    assert.deepEqual(stayed, [], `${label}: covered for two looks running`);
    before = now;
    return read;
  };

  /**
   * Drives the wishes as a player does, a look every second, until a whole lap is run, a wish is
   * delivered and the train has stood at each station of `shots`. Answers the seconds to the delivery.
   */
  const drive = async (label, { lap, south, stations }) => {
    const started = await clock();
    const from = (await state()).train.travelled;
    const stood = new Set();
    let delivered = null;
    before = [];
    let pictured = false;
    await goStop();
    for (let looks = 0; ; looks += 1) {
      assert.ok(looks < 900, `${label}: the lap, the delivery or a stop never happened (stood at ${[...stood].join(', ')})`);
      let read = await tick(label);
      if (looks === 4) await play.shot(`${label}-going`);
      if (read.cheer !== null) {
        delivered ??= (await clock()) - started;
        continue;
      }
      if (read.ask?.stopNow && read.train.speed > 0) {
        const at = read.wish.aboard ? read.wish.to : read.wish.from;
        // At the near station the train is stopped well along the platform, as for the gold star, so the roof is beside it.
        for (let i = 0; i < 100 && at === south && read.ask?.stopNow && read.stop && read.stop.end - read.stop.nose > 1.4; i += 1) {
          await play.wait(0.1);
          read = await state();
        }
        await goStop();
        for (let i = 0; i < 30 && (await state()).train.speed > 0; i += 1) await play.wait(0.25);
        // The cheer is over in two seconds: see it before the wait. A stop that delivered is the cheer's own
        // picture, its view still on the way back from the new house when it ends.
        const cheered = (await state()).cheer !== null;
        await play.wait(2);
        read = await state();
        if (cheered || read.cheer !== null) delivered ??= (await clock()) - started;
        else await clear(`${label}: standing at ${at}`);
        await play.shot(`${label}-stopped-${at}`);
        stood.add(at);
        // The ride view looks down steeply on the near station, so its roof may stand clear of the train. Follow
        // train brings the engine to the middle, where the roof is in front of it: then it must be seen through.
        if (at === south) {
          await play.button('#follow-train');
          // Coming in from a big table's far view takes a few seconds.
          let followed = await state();
          for (let i = 0; i < 12 && !followed.fadedStations.includes(south); i += 1) {
            await play.wait(1);
            followed = await state();
          }
          if (!followed.fadedStations.includes(south)) await play.shot(`${label}-follow-not-faded`);
          assert.ok(followed.fadedStations.includes(south), `${label}: the station in front of the standing train is solid (${JSON.stringify(followed.fadedStations)})`);
          if (!pictured) await play.shot(`${label}-faded`);
          pictured = true;
          await play.button('#follow-train');
        } else if (stood.has(south)) {
          assert.ok(!read.fadedStations.includes(south), `${label}: a station the train has left is still seen through`);
        }
        await play.wait(2);
      } else if (read.train.speed === 0) {
        await goStop();
      }
      if (delivered !== null && read.train.travelled - from >= lap && stations.every((id) => stood.has(id))) break;
    }
    // Come to rest, so the next checks look at a standing train.
    for (let i = 0; i < 3 && (await state()).train.speed > 0; i += 1) {
      await goStop();
      await play.wait(3);
    }
    for (let i = 0; i < 20 && (await state()).cheer !== null; i += 1) await play.wait(1);
    return delivered;
  };

  const square = async (col, row) => {
    const found = await play.square(col, row);
    return [found.x, found.y];
  };
  /** A loop one square in from the edges with a station on its north side and one on its south. */
  const build = async (cols, rows) => {
    await newRailway(play);
    await play.wait(1);
    const made = await state();
    assert.equal(made.editing, true, 'building did not open');
    assert.deepEqual(made.board, { cols, rows });
    const [west, east, north, south] = [1, cols - 2, 1, rows - 3];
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
    await play.button('#build-bar [data-row="station"]');
    await play.click(...(await square(Math.floor(cols / 2), north)));
    await play.click(...(await square(Math.floor(cols / 2), south)));
    const built = await state();
    assert.equal(built.stations.length, 2, 'two stations were not built');
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(3);
    assert.equal((await state()).editing, false, 'DRIVE was refused');
    return { lap: built.pieces.length, south: built.stations[1].id, stations: built.stations.map((s) => s.id) };
  };
  const wholeTable = async (label) => {
    await play.button('#reset-view');
    await play.wait(3);
    await clear(`${label}: Whole table`);
    await play.shot(`${label}-whole-table`);
  };

  // The ready-made railway: the opening and the first ride.
  await play.wait(3);
  await clear('the ready-made opening');
  await play.shot('ready-made-opening');
  const ready = await state();
  const readyFirst = ready.wish.to;
  await drive('ready-made', { lap: 0, south: null, stations: [readyFirst] });
  await wholeTable('ready-made');

  // From cleared storage, an empty table of one's own.
  const from = await clock();
  const small = await build(16, 10);
  const opened = await clear('16x10 opening');
  const box = opened.train.screenBox;
  await play.shot('16x10-opening');
  assert.ok(box.width >= 120 || box.height >= 120, `the train is small on 16x10: ${JSON.stringify(box)}`);
  const driveAt = await clock();
  const took = await drive('16x10', small);
  const whole = driveAt - from + took;
  assert.ok(whole < 600, `building and finishing a wish took ${whole} s`);

  // The person's own view stays put; GO gives the clear one back.
  await play.wheel(width / 2, height / 2, -900);
  await play.wait(2);
  const moved = await play.square(8, 5);
  await play.wait(3);
  const still = await play.square(8, 5);
  assert.ok(Math.hypot(still.x - moved.x, still.y - moved.y) < 2, 'the view moved on after the person took it');
  await goStop();
  await play.wait(4);
  await clear('16x10: GO after zooming');
  await goStop();
  await play.wait(4);

  // A window of another size and back.
  await play.resize(width === 1280 ? 1440 : 1280, width === 1280 ? 900 : 720);
  await play.wait(2);
  await clear('16x10: after a resize');
  await play.resize(width, height);
  await play.wait(2);
  await clear('16x10: back to size');

  await wholeTable('16x10');
  // Night and day again, the windows still lit after being seen through.
  await play.button('#time-of-day');
  await play.wait(4);
  assert.equal(await play.evaluate(`document.querySelector('#time-of-day .label').textContent`), 'Night');
  await goStop();
  for (let i = 0; i < 8; i += 1) await tick('16x10-night');
  await play.shot('16x10-night');
  await goStop();
  await play.wait(3);
  // A quick train may have earned the bigger table by now: its message is pressed away, and the table it
  // brings opens at day again.
  if (await play.evaluate(`document.querySelector('#prize-message').getClientRects().length > 0`)) {
    // Pressed by hand: the run's own pressing would do it in the middle of the next click.
    play.autoHooray = false;
    await play.button('#prize-hooray');
    play.autoHooray = true;
    await play.wait(3);
  }
  if (await play.evaluate(`document.querySelector('#time-of-day .label').textContent === 'Night'`)) await play.button('#time-of-day');
  await play.wait(4);
  assert.equal(await play.evaluate(`document.querySelector('#time-of-day .label').textContent`), 'Day');
  await play.shot('16x10-day-again');
  await clear('16x10: day again');

  const engine = [`16x10 ${Math.round(box.width)}x${Math.round(box.height)}`];
  for (const table of TABLES) {
    const label = `${table.cols}x${table.rows}`;
    // Set-up only: the stars written ahead, the prizes below them already said.
    await play.evaluate(`(() => {
      const record = JSON.parse(localStorage.getItem('${RECORD}'));
      record.player.stars = ${table.stars};
      record.player.prizesOpened = ${JSON.stringify(table.said)};
      localStorage.setItem('${RECORD}', JSON.stringify(record));
    })()`);
    await play.refresh();
    await play.wait(2);
    if ((await state()).editing) {
      await play.button('#build-bar [data-row="drive"]');
      await play.wait(2);
    }
    const big = await build(table.cols, table.rows);
    const first = await clear(`${label} opening`);
    engine.push(`${label} ${Math.round(first.train.screenBox.width)}x${Math.round(first.train.screenBox.height)}`);
    await play.shot(`${label}-opening`);
    await drive(label, big);
    await wholeTable(label);
  }

  console.log(`${width}x${height}: built and delivered in ${whole.toFixed(1)} s; train at opening ${engine.join(', ')}`);
}
