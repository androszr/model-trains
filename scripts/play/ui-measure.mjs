/**
 * Measures the controls on the screen: how much of the picture lies under them, how many buttons, words,
 * type sizes and typefaces they use, how small their targets are and whether any of them left the look
 * (a rounded corner, a blurred shadow, a gradient, a see-through piece). `ui-limits.mjs` plays with it;
 * the limits are one table here, the charter's own numbers.
 */

export const LIMITS = {
  /** Percent of the picture under controls, at the smaller screen and the larger. */
  cover: {
    driving: { '1280x720': 11, '1440x900': 8 },
    opened: { '1280x720': 13, '1440x900': 10 },
    building: { '1280x720': 12.5, '1440x900': 10 },
    /** A question box by itself. */
    question: { '1280x720': 10, '1440x900': 10 },
  },
  rowButtons: 12,
  words: 25,
  typeSizes: 5,
  typefaces: 2,
  /** A target is at least this long one way, and this long the other. */
  targetLong: 56,
  targetShort: 40,
};

/** Every piece that is a control; signs over the table are not counted. */
export const CONTROLS = [
  '#throttle button',
  '#throttle-gauge .gauge-speed',
  '#wish-card',
  '.wish-choice',
  '#prize-bar',
  '#ideas-card',
  '#save-note',
  '#idea-note',
  '#cheer',
  '#build-bar',
  '#railways-ask',
  '#prize-message',
  '#prize-shelf',
  '#message',
];

const STEP = 4;

/** Percent of a `width` x `height` picture under `boxes`, overlaps counted once, on a 4 px raster. */
export function coverOf(boxes, width, height) {
  let hit = 0;
  let all = 0;
  for (let y = STEP / 2; y < height; y += STEP) {
    for (let x = STEP / 2; x < width; x += STEP) {
      all += 1;
      if (boxes.some((b) => x >= b.left && x < b.right && y >= b.top && y < b.bottom)) hit += 1;
    }
  }
  return all === 0 ? 0 : (100 * hit) / all;
}

/** Runs in the page: handed the selectors, answers what every visible control looks like. */
function inPage(selectors) {
  const seen = (el) => !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  // How far the outline, the foot and any frame reach beyond the box.
  const reach = (style) => {
    const out = { left: 0, top: 0, right: 0, bottom: 0 };
    for (const shadow of style.boxShadow === 'none' ? [] : style.boxShadow.split(/,(?![^(]*\))/)) {
      if (/\binset\b/.test(shadow)) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = shadow.replace(/[a-z-]+\([^)]*\)/g, '').match(/-?[\d.]+px/g)?.map(parseFloat) ?? [];
      out.left = Math.max(out.left, blur + spread - x);
      out.right = Math.max(out.right, blur + spread + x);
      out.top = Math.max(out.top, blur + spread - y);
      out.bottom = Math.max(out.bottom, blur + spread + y);
    }
    if (style.outlineStyle !== 'none') {
      const edge = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      for (const side of Object.keys(out)) out[side] = Math.max(out[side], edge);
    }
    return out;
  };
  const elements = [...new Set(selectors.flatMap((selector) => [...document.querySelectorAll(selector)].map((el) => el)))].filter(seen);
  const name = (el) => (el.id ? `#${el.id}` : (el.dataset.action ?? el.dataset.sound ?? el.className) || el.tagName.toLowerCase());
  const boxes = [];
  const colours = [];
  const offLook = [];
  const targets = [];
  for (const el of elements) {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const out = reach(style);
    boxes.push({ name: name(el), left: rect.left - out.left, top: rect.top - out.top, right: rect.right + out.right, bottom: rect.bottom + out.bottom });
    colours.push([name(el), style.color, style.backgroundColor, style.boxShadow, style.borderColor].join('|'));
    for (const part of [el, ...el.querySelectorAll('*')].filter(seen)) {
      const s = getComputedStyle(part);
      const who = `${name(el)} ${part === el ? '' : part.tagName.toLowerCase()}`.trim();
      if (['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].some((key) => parseFloat(s[key]) > 0)) offLook.push(`${who}: rounded corner`);
      const blurred = (s.boxShadow === 'none' ? [] : s.boxShadow.split(/,(?![^(]*\))/)).some((shadow) => (parseFloat(shadow.replace(/[a-z-]+\([^)]*\)/g, '').match(/-?[\d.]+px/g)?.[2]) || 0) > 0);
      if (blurred || /blur|drop-shadow/.test(`${s.filter} ${s.textShadow === 'none' ? '' : 'blur'}`)) offLook.push(`${who}: blurred shadow`);
      // The stripes of a dashed or drawn edge are not a gradient on a piece.
      if (/gradient/.test(s.backgroundImage) && el.id !== 'build-bar') offLook.push(`${who}: gradient`);
    }
    const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(style.backgroundColor)?.[1];
    if (Number(style.opacity) < 1 || (alpha !== undefined && Number(alpha) < 1)) offLook.push(`${name(el)}: see-through`);
    if (el.tagName === 'BUTTON') targets.push({ name: name(el), width: rect.width, height: rect.height });
  }
  const sizes = new Set();
  const faces = new Set();
  let words = 0;
  const said = [];
  for (const el of elements) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement;
      const text = walk.currentNode.data.trim();
      if (!text || !seen(parent) || parent.closest('.sr-only, .wish-say, .cap, #idea-slots, title, symbol')) continue;
      if (parent.getBoundingClientRect().width < 3) continue;
      const style = getComputedStyle(parent);
      sizes.add(parseFloat(style.fontSize));
      faces.add(style.fontFamily.split(',')[0].replace(/["']/g, '').trim());
      words += text.split(/\s+/).length;
      said.push(text);
    }
  }
  return {
    width: innerWidth,
    height: innerHeight,
    boxes,
    rowButtons: [...document.querySelectorAll('#throttle button')].filter(seen).length,
    words,
    said,
    sizes: [...sizes].sort((a, b) => a - b),
    faces: [...faces],
    targets,
    offLook: [...new Set(offLook)],
    colours,
  };
}

/** What the controls on the screen take and use now. */
export async function measure(play) {
  const read = await play.evaluate(`(${inPage})(${JSON.stringify(CONTROLS)})`);
  return { ...read, cover: coverOf(read.boxes, read.width, read.height) };
}
