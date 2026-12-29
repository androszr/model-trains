/**
 * The close opening view, Follow train from far away, and ten restarts after moving the view, played with real
 * mouse and key input. The read-out is only used to find squares and to check what happened; whether a restart
 * came up blank is judged from the picture itself. It opens the ready-made railway from My railways, only
 * ever in this script's own throwaway profile.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const MIN_TRAIN_PX = 150;
/** With a wish on, the opening view holds the flag too, so the train is a little smaller. */
const MIN_OPENING_PX = 100;
const BLANK_UNDER_COLOURS = 8;
const RESTARTS = 10;

/** How many different colours (5 bits a channel) the middle of the picture, between the panels, holds. */
async function colours(play, path) {
  const data = readFileSync(path).toString('base64');
  return play.evaluate(`(async () => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,${data}';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const paint = canvas.getContext('2d', { willReadFrequently: true });
    paint.drawImage(image, 0, 0);
    const middle = paint.getImageData(image.width * 0.25, image.height * 0.25, image.width * 0.5, image.height * 0.45).data;
    const seen = new Set();
    for (let i = 0; i < middle.length; i += 4) seen.add(((middle[i] >> 3) << 10) | ((middle[i + 1] >> 3) << 5) | (middle[i + 2] >> 3));
    return seen.size;
  })()`);
}

/** What is wrong with the train on screen, or `null`: it must be long, inside the window and clear of the panels. */
async function trainProblem(play, label, least = MIN_TRAIN_PX) {
  const box = (await play.state()).train.screenBox;
  if (!box) return `${label}: no train on screen`;
  const long = Math.max(box.width, box.height);
  console.log(`${label}: train ${Math.round(box.width)}x${Math.round(box.height)} px at ${Math.round(box.x)},${Math.round(box.y)}`);
  if (long < least) return `${label}: the train is only ${Math.round(long)} px long`;
  const { width, height } = play.size;
  if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) return `${label}: the train runs off the window`;
  // Three points along the box's middle: nothing but the drawing may be over them.
  const covered = await play.evaluate(`[0.15, 0.5, 0.85].filter((at) =>
    document.elementFromPoint(${box.x} + ${box.width} * at, ${box.y} + ${box.height} * (1 - at))?.id !== 'scene').length`);
  return covered > 0 ? `${label}: a panel covers the train` : null;
}

/** Moves the view far from where it opened, a different way each turn. */
async function moveView(play, turn) {
  const { width, height } = play.size;
  const middle = [width / 2, height / 2];
  const way = turn % 4;
  if (way === 0) await play.drag([middle, [width / 2 + 260, height / 2 + 160]]);
  else if (way === 1) for (let i = 0; i < 6; i++) await play.wheel(width * 0.6, height * 0.4, 240);
  else if (way === 2) await play.drag([middle, [width / 2 - 250, height / 2 - 120]], { button: 'right' });
  else await play.drag([middle, [width / 2 + 220, height / 2 + 150]], { button: 'right' });
  await play.wait(1.5);
}

/** Squares with no track on or beside them and nothing over them, nearest the middle of the window first. */
function freeSquares(play, state) {
  const taken = new Set(state.pieces.map((piece) => `${piece.col},${piece.row}`));
  const near = ({ col, row }) => [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => taken.has(`${col + dc},${row + dr}`)));
  const { width, height } = play.size;
  const inView = ({ x, y }) => x > 20 && x < width - 20 && y > 20 && y < height - 20;
  const far = ({ x, y }) => Math.hypot(x - width / 2, y - height / 2);
  return state.squares.filter((square) => !square.covered && inView(square) && !near(square)).sort((a, b) => far(a) - far(b));
}

const ownOpen = (play) => play.evaluate(`Boolean(JSON.parse(localStorage.getItem('model-trains.railways'))?.player.openId)`);

/** Plants a tree and presses Done, so the railway on the table is one of the player's own. */
async function smallEdit(play) {
  // From the whole table, so there are free squares to click; the view is moved again afterwards.
  await play.button('#reset-view');
  await play.wait(1.5);
  await play.key('b');
  // The single Tree tool is off the building screen: it is picked where it is kept.
  await play.evaluate(`document.querySelector('[data-tool="tree"]').click()`);
  const free = freeSquares(play, await play.state());
  assert.ok(free.length > 0, 'no free square is in view to edit');
  for (const square of free.slice(0, 3)) await play.click(square.x, square.y);
  await play.key('b');
  await play.wait(1);
  assert.equal(await ownOpen(play), true, 'the edit did not make a railway of the player\'s own');
}

export default async function camera(play) {
  const problems = [];
  const note = (problem) => {
    if (problem) problems.push(problem);
  };
  const { width, height } = play.size;

  await play.wait(1);
  await play.shot('opening');
  assert.ok((await play.state()).flag, 'no flag at opening');
  note(await trainProblem(play, 'opening', MIN_OPENING_PX));

  // Far out, then Follow train.
  await play.drag([
    [width / 2, height / 2],
    [width / 2 + 120, height / 2 + 80],
  ]);
  for (let i = 0; i < 8; i++) await play.wheel(width / 2, height / 2, 240);
  await play.wait(1);
  await play.shot('far-out');
  const far = (await play.state()).train.screenBox;
  if (far && Math.max(far.width, far.height) >= MIN_TRAIN_PX) note(`the wheel did not take the view far out: the train is ${Math.round(far.width)} px`);
  await play.button('#follow-train');
  await play.wait(2);
  await play.shot('followed');
  note(await trainProblem(play, 'followed'));
  await play.button('#follow-train');

  await play.button('#reset-view');
  await play.wait(1.5);
  await play.shot('whole-table');

  let blank = 0;
  for (let turn = 0; turn < RESTARTS; turn++) {
    const shipped = turn % 2 === 0;
    if (shipped) await smallEdit(play);
    await moveView(play, Math.floor(turn / 2));
    if (shipped) {
      await play.button('#my-railways');
      await play.button('#railways-list .railway-card');
    }
    else await play.reopen();
    await play.wait(1);
    const name = `restart-${turn + 1}-${shipped ? 'shipped' : 'reload'}`;
    const count = await colours(play, await play.shot(name));
    console.log(`${name}: ${count} colours`);
    if (count < BLANK_UNDER_COLOURS) blank++;
  }
  console.log(`${width}x${height} RESTARTS ${RESTARTS} BLANK ${blank}`);
  assert.equal(blank, 0, `${blank} restarts came up blank`);
  assert.deepEqual(problems, []);
}
