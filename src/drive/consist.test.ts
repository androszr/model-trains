import { describe, expect, it } from 'vitest';
import { MAX_WAGON_COUNT } from '../track/wagons';
import { asWagonChange, canChangeWagons, changeWagons, clampWagonCount, describeWagons } from './consist';
import { applyAction, createThrottle, type ThrottleState } from './throttle';

const stopped = createThrottle();
const moving = applyAction(stopped, 'notch-up');
const braking: ThrottleState = { ...stopped, speed: 1 };
const reversing: ThrottleState = { ...stopped, pendingReverse: true };

describe('clampWagonCount', () => {
  it('falls back to three for anything unreadable', () => {
    for (const bad of [undefined, NaN, '4', {}, null]) expect(clampWagonCount(bad)).toBe(3);
  });
  it('floors and clamps', () => {
    expect(clampWagonCount(2.9)).toBe(2);
    expect(clampWagonCount(-1)).toBe(0);
    expect(clampWagonCount(99)).toBe(MAX_WAGON_COUNT);
  });
});

describe('canChangeWagons', () => {
  it('is true only when stopped', () => {
    expect(canChangeWagons(stopped)).toBe(true);
    expect(canChangeWagons(moving)).toBe(false);
    expect(canChangeWagons(braking)).toBe(false);
    expect(canChangeWagons(reversing)).toBe(false);
  });
});

describe('changeWagons', () => {
  it('adds and removes one while stopped', () => {
    expect(changeWagons(3, 'add-wagon', stopped)).toBe(4);
    expect(changeWagons(3, 'remove-wagon', stopped)).toBe(2);
  });
  it('stays within none to eight', () => {
    expect(changeWagons(8, 'add-wagon', stopped)).toBe(8);
    expect(changeWagons(0, 'remove-wagon', stopped)).toBe(0);
  });
  it('refuses while moving', () => {
    expect(changeWagons(3, 'add-wagon', moving)).toBe(3);
  });
  it('treats a nonsense count as three', () => {
    expect(changeWagons(NaN, 'add-wagon', stopped)).toBe(4);
  });
});

describe('changeWagons edges', () => {
  it('refuses a removal while moving, braking or waiting to reverse', () => {
    for (const s of [moving, braking, reversing]) expect(changeWagons(3, 'remove-wagon', s)).toBe(3);
  });
  it('steps down from one to none, and clamps an out-of-range count before changing it', () => {
    expect(changeWagons(1, 'remove-wagon', stopped)).toBe(0);
    expect(changeWagons(99, 'add-wagon', stopped)).toBe(MAX_WAGON_COUNT);
    expect(changeWagons(-5, 'remove-wagon', stopped)).toBe(0);
  });
  it('can walk the whole range from none to eight and back', () => {
    let n = 0;
    for (let i = 0; i < 12; i++) n = changeWagons(n, 'add-wagon', stopped);
    expect(n).toBe(MAX_WAGON_COUNT);
    for (let i = 0; i < 12; i++) n = changeWagons(n, 'remove-wagon', stopped);
    expect(n).toBe(0);
  });
});

describe('describeWagons', () => {
  it('reads naturally', () => {
    expect(describeWagons(0)).toBe('No wagons');
    expect(describeWagons(1)).toBe('1 wagon');
    expect(describeWagons(3)).toBe('3 wagons');
    expect(describeWagons(8)).toBe('8 wagons');
  });
  it('describes the clamped count', () => {
    expect(describeWagons(99)).toBe('8 wagons');
    expect(describeWagons(-2)).toBe('No wagons');
  });
});

describe('asWagonChange', () => {
  it('accepts only the two changes', () => {
    expect(asWagonChange('add-wagon')).toBe('add-wagon');
    expect(asWagonChange('faster')).toBeNull();
  });
});
