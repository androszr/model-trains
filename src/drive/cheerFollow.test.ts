import { describe, expect, it } from 'vitest';
import { createCheerFollow } from './cheerFollow';

function setUp() {
  let time = 1000;
  const sent: [string, number][] = [];
  const follow = createCheerFollow(() => time, (next, seconds) => sent.push([next, seconds]));
  const wait = (seconds: number) => {
    time += seconds * 1000;
  };
  return { follow, sent, wait };
}

describe('createCheerFollow', () => {
  it('counts only the first press after a cheer', () => {
    const { follow, sent, wait } = setUp();
    follow.followed('go');
    follow.cheered();
    wait(4);
    follow.followed('build');
    follow.followed('go');
    expect(sent).toEqual([['build', 4]]);
  });

  it('counts nothing once the table has been given up', () => {
    const { follow, sent } = setUp();
    follow.cheered();
    follow.forget();
    follow.followed('go');
    expect(sent).toEqual([]);
  });
});
