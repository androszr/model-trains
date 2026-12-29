import { describe, expect, it } from 'vitest';
import { DEFAULT_JOBS, gameTime, keyEvent, parseAction, parseAll, parseDate, parseFlags, parseSize, pool } from './args.mjs';

describe('sizes, dates and flags', () => {
  it('reads a size', () => {
    expect(parseSize('1280x720')).toEqual({ width: 1280, height: 720 });
  });
  it.each(['1280', '0x720', '1280x0', 'axb', '', undefined])('refuses the size %s', (text) => {
    expect(() => parseSize(text)).toThrow(/bad size/);
  });
  it('starts a date at 10:00 local', () => {
    expect(new Date(parseDate('2027-01-02') * 1000).toString()).toContain('Jan 02 2027 10:00:00');
  });
  it.each(['2027-02-30', '2027-13-01', '2027-1-2', 'tomorrow', undefined])('refuses the date %s', (text) => {
    expect(() => parseDate(text)).toThrow(/bad date/);
  });
  it('reads flags and refuses bad ones', () => {
    expect(parseFlags(['--size', '800x600', '--clear', '--profile', 'kid', '--no-build'])).toEqual({
      sizes: [{ width: 800, height: 600 }], date: undefined, profile: 'kid', clear: true, build: false, look: undefined,
    });
    expect(parseFlags(['--look', 'laptop']).look).toBe('laptop');
    expect(() => parseFlags(['--look', 'shiny'])).toThrow(/look/);
    expect(() => parseFlags(['--profile', '../up'])).toThrow(/profile/);
    expect(() => parseFlags(['--nope'])).toThrow(/unknown flag/);
    expect(() => parseFlags(['--size'])).toThrow(/bad size/);
  });
});

describe('all the scripts at once', () => {
  it('plays every script unless some are named', () => {
    expect(parseAll([])).toEqual({ names: [], sizes: [], jobs: DEFAULT_JOBS, build: true, skipPassed: false });
    expect(parseAll(['towns', '04-record', '--jobs', '3', '--size', '800x600', '--no-build'])).toEqual({
      names: ['towns', '04-record'], sizes: [{ width: 800, height: 600 }], jobs: 3, build: false, skipPassed: false,
    });
  });
  it('skips earlier passes only when asked, and only for a whole run', () => {
    expect(parseAll(['towns', '--skip-passed'])).toMatchObject({ names: ['towns'], skipPassed: true });
    expect(() => parseFlags(['--skip-passed'])).toThrow(/unknown flag/);
  });
  it('only lowers the number at a time, never past the shared places', () => {
    expect(parseAll(['--jobs', '8']).jobs).toBe(6);
    expect(parseAll(['--jobs', '3']).jobs).toBe(3);
  });
  it.each(['0', '17', '2.5', 'x', undefined])('refuses %s at a time', (jobs) => {
    expect(() => parseAll(['--jobs', jobs])).toThrow(/--jobs/);
  });
  it.each(['--profile', '--date', '../up'])('refuses %s', (word) => {
    expect(() => parseAll([word])).toThrow(/unknown flag/);
  });
  it('runs no more than it was told at a time, and keeps the order', async () => {
    let now = 0;
    let most = 0;
    const answers = await pool([5, 1, 4, 2, 3], 2, async (n) => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, n));
      now--;
      return n * 10;
    });
    expect(answers).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
  });
});

describe('session actions', () => {
  it.each([
    [['look'], { verb: 'look' }],
    [['click', '1', '2'], { verb: 'click', x: 1, y: 2 }],
    [['rightclick', '1', '2'], { verb: 'rightclick', x: 1, y: 2 }],
    [['move', '1', '2'], { verb: 'move', x: 1, y: 2 }],
    [['drag', '1', '2', '3', '4', '5', '6'], { verb: 'drag', points: [[1, 2], [3, 4], [5, 6]] }],
    [['rightdrag', '1', '2', '3', '4'], { verb: 'rightdrag', points: [[1, 2], [3, 4]] }],
    [['wheel', '1', '2', '-100'], { verb: 'wheel', x: 1, y: 2, amount: -100 }],
    [['key', 'Space'], { verb: 'key', name: 'Space' }],
    [['wait', '60'], { verb: 'wait', seconds: 60 }],
  ])('reads %j', (words, action) => {
    expect(parseAction(words)).toEqual(action);
  });
  it.each([
    ['look', '1'],
    ['click', '1'],
    ['click', 'a', 'b'],
    ['click', '', '2'],
    ['move', '1'],
    ['rightclick'],
    ['drag', '1', '2'],
    ['rightdrag', '1', '2', '3'],
    ['wheel', '1', '2'],
    ['key'],
    ['key', 'Hyper'],
    ['wait'],
    ['wait', '61'],
    ['wait', '0'],
    ['eval', '1+1'],
    ['state'],
    ['text'],
  ])('refuses %j', (...words) => {
    expect(() => parseAction(words)).toThrow();
  });
});

describe('keys and time', () => {
  it.each([
    ['Space', 'Space', 32],
    ['ArrowUp', 'ArrowUp', 38],
    ['ArrowDown', 'ArrowDown', 40],
    ['ArrowLeft', 'ArrowLeft', 37],
    ['ArrowRight', 'ArrowRight', 39],
    ['w', 'KeyW', 87],
    ['7', 'Digit7', 55],
    ['Escape', 'Escape', 27],
    ['Enter', 'Enter', 13],
  ])('names %s', (name, code, vk) => {
    expect(keyEvent(name)).toMatchObject({ code, vk });
  });
  it('writes game time as m:ss', () => {
    expect(gameTime(0)).toBe('0:00');
    expect(gameTime(65_400)).toBe('1:05');
  });
  it('writes a minute added up frame by frame as 1:00', () => {
    let milliseconds = 0;
    for (let i = 0; i < 3600; i++) milliseconds += 1000 / 60;
    expect(milliseconds).toBeLessThan(60_000);
    expect(gameTime(milliseconds)).toBe('1:00');
  });
});
