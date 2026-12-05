import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type KeyLike, throttleActionForKey } from './drive/keys';
import { editActionForKey } from './edit/keys';
import { STROKE_TOOLS, TOOLS } from './edit/edit';
import { cameraActionForKey } from './render/cameraKeys';
import { followKeyPressed } from './render/follow';
import { soundActionForKey } from './sound/keys';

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
  const ids = [
    'scene', 'message', 'throttle', 'view', 'timetable', 'throttle-readout', 'stop-readout', 'reset-view', 'time-of-day', 'follow-train', 'mute',
    'train', 'wagons', 'wagons-readout', 'run-day', 'timetable-station', 'timetable-stop-name', 'timetable-next', 'timetable-waiting', 'timetable-carried', 'timetable-punctuality',
    'driving-body', 'train-body', 'timetable-body', 'view-body',
  ];
  it.each(ids)('has #%s exactly once', (id) => {
    expect(idCount(id)).toBe(1);
  });

  it('keeps the data attributes the adapters find buttons by', () => {
    const values = (name: string): string[] => buttons.map((b) => b.attrs[name]).filter((v): v is string => v !== undefined);
    expect(values('data-action').sort()).toEqual(['notch-down', 'notch-up', 'reverse', 'stop']);
    expect(values('data-sound')).toEqual(['whistle']);
    expect(values('data-train').sort()).toEqual(['freight', 'passenger']);
    expect(values('data-wagons').sort()).toEqual(['add-wagon', 'remove-wagon']);
  });

  it('puts the stop line in the driving panel, hidden until a stop is scored, and keeps the phase tint off it', () => {
    expect(inside('stop-readout', 'driving')).toBe(true);
    expect(html).toMatch(/<output\b[^>]*\sid="stop-readout"[^>]*\shidden[\s>]/);
    expect(css).toMatch(/#stop-readout\[hidden\]\s*\{\s*display: none/);
    for (const m of css.matchAll(/([^{}]*data-phase="[a-z]+"[^{}]*)\{/g)) expect(m[1]).not.toContain('.readout');
  });

  it('nests what the focus rules need and keeps the timetable out of the view panel', () => {
    for (const id of ['train', 'wagons', 'mute']) expect(inside(id, 'throttle')).toBe(true);
    expect(inside('timetable', 'view')).toBe(false);
  });

  it('has the next-stop sign inside the timetable, announced politely', () => {
    expect(inside('timetable-station', 'timetable')).toBe(true);
    expect(html).toMatch(/<output id="timetable-station" aria-live="polite"/);
    expect(html).toMatch(/<output id="timetable-station"[^>]*>Next stop: Northfield</);
  });

  it('titles every group', () => {
    const groups = [...html.matchAll(/<[a-z]+\b[^>]*role="group"[^>]*>/g)].map((m) => attrsOf(m[0]));
    expect(groups.length).toBeGreaterThanOrEqual(7);
    for (const g of groups) {
      if (g['aria-label']) continue;
      const by = g['aria-labelledby'];
      expect(by, JSON.stringify(g)).toBeTruthy();
      expect(idCount(by as string)).toBe(1);
    }
    expect(count(/class="panel-title"/g)).toBe(4);
    for (const title of ['Driving', 'Train', 'View', 'Objective']) expect(html).toMatch(new RegExp(`class="panel-title"[^>]*>${title}<`));
  });

  it('gives every button type, an icon from the sprite, and a name', () => {
    expect(buttons.length).toBeGreaterThanOrEqual(15);
    const symbols = new Set([...html.matchAll(/<symbol id="(i-[\w-]+)"/g)].map((m) => m[1]));
    for (const b of buttons) {
      expect(b.attrs.type, b.open).toBe('button');
      const uses = [...b.inner.matchAll(/<svg class="icon[^"]*"[^>]*>\s*<use href="#(i-[\w-]+)"/g)].map((m) => m[1]);
      expect(uses.length, b.open).toBeGreaterThanOrEqual(1);
      for (const u of uses) expect(symbols.has(u), `${b.open} -> ${u}`).toBe(true);
      expect(b.inner.includes('class="label"') || b.attrs['aria-label'] !== undefined, b.open).toBe(true);
    }
  });

  it('folds only the objective, whose head keeps the next stop, and leaves the cab and the view toolbar open', () => {
    const toggles = buttons.filter((b) => b.attrs.class === 'panel-toggle');
    expect(toggles.length).toBe(1);
    const toggle = toggles[0] as Button;
    expect(toggle.attrs['aria-expanded']).toBe('true');
    expect(toggle.attrs['aria-keyshortcuts']).toBeUndefined();
    expect(toggle.attrs['aria-controls']).toBe('timetable-body');
    expect(inside('timetable-body', 'timetable')).toBe(true);
    // Folded, the body goes and the head stays: the next stop lives in the head, the instruction in the body.
    const [headStart] = elementSpan('timetable');
    const headEnd = html.indexOf('</div>', html.indexOf('class="panel-head"', headStart));
    const stop = html.indexOf('id="timetable-stop"', headStart);
    expect(stop).toBeGreaterThan(headStart);
    expect(stop).toBeLessThan(headEnd);
    expect(inside('delivery-readout', 'timetable-body')).toBe(true);
    expect(count(/class="panel-head"/g)).toBe(4);
    expect(count(/class="panel-body"/g)).toBe(4);
  });

  it('keeps the how-to behind a help button rather than always on screen', () => {
    expect(html).toMatch(/<details class="view-help">\s*<summary[^>]*>[\s\S]*?<\/summary>\s*<p class="view-hint">/);
    expect(inside('view-body', 'view')).toBe(true);
  });

  it('hides every key cap from readers and gives the keyed buttons aria-keyshortcuts', () => {
    expect(count(/<kbd class="cap"/g)).toBe(count(/<kbd class="cap" aria-hidden="true">/g));
    const capped = buttons.filter((b) => b.inner.includes('<kbd class="cap"'));
    const keyed = buttons.filter((b) => b.attrs['aria-keyshortcuts'] !== undefined);
    // Nine driving, sound and view buttons, the Edit layout toggle, the six tap tools, Paint and Erase, and the Track button (T flips the layer).
    expect(keyed.length).toBe(19);
    expect(capped).toEqual(keyed);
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
        else if (b.open.includes('id="look-desk"')) expect(cameraActionForKey(press), token).toBe('look-desk');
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

  it('puts the timetable and view side by side in one top strip, neither inside the other', () => {
    expect(inside('timetable', 'top-strip')).toBe(true);
    expect(inside('view', 'top-strip')).toBe(true);
    expect(inside('view', 'timetable')).toBe(false);
    expect(css).not.toMatch(/#view\s*\{[^}]*position:\s*fixed/);
    expect(css).not.toMatch(/#timetable\s*\{[^}]*position:\s*fixed/);
  });

  it('holds both strips in one fixed overlay, so top and bottom panels cannot overlap', () => {
    expect(inside('top-strip', 'overlay')).toBe(true);
    expect(inside('throttle', 'overlay')).toBe(true);
    expect(css).toMatch(/#overlay\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/);
    const fixed = [...css.matchAll(/([^{}]+)\{[^}]*position:\s*fixed/g)].map((m) => (m[1] as string).trim().split('\n').pop());
    // The station hover tag follows the pointer, not a strip; it takes no clicks, so it never covers a control.
    expect(fixed.sort()).toEqual(['#message', '#overlay', '#station-tag']);
    expect(css).toMatch(/#station-tag\s*\{[^}]*pointer-events:\s*none/);
  });

  it('keeps every word visible on a phone, hides the hint only on short screens, and scrolls rather than clips', () => {
    expect(css).not.toMatch(/clip:\s*rect/);
    const short = css.slice(css.indexOf('@media (max-height: 30rem)'));
    expect(short).toMatch(/\.view-hint\s*\{\s*display:\s*none/);
    expect(css).toMatch(/@media \(max-width: 40rem\), \(max-height: 30rem\)/);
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
  it.each(['stopped', 'running', 'braking', 'reversing'])('has a rule for phase %s', (phase) => {
    expect(css).toContain(`data-phase="${phase}"`);
  });
  it('has the direction, punctuality and preference rules', () => {
    expect(css).toContain('data-direction="reverse"');
    for (const state of ['due', 'on-time', 'late']) expect(css).toContain(`data-state="${state}"`);
    expect(css).toContain('color-scheme: light dark');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('forced-colors');
    expect(css).toMatch(/@media \(pointer: coarse\)\s*\{[\s\S]*?\.cap\s*\{\s*display: none/);
    expect(css).toContain('max-width: 40rem');
  });
  it('has the folded-tab rule and the timetable peek rule', () => {
    expect(css).toContain('.panel[data-collapsed="true"]');
    expect(css).toContain('#timetable[data-peek="true"]');
  });
  it('leaves the focus ring on lit buttons in forced colours', () => {
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    const lit = /#throttle\[data-direction="reverse"\] \[data-action="reverse"\]\s*\{([^}]*)\}/.exec(block)?.[1] ?? '';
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
const lightBlock = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const darkBlock = /prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const schemes: Record<string, Tokens> = { light: tokensIn(lightBlock), dark: tokensIn(darkBlock) };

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

describe.each(Object.keys(schemes))('contrast in the %s scheme', (name) => {
  const t = schemes[name] as Tokens;
  const c = (fg: string, bg: string): number => contrast(rgb(t[fg] as string), rgb(t[bg] as string));

  it('defines every token as a six-digit hex', () => {
    expect(Object.keys(t).length).toBeGreaterThanOrEqual(16);
    for (const v of Object.values(t)) expect(v).toMatch(/^#[0-9a-fA-F]{6}$/);
  });
  it.each([
    ['--panel-ink', '--panel-bg'],
    ['--panel-muted', '--panel-bg'],
    ['--btn-ink', '--btn-bg'],
    ['--lit-ink', '--lit-bg'],
  ])('%s on %s reads at 4.5:1', (fg, bg) => {
    expect(c(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('shows the focus ring at 3:1 against the panel', () => {
    expect(c('--focus', '--panel-bg')).toBeGreaterThanOrEqual(3);
  });
  it.each(['--state-running', '--state-braking', '--state-reversing', '--state-due', '--state-on-time', '--state-late'])('keeps the ink readable on the %s tint', (state) => {
    const tint = mix(rgb(t[state] as string), rgb(t['--panel-bg'] as string), 0.25);
    expect(contrast(rgb(t['--panel-ink'] as string), tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(t['--btn-ink'] as string), tint)).toBeGreaterThanOrEqual(4.5);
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
    expect(buttons.filter((b) => b.attrs['data-tool']).map((b) => b.attrs['data-tool'])).toEqual([...TOOLS, ...STROKE_TOOLS]);
    expect(buttons.filter((b) => b.attrs['data-layer']).map((b) => b.attrs['data-layer'])).toEqual(['track', 'road']);
    expect(count(/id="edit-toggle"/g)).toBe(1);
    expect(count(/id="edit-problems"/g)).toBe(1);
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
