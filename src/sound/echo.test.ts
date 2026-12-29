import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { makeLayout, westHill, westLoop } from '../track/testLayouts';
import { type TunnelBore, tunnelBore } from '../track/tunnelBore';
import { ECHO_FADE, echoStarted, tunnelEcho } from './echo';

const bore = (): TunnelBore => {
  const layout = makeLayout(westLoop(), 6, 11);
  layout.hill = westHill();
  const b = tunnelBore(layout);
  if (!b) throw new Error('west bore expected');
  return b;
};

/** A board point `along` the axis from mouth 0 and `across` to the side. */
const at = (b: TunnelBore, along: number, across = 0): [number, number] => [
  b.mouths[0].x + b.dir.x * along + b.dir.z * across,
  b.mouths[0].z + b.dir.z * along - b.dir.x * across,
];

describe('tunnelEcho', () => {
  it('is 0 for a null bore', () => {
    expect(tunnelEcho(null, 3, 4)).toBe(0);
  });

  it('is 0 for a bad coordinate', () => {
    const b = bore();
    expect(tunnelEcho(b, Number.NaN, 5)).toBe(0);
    expect(tunnelEcho(b, 1.5, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('is 1 at the middle of the bore', () => {
    const b = bore();
    expect(tunnelEcho(b, ...at(b, b.length / 2))).toBeCloseTo(1, 9);
  });

  it('is one half at either mouth', () => {
    const b = bore();
    expect(tunnelEcho(b, ...at(b, 0))).toBeCloseTo(0.5, 9);
    expect(tunnelEcho(b, ...at(b, b.length))).toBeCloseTo(0.5, 9);
  });

  it('is 0 a fade outside and 1 a fade inside either mouth', () => {
    const b = bore();
    expect(tunnelEcho(b, ...at(b, -ECHO_FADE))).toBeCloseTo(0, 9);
    expect(tunnelEcho(b, ...at(b, b.length + ECHO_FADE))).toBeCloseTo(0, 9);
    expect(tunnelEcho(b, ...at(b, ECHO_FADE))).toBeCloseTo(1, 9);
    expect(tunnelEcho(b, ...at(b, b.length - ECHO_FADE))).toBeCloseTo(1, 9);
  });

  it('is 0 well outside a mouth', () => {
    const b = bore();
    expect(tunnelEcho(b, ...at(b, -3))).toBe(0);
  });

  it('is 0 beside the bore', () => {
    const b = bore();
    expect(tunnelEcho(b, ...at(b, b.length / 2, b.halfWidth + 0.1))).toBe(0);
  });

  it('never falls walking in, and rises through the fade', () => {
    const b = bore();
    let last = -1;
    for (let i = 0; i <= 10; i += 1) {
      const along = -1 + ((b.length / 2 + 1) * i) / 10;
      const level = tunnelEcho(b, ...at(b, along));
      expect(level).toBeGreaterThanOrEqual(last);
      if (along > -ECHO_FADE && along < ECHO_FADE) expect(level).toBeGreaterThan(last);
      last = level;
    }
  });

  it('is the same distance past either mouth', () => {
    const b = bore();
    for (const d of [-0.25, 0, 0.25]) {
      const first = tunnelEcho(b, ...at(b, -d));
      const second = tunnelEcho(b, ...at(b, b.length + d));
      expect(first).toBeCloseTo(second, 9);
    }
  });

  it('stays within 0 and 1 over a grid', () => {
    const b = bore();
    for (let x = -2; x <= 6; x += 0.25) {
      for (let z = 0; z <= 12; z += 0.25) {
        const level = tunnelEcho(b, x, z);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  it('reads the sample layout: 1 in the middle, 0 at the board corner', () => {
    const b = tunnelBore(sampleLayout);
    expect(b).not.toBeNull();
    if (!b) return;
    expect(tunnelEcho(b, ...at(b, b.length / 2))).toBeCloseTo(1, 9);
    expect(tunnelEcho(b, 0, 0)).toBe(0);
  });
});

describe('echoStarted', () => {
  it('fires only on the rise from silence', () => {
    expect(echoStarted(0, 0.2)).toBe(true);
    expect(echoStarted(0.2, 0.6)).toBe(false);
    expect(echoStarted(0.6, 0)).toBe(false);
    expect(echoStarted(0, 0)).toBe(false);
    expect(echoStarted(Number.NaN, 0.5)).toBe(true);
  });
});
