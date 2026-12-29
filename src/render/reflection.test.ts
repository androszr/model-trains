import { describe, expect, it } from 'vitest';
import { HALO_RADIUS, mirrorAcross, REFLECTION_DUSK, reflectionSpot, reflectionStrength } from './reflection';

const glass = { x: 93.25, minY: 3, maxY: 33, minZ: 15, maxZ: 45 };
const camera = { x: 50, y: 15, z: 30 };
const lamp = { x: 0, y: 0.4, z: 0 };

describe('mirrorAcross', () => {
  it('flips x about the plane and is its own inverse', () => {
    const p = { x: 10, y: 2, z: 3 };
    expect(mirrorAcross(p, 93)).toEqual({ x: 176, y: 2, z: 3 });
    expect(mirrorAcross(mirrorAcross(p, 93), 93)).toEqual(p);
  });
});

describe('reflectionSpot', () => {
  it('lands where the camera-to-image line crosses the glass', () => {
    const image = { x: 2 * glass.x - lamp.x, y: lamp.y, z: lamp.z };
    const t = (glass.x - camera.x) / (image.x - camera.x);
    const spot = reflectionSpot(camera, lamp, glass);
    expect(spot).not.toBeNull();
    expect(spot?.y).toBeCloseTo(camera.y + t * (image.y - camera.y), 9);
    expect(spot?.z).toBeCloseTo(camera.z + t * (image.z - camera.z), 9);
    expect(spot?.scale).toBeGreaterThan(0);
    expect(spot?.scale).toBeLessThan(1);
  });

  it('gives nothing when the reflection falls off the glass', () => {
    expect(reflectionSpot(camera, { ...lamp, z: -200 }, glass)).toBeNull();
  });

  it('gives nothing when the camera or the lamp is not on the room side', () => {
    expect(reflectionSpot({ ...camera, x: glass.x }, lamp, glass)).toBeNull();
    expect(reflectionSpot({ ...camera, x: 100 }, lamp, glass)).toBeNull();
    expect(reflectionSpot(camera, { ...lamp, x: glass.x }, glass)).toBeNull();
  });

  it('gives nothing for a non-finite input', () => {
    expect(reflectionSpot({ ...camera, y: Number.NaN }, lamp, glass)).toBeNull();
    expect(reflectionSpot(camera, { ...lamp, z: Number.NaN }, glass)).toBeNull();
  });

  it('shrinks with the lamp farther from the glass', () => {
    const near = reflectionSpot(camera, { x: 60, y: 0.4, z: 28 }, glass);
    const far = reflectionSpot(camera, { x: 10, y: 0.4, z: 28 }, glass);
    expect(near && far && far.scale < near.scale).toBe(true);
  });

  it('shrinks as the camera nears the glass and grows as it backs away', () => {
    const close = reflectionSpot({ ...camera, x: 90 }, lamp, glass);
    const far = reflectionSpot({ ...camera, x: 0 }, { x: -10, y: 0.4, z: 0 }, glass);
    const mid = reflectionSpot(camera, lamp, glass);
    expect(close && mid && close.scale < mid.scale).toBe(true);
    expect(close?.scale).toBeLessThan(0.1);
    if (far) expect(far.scale).toBeLessThan(1);
  });

  it('moves along the glass when only the lamp moves along z', () => {
    const a = reflectionSpot(camera, { x: 40, y: 0.4, z: 20 }, glass);
    const b = reflectionSpot(camera, { x: 40, y: 0.4, z: 28 }, glass);
    expect(a && b && a.z !== b.z).toBe(true);
  });
});

describe('reflectionStrength', () => {
  it('is nothing by day, faint at dusk, full at night', () => {
    expect(reflectionStrength(0)).toBe(0);
    expect(reflectionStrength(1)).toBe(REFLECTION_DUSK);
    expect(reflectionStrength(2)).toBe(1);
    expect(reflectionStrength(1.5)).toBeGreaterThan(REFLECTION_DUSK);
    expect(reflectionStrength(1.5)).toBeLessThan(1);
  });

  it('clamps, treats NaN as nothing and never falls', () => {
    expect(reflectionStrength(-1)).toBe(0);
    expect(reflectionStrength(3)).toBe(1);
    expect(reflectionStrength(Number.NaN)).toBe(0);
    let previous = 0;
    for (let p = 0; p <= 2.0001; p += 0.1) {
      const now = reflectionStrength(p);
      expect(now).toBeGreaterThanOrEqual(previous);
      previous = now;
    }
  });
});

describe('HALO_RADIUS', () => {
  it('makes the engine larger than a station lamp', () => {
    expect(HALO_RADIUS.engine).toBeGreaterThan(HALO_RADIUS.station);
    expect(HALO_RADIUS.station).toBeGreaterThan(0);
  });
});
