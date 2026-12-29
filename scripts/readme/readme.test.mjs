/**
 * The front page holds together: reading files only, no network. Each check takes the page's text, so
 * that a planted fault can be shown to be caught. The counted numbers are not held to the code.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../play/server.mjs';

const page = readFileSync(join(ROOT, 'README.md'), 'utf8');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const PICTURES = 'docs/pictures';
const GAMES = ['https://model-trains.vercel.app', 'https://bob-arpg.vercel.app'];
const LIMITS = { still: 1024 * 1024, moving: 3 * 1024 * 1024, all: 9 * 1024 * 1024, wide: 1600 };

/** The page without its code blocks, where a `#` is not a heading. */
const prose = (text) => text.replace(/^```[\s\S]*?^```/gm, '');
/** GitHub's anchor for a heading. */
const anchor = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
/** Every picture the page shows: its words and where it comes from. */
const images = (text) => [
  ...[...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].map(([, words, source]) => ({ words, source })),
  ...[...text.matchAll(/<img\b[^>]*>/g)].map(([tag]) => ({ words: /alt="([^"]*)"/.exec(tag)?.[1] ?? '', source: /src="([^"]*)"/.exec(tag)?.[1] ?? '' })),
];
const local = (text) => images(text).filter(({ source }) => !/^[a-z]+:/i.test(source));

