/** The page's key caps and `aria-keyshortcuts` against the one table the key handler reads. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THROTTLE_SHORTCUTS } from './keys';
import type { ThrottleAction } from './throttle';

const html = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');
const panel = html.slice(html.indexOf('<div id="throttle"'));

interface PageButton {
  readonly action: string;
  readonly aria: string | undefined;
  readonly caps: string[];
  readonly capsHidden: boolean;
}

const buttons: PageButton[] = [...panel.matchAll(/<button\b([^>]*\bdata-action="([^"]+)"[^>]*)>([\s\S]*?)<\/button>/g)].map(
  (m) => {
    const [, attrs = '', action = '', inner = ''] = m;
    const kbds = [...inner.matchAll(/<kbd\b([^>]*)>([^<]*)<\/kbd>/g)];
    return {
      action,
      aria: /aria-keyshortcuts="([^"]*)"/.exec(attrs)?.[1],
      caps: kbds.map((k) => (k[2] ?? '').trim()),
      capsHidden: kbds.every((k) => /aria-hidden="true"/.test(k[1] ?? '')),
    };
  },
);

describe('throttle buttons in index.html', () => {
  it('hold one button for each throttle action', () => {
    const wanted = Object.keys(THROTTLE_SHORTCUTS).sort();
    expect(buttons.map((b) => b.action).filter((a) => wanted.includes(a)).sort()).toEqual(wanted);
  });

  it('carry the table\'s aria-keyshortcuts', () => {
    for (const action of Object.keys(THROTTLE_SHORTCUTS) as ThrottleAction[]) {
      const button = buttons.find((b) => b.action === action);
      expect(button?.aria, action).toBe(THROTTLE_SHORTCUTS[action].ariaKeyshortcuts);
    }
  });

  it('show the table\'s caps in order, hidden from assistive tech', () => {
    for (const action of Object.keys(THROTTLE_SHORTCUTS) as ThrottleAction[]) {
      const button = buttons.find((b) => b.action === action);
      expect(button?.caps, action).toEqual([...THROTTLE_SHORTCUTS[action].caps]);
      expect(button?.capsHidden, action).toBe(true);
    }
  });
});
