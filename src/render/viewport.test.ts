import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import { hillClearance, hillHeightAt } from '../track/hill';
import type { Hill } from '../track/types';
import {
  clampCameraPose,
  pointerToNdc,
  closeLimits,
  closestZoom,
  computeViewport,
  farPlane,
  fitDistance,
  liftOffset,
  MAX_CLOSEST_ZOOM,
  MAX_POLAR_ANGLE,
  nearPlane,
  NEAR_REACH_BUDGET,
  nearPlaneReach,
  panLimit,
  polarLimit,
} from './viewport';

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
  it('is half the board diagonal, the circle through its corners', () => {
    expect(panLimit(8, 6)).toBe(5);
    expect(panLimit(6, 8)).toBe(5);
    expect(panLimit(24, 14)).toBeCloseTo(Math.hypot(24, 14) / 2, 12);
  });

  it('lets the target reach every edge and corner of the board', () => {
    for (const [width, depth] of [
      [8, 6],
      [6, 8],
      [3, 3],
      [10, 1],
      [24, 14],
    ] as const) {
      const limit = panLimit(width, depth);
      // The station sits by the board's short end: the target must reach the
      // middle of each side and each corner, not stop at the short side's half.
      for (const [x, z] of [
        [-width / 2, 0],
        [width / 2, 0],
        [0, -depth / 2],
        [0, depth / 2],
        [-width / 2, -depth / 2],
        [width / 2, depth / 2],
      ] as const) {
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(limit + 1e-12);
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

describe('polarLimit', () => {
  it('is the plain limit at any distance without a hill', () => {
    for (const d of [0, 0.6, 3.47, 50]) expect(polarLimit(d, 0)).toBe(MAX_POLAR_ANGLE);
  });

  it('keeps the camera at or above the clearance at every reachable distance', () => {
    const clearance = 1.15;
    const distances = [1.15, 3.47, 5, 10, 50];
    for (let d = clearance; d <= 60; d += 0.05) distances.push(d);
    for (const d of distances) {
      const polar = polarLimit(d, clearance);
      expect(d * Math.cos(polar), `distance ${d}`).toBeGreaterThanOrEqual(clearance - 1e-9);
      expect(polar).toBeLessThanOrEqual(MAX_POLAR_ANGLE);
      expect(polar).toBeGreaterThanOrEqual(0);
    }
  });

  it('is the plain limit far out, and tighter close in', () => {
    expect(polarLimit(50, 1.15)).toBe(MAX_POLAR_ANGLE);
    // As `src/app.ts` sets them for the sample board: at its closest zoom the
    // view is held about 24° above the table, well above the old ≈ 5°.
    const radius = Math.hypot(24, 14) / 2;
    for (const aspect of [390 / 844, 16 / 9, 3]) {
      const maxDistance = fitDistance(24, 14, 45, aspect) * 1.1 * 2;
      const limits = closeLimits(Math.max(0.6, radius * 0.25), hillClearance(sampleLayout), 45, aspect, maxDistance);
      const elevation = Math.PI / 2 - polarLimit(limits.minDistance, limits.clearance);
      expect(elevation, `aspect ${aspect}`).toBeGreaterThan((15 * Math.PI) / 180);
      expect(elevation, `aspect ${aspect}`).toBeLessThan((25 * Math.PI) / 180);
      expect(polarLimit(limits.minDistance * 20, limits.clearance)).toBe(MAX_POLAR_ANGLE);
    }
  });

  it('never returns NaN for a distance at or below the clearance', () => {
    expect(polarLimit(1, 1.15)).toBe(0);
    expect(polarLimit(0, 1.15)).toBe(0);
  });
});

describe('closeLimits', () => {
  const aspects = [390 / 844, 1, 16 / 9, 3, 30];
  const radius = Math.hypot(24, 14) / 2;
  const base = Math.max(0.6, radius * 0.25);

  it('is the old closest zoom and near clip without a hill', () => {
    for (const aspect of aspects) {
      expect(closeLimits(base, 0, 45, aspect)).toEqual({ minDistance: base, near: nearPlane(base), clearance: 0 });
      expect(closeLimits(base, 0, 45, aspect, 200)).toEqual({ minDistance: base, near: nearPlane(base), clearance: 0 });
    }
  });

  it('keeps the floor above the hill by the near clip reach, and the closest zoom above the floor', () => {
    for (const aspect of aspects) {
      for (const b of [0.6, 1, base, 10]) {
        for (const top of [0.95, 1.15, 2.15]) {
          const limits = closeLimits(b, top, 45, aspect);
          expect(limits.clearance).toBeGreaterThanOrEqual(top + nearPlaneReach(limits.near, 45, aspect) - 1e-9);
          expect(limits.minDistance).toBeGreaterThanOrEqual(limits.clearance - 1e-9);
          expect(limits.minDistance).toBeGreaterThanOrEqual(b);
          expect(limits.near).toBeGreaterThan(0);
          expect(limits.near).toBeLessThan(limits.minDistance);
        }
      }
    }
  });

  it('keeps the closest zoom on the sample board, pulling the near clip in instead', () => {
    for (const aspect of [390 / 844, 16 / 9, 3]) {
      const limits = closeLimits(base, hillClearance(sampleLayout), 45, aspect, fitDistance(24, 14, 45, aspect) * 2.2);
      expect(limits.minDistance).toBe(base);
      expect(limits.near).toBeLessThan(nearPlane(base));
      expect(limits.near).toBeGreaterThanOrEqual(0.05);
      // The reach budget, or a little more where depth precision holds the near clip out.
      expect(limits.clearance).toBeGreaterThanOrEqual(hillClearance(sampleLayout) + NEAR_REACH_BUDGET - 1e-9);
      expect(limits.clearance).toBeLessThan(hillClearance(sampleLayout) + 2 * NEAR_REACH_BUDGET);
    }
  });

  it('still keeps the depth step at full zoom-out under a hundredth of a cell with a hill', () => {
    for (const aspect of [390 / 844, 0.3, 16 / 9, 3]) {
      const maxDistance = fitDistance(24, 14, 45, aspect) * 1.1 * 2;
      const limits = closeLimits(base, hillClearance(sampleLayout), 45, aspect, maxDistance);
      expect(limits.clearance).toBeGreaterThanOrEqual(hillClearance(sampleLayout) + nearPlaneReach(limits.near, 45, aspect) - 1e-9);
      expect(maxDistance ** 2 / (limits.near * 2 ** 24), `aspect ${aspect}`).toBeLessThan(0.01);
    }
  });

  it('reaches the near clip corners, at least the near distance', () => {
    const t = Math.tan((22.5 * Math.PI) / 180);
    expect(nearPlaneReach(2, 45, 1)).toBeCloseTo(2 * Math.sqrt(1 + 2 * t * t), 12);
    expect(nearPlaneReach(1, 45, 0.5)).toBeGreaterThan(1);
  });
});

describe('liftOffset', () => {
  it('leaves an offset that is high enough, or any offset without a hill', () => {
    expect(liftOffset({ x: 1, y: 5, z: 1 }, 1.15)).toEqual({ x: 1, y: 5, z: 1 });
    expect(liftOffset({ x: 3, y: 0.2, z: 0 }, 0)).toEqual({ x: 3, y: 0.2, z: 0 });
  });

  it('lifts a low offset to the limit, keeping its length and compass direction', () => {
    const low = { x: 2, y: 0.3, z: -2 };
    const lifted = liftOffset(low, 1.7);
    const d = Math.hypot(low.x, low.y, low.z);
    expect(Math.hypot(lifted.x, lifted.y, lifted.z)).toBeCloseTo(d, 12);
    expect(Math.atan2(lifted.z, lifted.x)).toBeCloseTo(Math.atan2(low.z, low.x), 12);
    expect(lifted.y).toBeCloseTo(d * Math.cos(polarLimit(d, 1.7)), 12);
    expect(lifted.y).toBeGreaterThanOrEqual(1.7 - 1e-9);
  });
});

describe('the camera at its closest and flattest over the sample hill', () => {
  const hill = sampleLayout.hill as Hill;
  const radius = Math.hypot(24, 14) / 2;
  const centre = { x: 12, z: 7 };
  const limit = panLimit(24, 14);

  // Every way the camera can be placed after a frame: the target anywhere
  // in reach near the hill, any compass direction, at the closest zoom and a
  // little further, lying as flat as the limit allows — including a camera a
  // fast zoom left too low, lifted back by `liftOffset`.
  // An exhaustive sweep of about 1.6 million corners: a per-corner `expect`
  // made it take over 30 s, so misses are counted and asserted once.
  it('never puts a corner of the near clip below the hill top', () => {
    const below: { aspect: number; tx: number; tz: number; step: number; d: number; cx: number; cy: number; y: number }[] = [];
    for (const aspect of [390 / 844, 0.3, 16 / 9, 3]) {
      const limits = closeLimits(Math.max(0.6, radius * 0.25), hillClearance(sampleLayout), 45, aspect, fitDistance(24, 14, 45, aspect) * 2.2);
      const camera = new PerspectiveCamera(45, aspect, limits.near, 100);
      camera.updateProjectionMatrix();
      // One assertion per aspect rather than per corner: a million `expect` calls made this test time out on a busy machine.
      let checked = 0;
      let lowest = Number.POSITIVE_INFINITY;
      for (let tx = 0; tx <= 8; tx += 0.5) {
        for (let tz = 3; tz <= 11; tz += 0.5) {
          if (Math.hypot(tx - centre.x, tz - centre.z) > limit) continue;
          for (let step = 0; step < 24; step += 1) {
            const azimuth = (step / 24) * 2 * Math.PI;
            for (const d of [limits.minDistance, limits.minDistance * 1.5, 8]) {
              const polar = polarLimit(d, limits.clearance);
              const fast = liftOffset({ x: d * Math.cos(azimuth), y: 0.05, z: d * Math.sin(azimuth) }, limits.clearance);
              for (const offset of [
                { x: d * Math.sin(polar) * Math.cos(azimuth), y: d * Math.cos(polar), z: d * Math.sin(polar) * Math.sin(azimuth) },
                fast,
              ]) {
                camera.position.set(tx + offset.x, offset.y, tz + offset.z);
                camera.lookAt(tx, 0, tz);
                camera.updateMatrixWorld(true);
                for (const [cx, cy] of [
                  [-1, -1],
                  [1, -1],
                  [1, 1],
                  [-1, 1],
                  [0, 0],
                ] as const) {
                  const corner = new Vector3(cx, cy, -1).unproject(camera);
                  // Above the peak, so above the mound wherever the corner is.
                  lowest = Math.min(lowest, corner.y - hill.height, corner.y - hillHeightAt(hill, 'ns', corner.x, corner.z));
                  checked += 1;
                }
              }
            }
          }
        }
      }
      expect(lowest).toBeGreaterThan(0);
      expect(checked).toBeGreaterThan(1000);
    }
    expect(below).toEqual([]);
  }, 30_000); // the sweep runs 5–10 s on a busy machine; the 5 s default failed it on load, not on a wrong answer
});

describe('closestZoom', () => {
  const small = Math.hypot(24, 14) / 2;
  const grown = Math.hypot(40, 24) / 2;

  it('is unchanged for the original 24 × 14 board', () => {
    expect(closestZoom(small)).toBeCloseTo(small * 0.25, 12);
    expect(MAX_CLOSEST_ZOOM).toBeCloseTo(small * 0.25, 12);
  });

  it('lets a grown board zoom in as close as the original did', () => {
    expect(closestZoom(grown, fitDistance(40, 24, 45, 16 / 9) * 2.2)).toBeCloseTo(MAX_CLOSEST_ZOOM, 12);
  });

  it('is at least 0.6 for a tiny board', () => {
    expect(closestZoom(0.1)).toBe(0.6);
  });

  it('keeps the depth step at full zoom-out under the thinnest layer gap on every screen', () => {
    for (const aspect of [390 / 844, 0.3, 1, 16 / 9, 3]) {
      const maxDistance = fitDistance(40, 24, 45, aspect) * 1.1 * 2;
      const zoom = closestZoom(grown, maxDistance);
      expect(maxDistance ** 2 / (nearPlane(zoom) * 2 ** 24), `aspect ${aspect}`).toBeLessThan(0.01);
      // With the sample's hill the near clip is pulled in, but never past that bound either.
      const limits = closeLimits(zoom, hillClearance(sampleLayout), 45, aspect, maxDistance);
      expect(maxDistance ** 2 / (limits.near * 2 ** 24), `aspect ${aspect} with hill`).toBeLessThan(0.01);
    }
  });
});

describe('clampCameraPose', () => {
  const limits = { panLimit: 10, minDistance: 2, maxDistance: 40, clearance: 0 };

  it('returns an in-range pose equal', () => {
    const pose = { target: { x: 3, y: 0, z: -4 }, offset: { x: 5, y: 8, z: 6 } };
    expect(clampCameraPose(pose, limits)).toEqual(pose);
  });

  it('pulls a target beyond panLimit to exactly panLimit on the same bearing with y 0', () => {
    const out = clampCameraPose({ target: { x: 30, y: 2, z: 40 }, offset: { x: 5, y: 8, z: 6 } }, limits);
    expect(Math.hypot(out.target.x, out.target.z)).toBeCloseTo(10, 9);
    expect(out.target.x / out.target.z).toBeCloseTo(30 / 40, 9);
    expect(out.target.y).toBe(0);
  });

  it('pushes an offset shorter than minDistance out along the same direction', () => {
    const out = clampCameraPose({ target: { x: 0, y: 0, z: 0 }, offset: { x: 0.3, y: 0.4, z: 0 } }, limits);
    expect(Math.hypot(out.offset.x, out.offset.y, out.offset.z)).toBeCloseTo(2, 9);
    expect(out.offset.y / out.offset.x).toBeCloseTo(4 / 3, 9);
  });

  it('pulls an offset longer than maxDistance in', () => {
    const out = clampCameraPose({ target: { x: 0, y: 0, z: 0 }, offset: { x: 300, y: 400, z: 0 } }, limits);
    expect(Math.hypot(out.offset.x, out.offset.y, out.offset.z)).toBeCloseTo(40, 9);
  });

  it('lifts an offset under the clearance exactly as liftOffset would', () => {
    const withHill = { ...limits, clearance: 3 };
    const offset = { x: 8, y: 0.5, z: 0 };
    const out = clampCameraPose({ target: { x: 0, y: 0, z: 0 }, offset }, withHill);
    expect(out.offset).toEqual(liftOffset(offset, 3));
    expect(out.offset.y).toBeGreaterThan(offset.y);
  });

  it('does not change the pose it was given', () => {
    const pose = { target: { x: 30, y: 2, z: 40 }, offset: { x: 500, y: 8, z: 6 } };
    const copy = structuredClone(pose);
    clampCameraPose(pose, limits);
    expect(pose).toEqual(copy);
  });
});

describe('pointerToNdc', () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };

  it('maps the four corners to the corners of the unit square, y upwards', () => {
    expect(pointerToNdc(100, 50, rect)).toEqual({ x: -1, y: 1 });
    expect(pointerToNdc(500, 50, rect)).toEqual({ x: 1, y: 1 });
    expect(pointerToNdc(100, 250, rect)).toEqual({ x: -1, y: -1 });
    expect(pointerToNdc(500, 250, rect)).toEqual({ x: 1, y: -1 });
  });

  it('maps the centre to the origin', () => {
    const centre = pointerToNdc(300, 150, rect);
    expect(centre.x).toBeCloseTo(0, 12);
    expect(centre.y).toBeCloseTo(0, 12);
  });

  it('gives the centre for a canvas with no size', () => {
    expect(pointerToNdc(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});