/** "Play online" is the first section and holds both games, Model Trains first. */
function playOnline(text) {
  const sections = prose(text).split(/^## /m).slice(1);
  if (!sections[0]?.startsWith('Play online\n')) return ['"Play online" is not the first section'];
  const [first, second] = GAMES.map((address) => sections[0].indexOf(address));
  if (first < 0 || second < 0) return ['"Play online" does not hold both addresses'];
  return first < second ? [] : ['Model Trains does not come first'];
}

function contents(text) {
  const list = /^## On this page\n([\s\S]*?)(?=^## )/m.exec(prose(text))?.[1] ?? '';
  const entries = [...list.matchAll(/\]\(#([^)]*)\)/g)].map((match) => match[1]);
  const headings = new Set([...prose(text).matchAll(/^#{1,6} (.+)$/gm)].map((match) => anchor(match[1])));
  if (entries.length === 0) return ['there is no contents list'];
  return entries.filter((entry) => !headings.has(entry)).map((entry) => `no heading for #${entry}`);
}

/** The width of a WebP or a GIF, read from its header. */
function width(bytes) {
  if (bytes.toString('ascii', 0, 3) === 'GIF') return bytes.readUInt16LE(6);
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return bytes.readUInt16LE(26) & 0x3fff;
  if (chunk === 'VP8L') return (bytes.readUInt16LE(21) & 0x3fff) + 1;
  if (chunk === 'VP8X') return bytes.readUIntLE(24, 3) + 1;
  return Number.NaN;
}

/** A GIF, or a WebP that says it holds an animation. */
const moves = (path, bytes) => path.endsWith('.gif') || (bytes.toString('ascii', 12, 16) === 'VP8X' && (bytes[20] & 2) !== 0);

/** The pictures kept; a hidden file (Finder's `.DS_Store`) is not one. */
const pictureNames = (names) => names.filter((name) => !name.startsWith('.'));

const folder = () =>
  pictureNames(readdirSync(join(ROOT, PICTURES))).map((name) => {
    const path = `${PICTURES}/${name}`;
    const bytes = readFileSync(join(ROOT, path));
    return { path, size: bytes.length, moving: moves(path, bytes) };
  });

/** Every local picture is there, every picture kept is shown, and all of them are within their limits. */
function pictures(text, kept = folder()) {
  const shown = local(text).map(({ source }) => source);
  const faults = shown.filter((source) => !existsSync(join(ROOT, source))).map((source) => `${source} is missing`);
  if (shown.length === 0) faults.push('the page shows no picture');
  for (const { path, size, moving } of kept) {
    if (!shown.includes(path)) faults.push(`${path} is not used`);
    if (size > (moving ? LIMITS.moving : LIMITS.still)) faults.push(`${path} is too big`);
  }
  for (const source of shown.filter((s) => existsSync(join(ROOT, s)))) {
    if (!(width(readFileSync(join(ROOT, source))) <= LIMITS.wide)) faults.push(`${source} is too wide or of an unknown kind`);
  }
  if (kept.reduce((sum, { size }) => sum + size, 0) > LIMITS.all) faults.push('the pictures together are too big');
  return faults;
}

function outside(text) {
  return images(text)
    .filter(({ source }) => /^[a-z]+:/i.test(source) && !source.startsWith('https://img.shields.io/'))
    .map(({ source }) => `a picture from outside: ${source}`);
}

function badges(text, manifest) {
  const three = /img\.shields\.io\/badge\/three\.js-([\d.]+)-/.exec(text)?.[1];
  const typescript = /img\.shields\.io\/badge\/TypeScript-(\d+)-/.exec(text)?.[1];
  const faults = [];
  if (three !== manifest.dependencies.three) faults.push(`the three.js badge says ${three}`);
  if (typescript !== manifest.devDependencies.typescript.split('.')[0]) faults.push(`the TypeScript badge says ${typescript}`);
  return faults;
}

const words = (text) => images(text).filter((image) => image.words.trim() === '').map(({ source }) => `${source} has no words`);

function privacy(text) {
  const faults = [];
  if (/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text)) faults.push('an email address');
  if (/(\/Users\/|\/home\/|~\/|[A-Z]:\\Users\\)/.test(text)) faults.push('a path under a home folder');
  return faults;
}

function folded(text) {
  const tags = [...text.matchAll(/<(\/?)details\b/g)].map((match) => match[1]);
  return tags.length === 2 && tags[0] === '' && tags[1] === '/' ? [] : ['the folded part does not open and close once'];
}

describe('the front page', () => {
  it('has "Play online" first, with both games', () => {
    expect(playOnline(page)).toEqual([]);
    expect(playOnline(`## Something else\n\n${page}`)).not.toEqual([]);
    expect(playOnline(page.replaceAll(GAMES[1], 'https://example.com'))).not.toEqual([]);
    expect(playOnline('## Play online\n\nhttps://bob-arpg.vercel.app https://model-trains.vercel.app\n')).toEqual(['Model Trains does not come first']);
  });

  it('has a heading for every entry of the contents list', () => {
    expect(contents(page)).toEqual([]);
    expect(contents(page.replace('## How to play', '## Playing'))).toEqual(['no heading for #how-to-play']);
  });

  it('shows every picture it keeps, and keeps them small', () => {
    expect(pictures(page)).toEqual([]);
    expect(pictures(`${page}\n![a](docs/pictures/none.webp)`)).toContain('docs/pictures/none.webp is missing');
    expect(pictures(page, [...folder(), { path: `${PICTURES}/spare.webp`, size: LIMITS.still + 1 }])).toEqual([
      'docs/pictures/spare.webp is not used',
      'docs/pictures/spare.webp is too big',
    ]);
    expect(pictures(page, [...folder(), { path: `${PICTURES}/spare.gif`, size: LIMITS.all, moving: true }])).toContain('the pictures together are too big');
    expect(pictureNames(['.DS_Store', 'a.webp'])).toEqual(['a.webp']);
  });

  it('takes pictures from outside only for badges', () => {
    expect(outside(page)).toEqual([]);
    expect(outside('![a](https://example.com/a.png)')).not.toEqual([]);
  });

  it('has badges that say what package.json says', () => {
    expect(badges(page, pkg)).toEqual([]);
    expect(badges(page, { dependencies: { three: '0.1.0' }, devDependencies: { typescript: '9.0.0' } })).toHaveLength(2);
  });

  it('has words for every picture', () => {
    expect(words(page)).toEqual([]);
    expect(words('![](docs/pictures/hero.webp) <img src="a.png">')).toHaveLength(2);
  });

  it('names no address and no home folder', () => {
    expect(privacy(page)).toEqual([]);
    expect(privacy('write to someone@example.com')).toEqual(['an email address']);
    expect(privacy('see /Us' + 'ers/someone/code')).toEqual(['a path under a home folder']);
  });

  it('has one folded part that opens and closes', () => {
    expect(folded(page)).toEqual([]);
    expect(folded(page.replace('</details>', ''))).not.toEqual([]);
  });
});
