import { describe, expect, it } from 'vitest';
import { placeTag, TAG_GAP } from './stationTag';

describe('placeTag', () => {
  it('sits above and to the right of the pointer when there is room', () => {
    expect(placeTag(200, 200, 100, 30, 1000, 800)).toEqual({ left: 200 + TAG_GAP, top: 200 - TAG_GAP - 30 });
  });

  it('flips to the left near the right edge', () => {
    expect(placeTag(950, 200, 100, 30, 1000, 800).left).toBe(950 - TAG_GAP - 100);
  });

  it('flips below near the top edge', () => {
    expect(placeTag(200, 10, 100, 30, 1000, 800).top).toBe(10 + TAG_GAP);
  });

  it('stays inside a window narrower than the tag allows', () => {
    const at = placeTag(50, 50, 200, 30, 120, 800);
    expect(at.left).toBe(TAG_GAP / 2);
  });
});
