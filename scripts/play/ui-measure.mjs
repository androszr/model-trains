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

/**
 * Runs in the page: every button, field and piece (in the open dialog, or its question, when there is one),
 * where it stands, what it holds, whether a press on it reaches it and how far a finger may miss it, the
 * words in it, and a name for each control the page has at all. The retired edit panel is left out.
 */
function screenInPage(fingers) {
  const seen = (el) => !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const retired = (el) => Boolean(el.closest('#edit, #edit-toggle'));
  const SELECTOR = 'button, input, .piece';
  const key = (el) => {
    if (el.id) return `#${el.id}`;
    const { action, sound, row, card } = el.dataset;
    if (row) return `[data-row=${row}]${el.parentElement.dataset.sub ? `@${el.parentElement.dataset.sub}` : ''}`;
    if (action || sound || card) return `[${action ?? sound ?? card}]`;
    const known = ['wish-choice', 'railway-card', 'railway-new', 'prize-swatch'].find((name) => el.classList.contains(name));
    return known ? `.${known}` : `${el.tagName.toLowerCase()} ${el.textContent.trim()}`;
  };
  const name = (el) => el.querySelector?.(':scope > .label')?.textContent.trim() || (el.id ? `#${el.id}` : key(el));
  const all = [...document.querySelectorAll(SELECTOR)].filter((el) => !retired(el));
  const asking = document.querySelector('#railways-ask');
  const dialog = [...document.querySelectorAll('[role="dialog"]')].find(seen) ?? null;
  const root = asking && seen(asking) ? asking : dialog;
  const found = [...new Set(root ? [...(root.matches(SELECTOR) ? [root] : []), ...root.querySelectorAll(SELECTOR)] : all)].filter((el) => seen(el) && !retired(el));
  const scroller = root && dialog && dialog.scrollHeight > dialog.clientHeight + 1 ? dialog : null;
  if (scroller) scroller.scrollTop = 0;
  const plain = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const resting = found.map((el) => plain(el.getBoundingClientRect()));
  const hits = (el, x, y) => {
    const hit = document.elementFromPoint(x, y);
    return Boolean(hit) && el.contains(hit);
  };
  // How far from its middle a press still reaches it, one way, up to a finger's half.
  const reachOne = (el, x, y, dx, dy) => {
    let far = 0;
    while (far < 24 && hits(el, x + dx * (far + 0.5), y + dy * (far + 0.5))) far += 0.5;
    return far;
  };
  const wayOut = new Set(['railways-back', 'prize-close']);
  const controls = found.map((el, i) => {
    const out = wayOut.has(el.id);
    const button = el.tagName === 'BUTTON' || el.tagName === 'INPUT';
    // The way out must be in view before anything is scrolled; everything else after scrolling to it.
    const inView = out ? resting[i].top >= -0.5 && resting[i].bottom <= innerHeight + 0.5 : undefined;
    if (scroller && !out) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const at = [[x, y], [rect.left + 4, rect.top + 4], [rect.right - 4, rect.top + 4], [rect.left + 4, rect.bottom - 4], [rect.right - 4, rect.bottom - 4]];
    const item = {
      key: key(el),
      name: name(el),
      // The meeting of boxes is judged where they stand unscrolled.
      box: resting[i],
      holds: found.flatMap((other, j) => (j !== i && el.contains(other) ? [j] : [])),
      scrolls: Boolean(scroller),
      stuck: out,
      wayOut: out ? inView : undefined,
      reached: scroller ? rect.top >= -0.5 && rect.bottom <= innerHeight + 0.5 : undefined,
      // A disabled button takes no press, and needs no finger's room.
      answers: button && !el.disabled ? at.every(([px, py]) => hits(el, px, py)) : undefined,
      reach: fingers && button && !el.disabled ? { width: reachOne(el, x, y, -1, 0) + reachOne(el, x, y, 1, 0), height: reachOne(el, x, y, 0, -1) + reachOne(el, x, y, 0, 1) } : undefined,
    };
    if (scroller) scroller.scrollTop = 0;
    return item;
  });
  const words = [];
  const texts = [...new Set([...found, ...[...document.querySelectorAll('#save-note, #idea-note')].filter(seen)])];
  for (const el of texts) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement;
      const text = walk.currentNode.data.trim();
      if (!text || !seen(parent) || parent.closest('.sr-only, .wish-say, .cap, #idea-slots, title, symbol')) continue;
      if (parent.getBoundingClientRect().width < 3) continue;
      const piece = parent.closest(SELECTOR) ?? el;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const lines = [...range.getClientRects()];
      const inside = piece.getBoundingClientRect();
      // A name cut short with dots is meant to be.
      const cut = getComputedStyle(parent).textOverflow === 'ellipsis';
      words.push({ text, size: parseFloat(getComputedStyle(parent).fontSize), piece: name(piece), spills: !cut && lines.some((r) => r.left < inside.left - 0.5 || r.right > inside.right + 0.5) });
    }
  }
  if (scroller) scroller.scrollTop = 0;
  return { width: innerWidth, height: innerHeight, controls, words };
}

/** What `small-screens.mjs` judges; `fingers` also walks out how far each button can be missed. */
export const screenRead = (play, fingers) => play.evaluate(`(${screenInPage})(${Boolean(fingers)})`);

/** A name for every control the page has, shown or not: each must be in some view. */
export const everyControl = (play) =>
  play.evaluate(`(() => {
    const key = (el) => {
      if (el.id) return '#' + el.id;
      const { action, sound, row, card } = el.dataset;
      if (row) return '[data-row=' + row + ']' + (el.parentElement.dataset.sub ? '@' + el.parentElement.dataset.sub : '');
      if (action || sound || card) return '[' + (action ?? sound ?? card) + ']';
      const known = ['wish-choice', 'railway-card', 'railway-new', 'prize-swatch'].find((name) => el.classList.contains(name));
      return known ? '.' + known : el.tagName.toLowerCase() + ' ' + el.textContent.trim();
    };
    return [...new Set([...document.querySelectorAll('button, input, .piece')].filter((el) => !el.closest('#edit, #edit-toggle')).map(key))];
  })()`);

/** Where every control and the picture stand and what they look like, to hold against the old stylesheet. */
export const looks = (play) =>
  play.evaluate(`(() => {
    const seen = (el) => !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const found = [...new Set(document.querySelectorAll('button, input, .piece, #scene, #save-note, #idea-note, .gauge-speed, #build-bar'))].filter((el) => el.id !== 'drive-more' && !el.closest('#edit, #edit-toggle') && seen(el));
    return found.map((el, i) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        name: el.id || el.dataset.action || el.dataset.row || el.dataset.sound || el.className.baseVal || el.className || el.tagName,
        at: [r.x, r.y, r.width, r.height],
        look: [s.fontSize, s.fontWeight, s.fontFamily, s.color, s.backgroundColor, s.boxShadow, s.borderColor].join(' | '),
      };
    });
  })()`);

/** What the controls on the screen take and use now. */
export async function measure(play) {
  const read = await play.evaluate(`(${inPage})(${JSON.stringify(CONTROLS)})`);
  return { ...read, cover: coverOf(read.boxes, read.width, read.height) };
}
