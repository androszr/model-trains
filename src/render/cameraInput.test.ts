import { MOUSE, TOUCH } from 'three';
import { describe, expect, it } from 'vitest';
import { applyCameraInput, blendOffset, type CameraInputTarget, DAMPING_FACTOR, ease, START_ELEVATION, startOffset } from './cameraInput';

function defaults(): CameraInputTarget {
  // three's own OrbitControls defaults.
  return {
    mouseButtons: { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN },
    touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
    zoomToCursor: false,
    enableDamping: false,
    dampingFactor: 0.05,
    screenSpacePanning: true,
  };
}

describe('applyCameraInput', () => {
  it('makes a plain drag slide the table and the other button turn it', () => {
    const controls = defaults();
    applyCameraInput(controls);
    expect(controls.mouseButtons).toEqual({ LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE });
  });

  it('makes one finger slide and two fingers pinch and turn', () => {
    const controls = defaults();
    applyCameraInput(controls);
    expect(controls.touches).toEqual({ ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE });
  });

  it('zooms toward the pointer, pans on the table plane and settles quickly', () => {
    const controls = defaults();
    applyCameraInput(controls);
    expect(controls.zoomToCursor).toBe(true);
    expect(controls.screenSpacePanning).toBe(false);
    expect(controls.enableDamping).toBe(true);
    expect(controls.dampingFactor).toBe(DAMPING_FACTOR);
    expect(DAMPING_FACTOR).toBeGreaterThan(0.05);
    expect(DAMPING_FACTOR).toBeLessThan(1);
  });
});

describe('startOffset', () => {
  it('stands `fit` away, from the south, at the starting elevation', () => {
    const o = startOffset(10);
    expect(Math.hypot(o.x, o.y, o.z)).toBeCloseTo(10, 12);
    expect(o.x).toBe(0);
    expect(o.z).toBeGreaterThan(0);
    expect(Math.atan2(o.y, o.z)).toBeCloseTo(START_ELEVATION, 12);
  });
});

describe('ease', () => {
  it('runs 0 to 1, symmetric about the middle, clamped outside', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
    expect(ease(0.25) + ease(0.75)).toBeCloseTo(1, 12);
  });
});

describe('blendOffset', () => {
  const from = { x: 3, y: 4, z: -2 };
  const to = startOffset(8);

  it('starts at `from` and ends at `to`', () => {
    const a = blendOffset(from, to, 0);
    const b = blendOffset(from, to, 1);
    expect(a.x).toBeCloseTo(from.x, 9);
    expect(a.y).toBeCloseTo(from.y, 9);
    expect(a.z).toBeCloseTo(from.z, 9);
    expect(b.x).toBeCloseTo(to.x, 9);
    expect(b.y).toBeCloseTo(to.y, 9);
    expect(b.z).toBeCloseTo(to.z, 9);
  });

  it('never dips toward the table between two views on opposite sides', () => {
    const north = { x: 0, y: 6, z: -8 };
    const south = { x: 0, y: 6, z: 8 };
    for (let i = 0; i <= 20; i += 1) {
      const o = blendOffset(north, south, i / 20);
      expect(Math.hypot(o.x, o.y, o.z)).toBeCloseTo(10, 9);
      expect(o.y).toBeCloseTo(6, 9);
    }
  });

  it('turns the short way round', () => {
    // From just west of north to just east of north: through north, not south.
    const a = { x: -1, y: 5, z: -10 };
    const b = { x: 1, y: 5, z: -10 };
    expect(blendOffset(a, b, 0.5).z).toBeLessThan(-9);
  });

  it('falls back to a straight blend from a zero offset', () => {
    expect(blendOffset({ x: 0, y: 0, z: 0 }, { x: 2, y: 4, z: 6 }, 0.5)).toEqual({ x: 1, y: 2, z: 3 });
  });
});
