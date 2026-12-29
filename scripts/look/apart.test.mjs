import { describe, expect, it } from 'vitest';
import { apart, APART } from './apart.mjs';

/** A 4 by 3 picture of one grey, with the dots in `changed` (`[x, y, step]`) lighter in one colour. */
function picture(changed = []) {
  const data = new Uint8Array(4 * 3 * 4).fill(100);
  for (const [x, y, step] of changed) data[(y * 4 + x) * 4 + 1] += step;
  return { width: 4, height: 3, channels: 4, data };
}

describe('the dots of two games compared', () => {
  it('lets a dot be 2 of 255 apart and no more', () => {
    expect(APART).toBe(2);
    expect(apart(picture(), picture([[1, 1, 2]]))).toEqual({ most: 2, over: 0, where: [] });
    expect(apart(picture(), picture([[1, 1, 3]]))).toEqual({ most: 3, over: 1, where: [[1, 1]] });
  });

  it('counts every dot over, wherever it is, and another size as all of them', () => {
    const all = picture(Array.from({ length: 12 }, (_, i) => [i % 4, Math.floor(i / 4), 5]));
    expect(apart(picture(), all).over).toBe(12);
    expect(apart(picture(), { ...picture(), width: 3 }).most).toBe(255);
  });
});
