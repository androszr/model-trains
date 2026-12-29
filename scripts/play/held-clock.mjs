/**
 * A game clock held still and let go by whole pictures, so two loads of the game show the same moment. Injected before
 * the page's scripts, over the harness's own clock. Used by the picture check (`look/same.mjs`) and `look.mjs`.
 */

// The game's clock stands still but for the steps the check asks for, one for each picture drawn: the cars, the train,
// the camera and the daylight are then at the same moment in both games, however long either took to get ready.
export const CLOCK = `(() => {
  const frame = window.requestAnimationFrame.bind(window);
  let now = 0;
  window.__steps = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => frame(() => callback(now));
  const tick = () => {
    if (window.__steps > 0) {
      window.__steps -= 1;
      now += 1000 / 60;
    }
    frame(tick);
  };
  frame(tick);
})();`;

/** Lets the game's clock go on by `seconds` exactly, then holds it again. */
export async function step(chrome, seconds) {
  await chrome.evaluate(`window.__steps = ${Math.round(seconds * 60)}`);
  await chrome.wait(seconds);
  while ((await chrome.evaluate('window.__steps')) > 0) await chrome.wait(0.1);
  // A picture of the last step.
  await chrome.wait(0.1);
}
