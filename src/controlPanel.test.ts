import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type KeyLike, throttleActionForKey } from './drive/keys';
import { editActionForKey } from './edit/keys';
import { ICON_LETTERS, PIXEL_ICONS } from './drive/pixelIcons';
import { AREA_TOOLS, SCENERY_TOOLS, SLOPE_TOOLS, STATION_TOOLS, STROKE_TOOLS, TOOLS } from './edit/edit';
import { cameraActionForKey } from './render/cameraKeys';
import { ICON_COLOURS } from './render/palette';
import { followKeyPressed } from './render/follow';
import { soundActionForKey } from './sound/keys';
import { must } from './track/testLayouts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles/controls.css', import.meta.url), 'utf8');

interface Button {
  open: string;
  inner: string;
  attrs: Record<string, string>;
}

function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w-]+)="([^"]*)"/g)) out[m[1] as string] = m[2] as string;
  return out;
}

const buttons: Button[] = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({
  open: m[1] as string,
  inner: m[2] as string,
  attrs: attrsOf(m[1] as string),
}));

const count = (re: RegExp, text = html): number => [...text.matchAll(re)].length;
const idCount = (id: string): number => count(new RegExp(`\\sid="${id}"`, 'g'));

/** Index of the element carrying `id` and the index just past its matching close tag (same tag name, nesting counted). */
function elementSpan(id: string): [number, number] {
  const open = new RegExp(`<(\\w+)\\b[^>]*\\sid="${id}"`).exec(html);
  if (!open) throw new Error(`no #${id}`);
  const tag = open[1] as string;
  const tokens = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  tokens.lastIndex = open.index + 1;
  let depth = 1;
  for (let m = tokens.exec(html); m; m = tokens.exec(html)) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return [open.index, m.index + m[0].length];
  }
  throw new Error(`#${id} never closes`);
}
const inside = (inner: string, outer: string): boolean => {
  const [a, b] = elementSpan(inner);
  const [c, d] = elementSpan(outer);
  return a > c && b < d;
};

function key(k: string, code = k): KeyLike {
  return { key: k, code, repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: null };
}
function pressFor(token: string): KeyLike {
  return token === 'Space' ? key(' ', 'Space') : key(token, token);
}

