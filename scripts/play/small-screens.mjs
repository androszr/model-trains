/**
 * The small screens every view is tried on, the limits each is held to, and the judging of one reading
 * (`screenRead` in `ui-measure.mjs`): what is off the edge, over another, too small to press, too small to
 * read, or covering too much. Pure; `ui-limits.mjs` and `phone.mjs` play with it.
 */

/** Each play's own size brings its own list, so each helper sees every form and a Review & merge sees all. */
export const SMALL = {
  '1280x720': [
    { width: 360, height: 640, touch: true },
    { width: 640, height: 360, touch: true },
    { width: 640, height: 280, touch: true },
    { width: 820, height: 1180, touch: true },
    { width: 1024, height: 600, touch: false },
  ],
  '1440x900': [
    { width: 390, height: 844, touch: true },
    { width: 390, height: 664, touch: true },
    { width: 667, height: 375, touch: true },
    { width: 844, height: 390, touch: true },
    { width: 844, height: 340, touch: true },
    { width: 1180, height: 820, touch: true },
  ],
};

export const PHONE_LIMITS = {
  /** Percent of the picture free of controls: driving, and with a card open. */
  free: { driving: 67, opened: 58 },
  /** Percent of the window the picture keeps while building, upright and on its side. */
  picture: { upright: 65, side: 55 },
  /** A board square on screen, in pixels, on a table as small as a new one. */
  square: 18,
  /** The one size too low for the others: a small phone on its side with the browser's bars showing. */
  lowest: { width: 640, height: 280, free: { driving: 64, opened: 46 }, picture: { side: 55 } },
  /** A finger's room, each way. */
  finger: 44,
  /** The smallest letters. */
  type: 14,
};

export const isPhone = ({ width, height }) => width <= 704 || height <= 480;
export const onItsSide = ({ height }) => height <= 480;

/** The limits of `screen`: the lowest has its own free shares. */
export function limitsFor(screen) {
  const lowest = screen.width === PHONE_LIMITS.lowest.width && screen.height === PHONE_LIMITS.lowest.height;
  return {
    free: lowest ? PHONE_LIMITS.lowest.free : PHONE_LIMITS.free,
    picture: lowest ? PHONE_LIMITS.lowest.picture.side : PHONE_LIMITS.picture[onItsSide(screen) ? 'side' : 'upright'],
    square: PHONE_LIMITS.square,
  };
}

/** Half a pixel of rounding is forgiven everywhere. */
const SLACK = 0.5;

/** `box` is whole inside a window of `width` by `height`; `across` asks only about left and right. */
export function whole(box, width, height, across = false) {
  const sideways = box.left >= -SLACK && box.right <= width + SLACK;
  return across ? sideways : sideways && box.top >= -SLACK && box.bottom <= height + SLACK;
}

/** Two boxes share some of the picture; touching is not meeting. */
export const meet = (a, b) => a.left < b.right - SLACK && b.left < a.right - SLACK && a.top < b.bottom - SLACK && b.top < a.bottom - SLACK;

const bigEnough = (reach) => reach.width >= PHONE_LIMITS.finger - SLACK && reach.height >= PHONE_LIMITS.finger - SLACK;

/**
 * What is wrong with one reading on `screen`: `{ width, height, controls, words }`, each control with its
 * `box`, the indices it `holds`, whether it `answers` at its middle and corners, and the `reach` a finger has.
 */
export function judge(read, screen) {
  const wrong = [];
  if (read.width !== screen.width) wrong.push(`the page is ${read.width} wide, not ${screen.width}`);
  read.controls.forEach((control, i) => {
    if (!whole(control.box, read.width, read.height, control.scrolls)) wrong.push(`${control.name} is off the edge`);
    if (control.reached === false) wrong.push(`${control.name} cannot be scrolled to whole`);
    if (control.wayOut === false) wrong.push(`${control.name}, the way out, is out of view`);
    if (control.answers === false) wrong.push(`${control.name} does not answer a press on it`);
    if (screen.touch && control.reach && !bigEnough(control.reach)) wrong.push(`${control.name} takes a finger only ${Math.round(control.reach.width)}x${Math.round(control.reach.height)}`);
    read.controls.slice(i + 1).forEach((other, k) => {
      const j = i + 1 + k;
      // In a box that scrolls, what scrolls goes under the way out, which stays put.
      if ((control.scrolls && control.stuck) || (other.scrolls && other.stuck)) return;
      if (control.holds.includes(j) || other.holds.includes(i)) return;
      if (meet(control.box, other.box)) wrong.push(`${control.name} lies over ${other.name}`);
    });
  });
  for (const word of read.words) {
    if (word.size < PHONE_LIMITS.type) wrong.push(`"${word.text}" is ${word.size}px`);
    if (word.spills) wrong.push(`"${word.text}" is wider than ${word.piece}`);
  }
  return [...new Set(wrong)];
}

/** Too much covered, on a phone: `free` in percent for a `driving` or `opened` view, the picture and a square while building. */
export function judgeRoom({ kind, free, picture, square }, screen) {
  if (!isPhone(screen)) return [];
  const limits = limitsFor(screen);
  const wrong = [];
  if (limits.free[kind] !== undefined && free < limits.free[kind]) wrong.push(`${free.toFixed(1)}% free, less than ${limits.free[kind]}%`);
  if (kind === 'building' && picture < limits.picture) wrong.push(`the picture is ${picture.toFixed(1)}% while building, less than ${limits.picture}%`);
  if (kind === 'building' && square !== null && square !== undefined && square < limits.square) wrong.push(`a square is ${square.toFixed(1)}px, less than ${limits.square}`);
  return wrong;
}
