import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { PALETTE } from '../palette';
import { beforeToneMapping, roomShadeAt, toneMapped } from './exactColour';

describe('a colour kept through the tone mapping', () => {
  it('finds the light that comes out as the colour', () => {
    for (const hex of [PALETTE.ballast, PALETTE.grass]) {
      const wanted = new Color(hex).toArray();
      toneMapped(beforeToneMapping(hex).toArray()).forEach((value, i) => expect(value).toBeCloseTo(wanted[i] as number, 2));
    }
  });

  it('comes as near as the curve allows for the gold, whose blue it cannot quite reach', () => {
    const wanted = new Color(PALETTE.goldMark).toArray();
    const got = toneMapped(beforeToneMapping(PALETTE.goldMark).toArray());
    got.forEach((value, i) => expect(Math.abs(value - (wanted[i] as number))).toBeLessThan(0.06));
  });
});

describe('the room in the real look', () => {
  it('keeps all its light by day and less of it, a little blue, by night', () => {
    expect(roomShadeAt(0).toArray()).toEqual([1, 1, 1]);
    const night = roomShadeAt(2);
    expect(night.r).toBeLessThan(0.5);
    expect(night.b).toBeGreaterThan(night.r);
    expect(roomShadeAt(1.5).r).toBeLessThan(roomShadeAt(1).r);
  });
});
