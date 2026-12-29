/** The game picture starts at the top of the window and fills it: no black band. */
import assert from 'node:assert/strict';

export default async function firstPicture(play) {
  const box = await play.evaluate(`(() => {
    const { top, left, width, height } = document.querySelector('canvas#scene').getBoundingClientRect();
    return { top, left, width, height, innerWidth, innerHeight };
  })()`);
  assert.deepEqual(box, { top: 0, left: 0, width: play.size.width, height: play.size.height, innerWidth: play.size.width, innerHeight: play.size.height });
  await play.shot('opening-view');
}
