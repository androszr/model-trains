import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addPixelIcons, ICON_LETTERS, PIXEL_ICONS, PIXEL_SIZE, pixelRuns } from './pixelIcons';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('the pixel pictures', () => {
  it.each(Object.entries(PIXEL_ICONS))('%s is 12 rows of 12, in known letters', (_, map) => {
    const rows = map.split('|');
    expect(rows).toHaveLength(PIXEL_SIZE);
    for (const row of rows) {
      expect(row).toHaveLength(PIXEL_SIZE);
      for (const letter of row) if (letter !== '.') expect(ICON_LETTERS).toContain(letter);
    }
  });

  it('has a picture for every p- use on the page', () => {
    const used = [...html.matchAll(/href="#p-([\w-]+)"/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(10);
    for (const name of used) expect(Object.keys(PIXEL_ICONS), name).toContain(name);
  });

  it('draws one rectangle for each run of equal pixels', () => {
    expect(pixelRuns('kk.ry|.....')).toEqual([
      { x: 0, y: 0, width: 2, letter: 'k' },
      { x: 3, y: 0, width: 1, letter: 'r' },
      { x: 4, y: 0, width: 1, letter: 'y' },
    ]);
  });

  it('puts a symbol for each picture on the page, with no colour written as text', () => {
    interface Made {
      attributes: Record<string, string>;
      children: Made[];
      setAttribute(name: string, value: string): void;
      append(child: Made): void;
    }
    const make = (): Made => {
      const made: Made = { attributes: {}, children: [], setAttribute: (name, value) => void (made.attributes[name] = value), append: (child) => void made.children.push(child) };
      return made;
    };
    const added: Made[] = [];
    addPixelIcons({ createElementNS: () => make(), body: { prepend: (sheet: Made) => added.push(sheet) } } as unknown as Document, Object.fromEntries([...ICON_LETTERS].map((letter) => [letter, 0x112233])));
    const symbols = added[0]?.children ?? [];
    expect(symbols.map((s) => s.attributes.id)).toEqual(Object.keys(PIXEL_ICONS).map((name) => `p-${name}`));
    expect(symbols.every((s) => s.attributes.viewBox === '0 0 12 12')).toBe(true);
    for (const rect of symbols[0]?.children ?? []) expect(rect.attributes.fill).toMatch(/^rgb\(/);
  });
});
