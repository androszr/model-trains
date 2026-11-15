import { describe, expect, it } from 'vitest';
import { computeViewport, farPlane, fitDistance, nearPlane, panLimit } from './viewport';

describe('computeViewport', () => {
  it('passes a landscape desktop size through', () => {
    expect(computeViewport(1440, 900, 1)).toEqual({ width: 1440, height: 900, aspect: 1.6, pixelRatio: 1 });
  });

  it('gives a portrait phone an aspect below 1', () => {
    const view = computeViewport(390, 844, 2);
    expect(view.aspect).toBeLessThan(1);
    expect(view.aspect).toBeCloseTo(390 / 844, 12);
    expect(view.pixelRatio).toBe(2);
  });

  it('clamps the pixel ratio to between 1 and 2', () => {
    expect(computeViewport(800, 600, 3).pixelRatio).toBe(2);
    expect(computeViewport(800, 600, 0.5).pixelRatio).toBe(1);
  });

  it('floors a zero-sized window to 1 × 1 with a finite aspect', () => {
    const view = computeViewport(0, 0, 1);
    expect(view).toEqual({ width: 1, height: 1, aspect: 1, pixelRatio: 1 });
    expect(Number.isFinite(computeViewport(500, 0, 1).aspect)).toBe(true);
  });
});

describe('fitDistance', () => {
  it('stands further back on a portrait screen than on a landscape one', () => {
    expect(fitDistance(8, 6, 45, 390 / 844)).toBeGreaterThan(fitDistance(8, 6, 45, 16 / 9));
  });

  it('keeps the board inside the narrower field of view', () => {
    const d = fitDistance(8, 6, 45, 2);
    // The board's bounding circle (radius 5) subtends exactly the vertical view.
    expect(Math.asin(5 / d) * 2).toBeCloseTo((45 * Math.PI) / 180, 9);
  });

  it('fits a 24 × 14 board on a portrait phone', () => {
    const aspect = 390 / 844;
    const d = fitDistance(24, 14, 45, aspect);
    const radius = Math.hypot(24, 14) / 2;
    // On a portrait screen the horizontal view is the narrower one, and the
    // board's bounding circle subtends exactly that.
    const horizontal = 2 * Math.atan(Math.tan((22.5 * Math.PI) / 180) * aspect);
    expect(Math.asin(radius / d) * 2).toBeCloseTo(horizontal, 9);
  });
});

describe('panLimit', () => {
  it('is the radius of the circle that fits inside the board', () => {
    expect(panLimit(8, 6)).toBe(3);
    expect(panLimit(6, 8)).toBe(3);
    expect(panLimit(24, 14)).toBe(7);
  });

  it('keeps every reachable target point over the board', () => {
    for (const [width, depth] of [
      [8, 6],
      [6, 8],
      [3, 3],
      [10, 1],
    ] as const) {
      const limit = panLimit(width, depth);
      // The farthest the target can go is `limit` from the centre, in any direction.
      for (let step = 0; step < 72; step += 1) {
        const angle = (step / 72) * 2 * Math.PI;
        const x = limit * Math.cos(angle);
        const z = limit * Math.sin(angle);
        expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 1e-12);
        expect(Math.abs(z)).toBeLessThanOrEqual(depth / 2 + 1e-12);
      }
    }
  });

  it('is zero for a degenerate board', () => {
    expect(panLimit(0, 0)).toBe(0);
    expect(panLimit(0, 5)).toBe(0);
  });
});

describe('farPlane', () => {
  it('adds the whole board beyond the furthest zoom-out', () => {
    expect(farPlane(10, 3)).toBe(16);
  });

  it('is beyond the furthest zoom-out plus the whole board for a 24 × 14 board', () => {
    const radius = Math.hypot(24, 14) / 2;
    for (const aspect of [390 / 844, 0.3, 16 / 9]) {
      const fit = fitDistance(24, 14, 45, aspect) * 1.1;
      const maxDistance = fit * 2;
      expect(farPlane(maxDistance, radius)).toBeGreaterThan(maxDistance + radius);
      expect(farPlane(maxDistance, radius)).toBeCloseTo(maxDistance + 2 * radius, 9);
    }
  });
});

describe('nearPlane', () => {
  // As `src/app.ts` sets them for the 24 × 14 board.
  const radius = Math.hypot(24, 14) / 2;
  const minDistance = Math.max(0.6, radius * 0.25);

  it('stays below the closest zoom and never under 0.05', () => {
    expect(nearPlane(minDistance)).toBeLessThan(minDistance);
    expect(nearPlane(0.6)).toBeLessThan(0.6);
    expect(nearPlane(0.1)).toBe(0.05);
  });

  it('keeps the depth step at full zoom-out under a hundredth of a cell for a 24 × 14 board', () => {
    const near = nearPlane(minDistance);
    for (const aspect of [390 / 844, 0.3, 16 / 9]) {
      const maxDistance = fitDistance(24, 14, 45, aspect) * 1.1 * 2;
      // A 24-bit depth buffer resolves about z² / (near · 2²⁴) at distance z;
      // the thinnest layer gap on the table (slab under grass) is 0.01.
      expect(maxDistance ** 2 / (near * 2 ** 24)).toBeLessThan(0.01);
    }
  });
});