describe('the page contract', () => {
  it('has a colour for every letter of the pixel pictures, and no spare one', () => {
    expect(Object.keys(ICON_COLOURS).sort()).toEqual([...ICON_LETTERS].sort());
  });

  const ids = ['scene', 'message', 'throttle', 'throttle-gauge', 'go-stop', 'mute', 'reset-view', 'time-of-day', 'follow-train', 'build-mine', 'my-railways', 'ideas-toggle', 'wish-card', 'wish-line', 'wish-stars', 'prize-bar', 'gate-note'];
  it.each(ids)('has #%s exactly once', (id) => {
    expect(idCount(id)).toBe(1);
  });

  it('keeps the data attributes the adapters find buttons by', () => {
    const values = (name: string): string[] => buttons.map((b) => b.attrs[name]).filter((v): v is string => v !== undefined);
    expect(values('data-action').sort()).toEqual(['notch-down', 'notch-up', 'reverse', 'stop']);
    expect(values('data-sound')).toEqual(['whistle']);
  });

  it('puts every driving button in one bottom row, in order, each with one visible word', () => {
    for (const id of ['build-mine', 'my-railways', 'ideas-toggle', 'go-stop', 'follow-train', 'reset-view', 'time-of-day', 'mute', 'throttle-gauge']) expect(inside(id, 'throttle'), id).toBe(true);
    const bar = html.slice(...elementSpan('throttle'));
    const labels = [...bar.matchAll(/<span class="label">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(labels).toEqual(['Build', 'Railways', 'Ideas', 'Slower', 'Faster', 'GO', 'Back', 'Whistle', 'Train', 'Table', 'Day', 'Sound', 'More']);
    expect(css).not.toMatch(/\.drive-bar[^{}]*\.label[^{}]*\{[^}]*(clip|display:\s*none)/);
    expect(css).not.toMatch(/\.tile[^{}]*\.label[^{}]*\{[^}]*(clip|display:\s*none)/);
    // Every button of the row is a piece of card.
    for (const [, tag = ''] of bar.matchAll(/<button\b([^>]*)>/g)) expect(tag).toMatch(/class="piece( tile)?"/);
    // A new railway is started inside My railways, not from the driving screen.
    expect(idCount('build-new')).toBe(0);
  });

  it('gives the ticket a line that is never empty, and the stars piece a count from 0', () => {
    expect(html).toMatch(/<output id="wish-line" aria-live="polite">[^<]+<\/output>/);
    expect(inside('wish-stars', 'prize-bar')).toBe(true);
    expect(html).toMatch(/<output id="wish-stars" aria-label="0 stars"><span id="star-count">0<\/span><\/output>/);
  });

  it('says the view buttons in words, and keeps the help, timetable and train choice off the screen', () => {
    const bar = html.slice(...elementSpan('throttle'));
    for (const word of ['Train', 'Table', 'Day']) expect(bar).toContain(`>${word}<`);
    for (const gone of ['timetable', 'stop-readout', 'look-desk', 'run-day', 'train-panel', 'view', 'build-entry']) expect(idCount(gone)).toBe(0);
    expect(html).not.toMatch(/data-train|data-wagons|view-help|<kbd class="cap">/);
    expect(css).toMatch(/#edit-toggle\s*\{\s*display: none/);
  });

  it('titles every group', () => {
    const groups = [...html.matchAll(/<[a-z]+\b[^>]*role="group"[^>]*>/g)].map((m) => attrsOf(m[0]));
    expect(groups.length).toBeGreaterThanOrEqual(5);
    for (const g of groups) {
      if (g['aria-label']) continue;
      const by = g['aria-labelledby'];
      expect(by, JSON.stringify(g)).toBeTruthy();
      expect(idCount(by as string)).toBe(1);
    }
  });

  it('gives every button type, an icon from the sprite, and a name', () => {
    expect(buttons.length).toBeGreaterThanOrEqual(15);
    // Two places hold the pictures: the sprite on the page and the pixel maps.
    const symbols = new Set([...html.matchAll(/<symbol id="(i-[\w-]+)"/g)].map((m) => m[1]).concat(Object.keys(PIXEL_ICONS).map((name) => `p-${name}`)));
    const renameForm = html.slice(html.indexOf('<form id="edit-rename"'), html.indexOf('</form>', html.indexOf('<form id="edit-rename"')));
    for (const b of buttons) {
      // The one submit button is the Rename form's: Enter and the phone keyboard's Done reach it.
      expect(b.attrs.type, b.open).toBe(renameForm.includes(b.open) ? 'submit' : 'button');
      const uses = [...b.inner.matchAll(/<svg class="icon[^"]*"[^>]*>\s*<use href="#([ip]-[\w-]+)"/g)].map((m) => m[1]);
      expect(uses.length, b.open).toBeGreaterThanOrEqual(1);
      for (const u of uses) expect(symbols.has(u), `${b.open} -> ${u}`).toBe(true);
      // A word, seen or only read out, or a name.
      expect(/class="label[" ]/.test(b.inner) || b.attrs['aria-label'] !== undefined, b.open).toBe(true);
    }
  });

  it('hides every key cap from readers and gives the keyed buttons aria-keyshortcuts', () => {
    expect(count(/<kbd class="cap"/g)).toBe(count(/<kbd class="cap" aria-hidden="true">/g));
    const capped = buttons.filter((b) => b.inner.includes('<kbd class="cap"'));
    const keyed = buttons.filter((b) => b.attrs['aria-keyshortcuts'] !== undefined);
    // Eight driving, sound and view buttons, the Edit layout toggle, the six tap tools, Paint, Erase and Bulldoze, Slope, Scenery, the Station tool, and the Track button (T flips the layer).
    expect(keyed.length).toBe(22);
    expect(capped).toEqual(keyed);
  });

  it('gives Bulldoze the key D on its cap and in aria-keyshortcuts, and names it in the hint', () => {
    const button = must(buttons.find((b) => b.attrs['data-tool'] === 'bulldoze'));
    expect(button.attrs['aria-keyshortcuts']).toBe('D');
    expect(button.inner).toMatch(/<kbd class="cap" aria-hidden="true">D<\/kbd>/);
    expect(html).toMatch(/<p class="edit-hint">[^<]*Bulldoze/);
  });

  it('gives Slope the key G on its cap and in aria-keyshortcuts, with a Raise and a Lower button in a hidden row, and names it in the hint', () => {
    const button = must(buttons.find((b) => b.attrs['data-tool'] === 'slope'));
    expect(button.attrs['aria-keyshortcuts']).toBe('G');
    expect(button.inner).toMatch(/<kbd class="cap" aria-hidden="true">G<\/kbd>/);
    expect(html).toMatch(/<p class="edit-hint">[^<]*Slope/);
    expect(count(/id="edit-slope-raise"/g)).toBe(1);
    expect(count(/id="edit-slope-lower"/g)).toBe(1);
    const rowStart = html.indexOf('class="edit-slope"');
    expect(html.slice(rowStart - 5, rowStart + 40)).toContain('hidden');
    const row = html.slice(rowStart, html.indexOf('</div>', rowStart));
    expect(row).toContain('id="edit-slope-raise"');
    expect(row).toContain('id="edit-slope-lower"');
    expect(row).toMatch(/id="edit-slope-raise" aria-pressed="true"/);
    expect(row).toMatch(/id="edit-slope-lower" aria-pressed="false"/);
    expect(css).toMatch(/#edit \.edit-slope\[hidden\]/);
    expect(html).not.toMatch(/<symbol id="i-slope"[^>]*#[0-9a-fA-F]{3,8}\b/);
  });

  it('gives Scenery the key C on its cap and in aria-keyshortcuts, with six brush buttons in a hidden row, and names it in the hint', () => {
    const button = must(buttons.find((b) => b.attrs['data-tool'] === 'scenery'));
    expect(button.attrs['aria-keyshortcuts']).toBe('C');
    expect(button.inner).toMatch(/<kbd class="cap" aria-hidden="true">C<\/kbd>/);
    expect(html).toMatch(/<p class="edit-hint">[^<]*Scenery/);
    expect(count(/id="edit-brush-(tree|building|erase|small|medium|large)"/g)).toBe(6);
    const rowStart = html.indexOf('class="edit-brush"');
    expect(html.slice(rowStart, rowStart + 40)).toContain('hidden');
    const row = html.slice(rowStart, html.indexOf('</div>', rowStart));
    expect(row).toMatch(/id="edit-brush-tree" aria-pressed="true"/);
    expect(row).toMatch(/id="edit-brush-medium" aria-pressed="true"/);
    expect(row).toMatch(/id="edit-brush-erase" aria-pressed="false"/);
    expect(css).toMatch(/#edit \.edit-brush\[hidden\]/);
  });

  it('has caps whose shortcuts really drive the button', () => {
    for (const b of buttons.filter((x) => x.attrs['aria-keyshortcuts'])) {
      const tokens = (b.attrs['aria-keyshortcuts'] as string).split(' ');
      for (const token of tokens) {
        const press = pressFor(token);
        if (b.attrs['data-action']) expect(throttleActionForKey(press), token).toBe(b.attrs['data-action']);
        else if (b.attrs['data-sound']) expect(soundActionForKey(press), token).toBe(b.attrs['data-sound']);
        else if (b.open.includes('id="mute"')) expect(soundActionForKey(press), token).toBe('mute');
        else if (b.open.includes('id="follow-train"')) expect(followKeyPressed(press), token).toBe(true);
        else if (b.open.includes('id="reset-view"')) expect(cameraActionForKey(press), token).toBe('reset');
        else if (b.open.includes('id="edit-toggle"')) expect(editActionForKey(press), token).toEqual({ type: 'toggle' });
        else if (b.attrs['data-layer']) expect(editActionForKey(press), token).toEqual({ type: 'layer' });
        else if (b.attrs['data-tool']) expect(editActionForKey(press), token).toEqual({ type: 'tool', tool: b.attrs['data-tool'] });
        else throw new Error(`unchecked shortcut on ${b.open}`);
      }
    }
  });

  it('draws two caps where two keys drive', () => {
    for (const id of ['notch-down', 'notch-up']) {
      const b = buttons.find((x) => x.attrs['data-action'] === id);
      expect(count(/<kbd class="cap"/g, b?.inner ?? '')).toBe(2);
    }
  });

  it('puts the ticket and the stars in one top strip, neither inside the other', () => {
    expect(inside('wish-card', 'top-strip')).toBe(true);
    expect(inside('prize-bar', 'top-strip')).toBe(true);
    expect(inside('prize-bar', 'wish-card')).toBe(false);
    expect(css).not.toMatch(/#prize-bar\s*\{[^}]*position:\s*fixed/);
    expect(css).not.toMatch(/#wish-card\s*\{[^}]*position:\s*fixed/);
    // The ticket takes no pointer; the small ticket beside it does.
    expect(css).toMatch(/#wish-card\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/button\.wish-choice\s*\{[^}]*pointer-events:\s*auto/);
  });

  it('holds both strips in one fixed overlay, so top and bottom panels cannot overlap', () => {
    expect(inside('top-strip', 'overlay')).toBe(true);
    expect(inside('throttle', 'overlay')).toBe(true);
    expect(css).toMatch(/#overlay\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/);
    const fixed = [...css.matchAll(/([^{}]+)\{[^}]*position:\s*fixed/g)].map((m) => (m[1] as string).trim().split('\n').pop());
    // The station hover tag follows the pointer, not a strip; it takes no clicks, so it never covers a control.
    // The building strip stands under the shortened picture, a question is a small card in the middle, the drawn
    // hand takes no pointer and the My railways screen covers everything until it is closed. The layer of station
    // bubbles lies over the canvas, under the panels, and takes no pointer either. The cheer lies over the
    // picture for a few seconds and takes no pointer, so no button under it is lost. The prize banner stands in
    // the same place and darkens nothing; My prizes covers everything until its one button is pressed.
    expect(css).toMatch(/#cheer\s*\{[^}]*pointer-events:\s*none/);
    expect(fixed.sort()).toEqual(['#build-bar', '#draw-hint', '#message', '#overlay', '#prize-message', '#prize-screen', '#railways-ask', '#railways-screen', '#station-tag', '#stop-tag', '.station-bubbles']);
    // On a phone held upright My railways stands two across: four would leave pictures too small to tell apart.
    expect(css).toMatch(/@media \(max-width: 704px\), \(max-height: 480px\) \{(?:[^{}]|\{[^{}]*\})*#railways-list\s*\{[^}]*repeat\(2,/);
    expect(css).toMatch(/#draw-hint\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/#station-tag\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/#stop-tag\s*\{[^}]*pointer-events:\s*none/);
    // Painted under the panels and messages: it comes before them on the page and lifts itself no higher.
    expect(html.indexOf('id="stop-tag"')).toBeLessThan(html.indexOf('id="overlay"'));
    expect(css).toMatch(/#stop-tag\s*\{[^}]*z-index:\s*0;/);
    expect(css).toMatch(/\.station-bubbles\s*\{[^}]*pointer-events:\s*none/);
  });

  it('keeps every word visible on a phone and scrolls rather than clips', () => {
    expect(css).not.toMatch(/clip:\s*rect/);
    expect(css).toMatch(/@media \(max-width: 704px\), \(max-height: 480px\)/);
    expect(css).toMatch(/#overlay\s*\{[^}]*overflow-y:\s*auto/);
  });

  it('has one stylesheet link, no style element and no remote URL', () => {
    expect(html).not.toContain('<style');
    expect(count(/<link rel="stylesheet" href="\/styles\/controls\.css"/g)).toBe(1);
    const urls = [...html.matchAll(/https?:\/\/[^\s"']+/g)].map((m) => m[0]);
    expect(urls).toEqual(['http://www.w3.org/2000/svg']);
  });
});

describe('the stylesheet', () => {
  it('has the preference rules', () => {
    expect(css).toContain('color-scheme: light;');
    expect(css).not.toContain('prefers-color-scheme');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('forced-colors');
    expect(css).toMatch(/@media \(pointer: coarse\)\s*\{[\s\S]*?\.cap\s*\{\s*display: none/);
    expect(css).toContain('max-width: 704px');
  });
  it('leaves the focus ring on lit buttons in forced colours', () => {
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    const lit = /button\[aria-pressed="true"\],\s*\.drive-bar #go-stop\[data-face="stop"\]\s*\{([^}]*)\}/.exec(block)?.[1] ?? '';
    expect(lit).toContain('Highlight');
    expect(lit).toContain('forced-color-adjust: none');
    expect(lit).not.toContain('outline');
    expect(block).toMatch(/button:focus-visible\s*\{[^}]*outline-color/);
  });
  it('sizes buttons for a thumb', () => {
    expect(css).toMatch(/min-width: 3rem/);
    expect(css).toMatch(/min-height: 3rem/);
  });
});

type Tokens = Record<string, string>;

function tokensIn(block: string): Tokens {
  const out: Tokens = {};
  for (const m of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1] as string] = (m[2] as string).trim();
  return out;
}
// One look, whatever the computer is set to.
const schemes: Record<string, Tokens> = { only: tokensIn(/:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '') };

type Rgb = [number, number, number];
function rgb(hex: string): Rgb {
  expect(hex).toMatch(/^#[0-9a-fA-F]{6}$/);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}
function luminance([r, g, b]: Rgb): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (a: Rgb, b: Rgb, share: number): Rgb => a.map((v, i) => v * share + (b[i] as number) * (1 - share)) as Rgb;

describe.each(Object.keys(schemes))('contrast in the %s look', (name) => {
  const t = schemes[name] as Tokens;
  const c = (fg: string, bg: string): number => contrast(rgb(t[fg] as string), rgb(t[bg] as string));

  it('defines every token as a six-digit hex', () => {
    expect(Object.keys(t).length).toBeGreaterThanOrEqual(15);
    for (const [name, v] of Object.entries(t)) if (name !== '--font') expect(v, name).toMatch(/^#[0-9a-fA-F]{6}$/);
  });
  it.each([
    ['--panel-ink', '--panel-bg'],
    ['--panel-muted', '--panel-bg'],
    ['--btn-ink', '--btn-bg'],
    ['--lit-ink', '--lit-bg'],
    ['--go-ink', '--go-bg'],
    ['--halt-ink', '--halt-bg'],
    ['--ink', '--card'],
    ['--ink', '--gold'],
    ['--card', '--timber'],
    ['--card', '--timber-dark'],
  ])('%s on %s reads at 4.5:1', (fg, bg) => {
    expect(c(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('shows the focus ring at 3:1 against the panel', () => {
    expect(c('--focus', '--panel-bg')).toBeGreaterThanOrEqual(3);
  });
  it.each(['--state-running'])('keeps the ink readable on the %s tint', (state) => {
    const tint = mix(rgb(t[state] as string), rgb(t['--panel-bg'] as string), 0.25);
    expect(contrast(rgb(t['--panel-ink'] as string), tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(t['--btn-ink'] as string), tint)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the sizes and the small screens', () => {
  const base = css.replace(/@media[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
  const rules = (selector: string): string[] => [...base.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => (m[1] as string).replace(/\/\*[\s\S]*?\*\//g, '').trim() === selector).map((m) => m[2] as string);

  it('has More on the row once, shown by no base rule', () => {
    expect(count(/id="drive-more"/g)).toBe(1);
    expect(inside('drive-more', 'throttle')).toBe(true);
    expect(rules('#drive-more')).toHaveLength(1);
    expect(rules('#drive-more')[0]).toMatch(/display:\s*none/);
  });

  it('keeps the sizes in a :root of their own, apart from the colours', () => {
    const roots = [...base.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1] as string);
    expect(roots).toHaveLength(2);
    expect(roots[0]).not.toContain('--tile-w');
    for (const name of ['--form', '--tile-w', '--go-w', '--ticket-type', '--stars-h', '--build-row', '--build-side', '--drive-w']) expect(roots[1]).toContain(`${name}:`);
  });

  it('places #ideas by no number of its own', () => {
    for (const [, selector = '', body = ''] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/#ideas(?![-\w])\s*(,|$)/.test(selector.trim())) continue;
      expect(body).not.toMatch(/(^|[;\s])(top|bottom):/);
    }
  });

  it('has two phone limits, and no other', () => {
    const limits = new Set([...css.matchAll(/@media ([^{]*(?:width|height)[^{]*)\{/g)].map((m) => (m[1] as string).trim()));
    expect([...limits].sort()).toEqual(['(max-height: 480px)', '(max-width: 1179px)', '(max-width: 704px), (max-height: 480px)', '(min-width: 1180px)']);
  });
});

describe('overlay scrolling', () => {
  it('the base overlay rule scrolls rather than clips, at every window size', () => {
    const base = css.replace(/@media[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    expect(base).toMatch(/#overlay\s*\{[^}]*overflow-y:\s*auto/);
    expect(base).toMatch(/#overlay\s*\{[^}]*pointer-events:\s*none/);
  });
});

describe('the editor panel', () => {
  it('has one button per tool, in key order, and one toggle and problems output', () => {
    expect(buttons.filter((b) => b.attrs['data-tool']).map((b) => b.attrs['data-tool'])).toEqual([...TOOLS, ...STROKE_TOOLS, ...AREA_TOOLS, ...SLOPE_TOOLS, ...SCENERY_TOOLS, ...STATION_TOOLS]);
    expect(buttons.filter((b) => b.attrs['data-layer']).map((b) => b.attrs['data-layer'])).toEqual(['track', 'road']);
    expect(count(/id="edit-toggle"/g)).toBe(1);
    expect(count(/id="edit-problems"/g)).toBe(1);
    expect(count(/id="edit-remove-station"/g)).toBe(1);
    expect(count(/id="edit-station-name"/g)).toBe(1);
    const rowStart = html.indexOf('class="edit-station"');
    const row = html.slice(rowStart, html.indexOf('</div>', rowStart));
    for (const id of ['edit-rename', 'edit-station-rename', 'edit-move-station', 'edit-flip-station', 'edit-platform-length', 'edit-platform-shorter', 'edit-platform-longer']) {
      expect(idCount(id)).toBe(1);
      expect(row).toContain(`id="${id}"`);
    }
    expect(html).toMatch(/<form id="edit-rename"/);
    const field = /<input\b[^>]*id="edit-station-rename"[^>]*>/.exec(html)?.[0] ?? '';
    expect(field).toContain('type="text"');
    expect(field).toContain('enterkeyhint="done"');
    expect(html).not.toMatch(/maxlength/i);
  });

  it('has one Wide and one Deep stepper row inside the question, and still one Yes and one No', () => {
    expect(count(/data-size="cols"/g)).toBe(2);
    expect(count(/data-size="rows"/g)).toBe(2);
    expect(count(/id="edit-size-cols"/g)).toBe(1);
    expect(count(/id="edit-size-rows"/g)).toBe(1);
    expect(count(/data-confirm=/g)).toBe(2);
  });

  it('has one Resize table button and one resize question with a − and a + for each side, one Yes and one No', () => {
    expect(count(/id="edit-resize"/g)).toBe(1);
    expect(count(/id="edit-resize-confirm"/g)).toBe(1);
    expect(count(/data-edge="(north|south|east|west)"/g)).toBe(8);
    expect(count(/data-edge-value=/g)).toBe(4);
    expect(count(/id="edit-resize-size"/g)).toBe(1);
    expect(count(/id="edit-resize-removal"/g)).toBe(1);
    expect(count(/data-resize="yes"/g)).toBe(1);
    expect(count(/data-resize="no"/g)).toBe(1);
    expect(count(/data-confirm=/g)).toBe(2);
  });

  it('opens with Paint chosen, and only Paint', () => {
    const pressed = buttons.filter((b) => b.attrs['data-tool'] && b.attrs['aria-pressed'] === 'true').map((b) => b.attrs['data-tool']);
    expect(pressed).toEqual(['paint']);
    expect(count(/id="i-paint"/g)).toBe(1);
  });

  it('starts hidden, so the page opens as a driving page', () => {
    expect(html).toMatch(/<section id="edit"[^>]*\bhidden\b/);
  });
});
