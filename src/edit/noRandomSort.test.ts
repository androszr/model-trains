/**
 * No list is put in order by a random comparator: how often a sort compares is the engine's own business, so the same
 * seed gives other orders and other later draws on another version of Node. Shuffle with a Fisher-Yates instead.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SELF = fileURLToPath(import.meta.url);

/** What stands between the parenthesis at `open` and the one that closes it. */
function inside(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')' && (depth -= 1) === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

function offenders(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(ts|mjs)$/.test(name))
    .map((name) => join(ROOT, folder, name))
    .filter((file) => file !== SELF)
    .flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(/\.(?:sort|toSorted)\s*\(/g)]
        .filter((found) => /random/i.test(inside(text, found.index + found[0].length - 1)))
        .map((found) => `${relative(ROOT, file)}:${text.slice(0, found.index).split('\n').length}`);
    });
}

describe('no random sort', () => {
  it.each(['src', 'scripts'])('in %s', (folder) => {
    expect(offenders(folder)).toEqual([]);
  });
});
