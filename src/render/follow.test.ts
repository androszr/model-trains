import { describe, expect, it } from 'vitest';
import {
  carryCamera,
  clampToBoard,
  engineWorldPoint,
  followKeyPressed,
  followReleased,
  followStarted,
  followTarget,
  gestureEnded,
  gestureStarted,
  NO_GESTURE,
  releaseRadius,
  rideTarget,
  targetMoved,
} from './follow';

const key = (over: Partial<Parameters<typeof followKeyPressed>[0]> = {}): Parameters<typeof followKeyPressed>[0] => ({
  key: 'f',
  code: 'KeyF',
  repeat: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: null,
  ...over,
});

const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('followTarget', () => {
  it('leaves the target alone when no time passed', () => {
    expect(followTarget({ x: 1, y: 2, z: 3 }, { x: 9, y: 9, z: 9 }, 0)).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('lands exactly on the engine after a long gap', () => {
    expect(followTarget({ x: 0, y: 0, z: 0 }, { x: 4, y: 1, z: -2 }, 5)).toEqual({ x: 4, y: 1, z: -2 });
  });

  it('settles on a fixed engine within 60 frames', () => {
    let target = { x: 0, y: 0, z: 0 };
    const engine = { x: 6, y: 0.1, z: -3 };
    for (let i = 0; i < 60; i += 1) target = followTarget(target, engine, 1 / 60);
    expect(dist(target, engine)).toBeLessThan(1e-3);
  });

  it('keeps the engine centred lap after lap', () => {
    // A pretend engine walked round a 64-point circle, one point a frame, two laps.
    const at = (i: number): { x: number; y: number; z: number } => {
      const a = (i / 64) * Math.PI * 2;
      return { x: 5 * Math.cos(a), y: 0.1, z: 5 * Math.sin(a) };
    };
    let target = { x: 0, y: 0, z: 0 };
    let previous = at(0);
    for (let frame = 0; frame < 128; frame += 1) {
      const engine = at(frame);
      target = rideTarget(target, previous, engine, 1 / 60);
      previous = engine;
      if (frame >= 30) expect(dist(target, engine)).toBeLessThan(0.05);
    }
  });

  it('keeps a full-throttle engine centred with no steady lag', () => {
    const speed = 1.5;
    const radius = 10;
    let target = { x: radius, y: 0.1, z: 0 };
    let previous = { ...target };
    for (let frame = 0; frame < 7000; frame += 1) {
      const a = (frame * speed) / 60 / radius;
      const engine = { x: radius * Math.cos(a), y: 0.1, z: radius * Math.sin(a) };
      target = rideTarget(target, previous, engine, 1 / 60);
      previous = engine;
      expect(dist(target, engine)).toBeLessThan(1e-6);
    }
  });
});

describe('carryCamera', () => {
  it('moves the camera by the target delta, keeping the orbit offset', () => {
    const camera = { x: 5, y: 8, z: 12 };
    const before = { x: 1, y: 0, z: 2 };
    const after = { x: 3, y: 0.5, z: -1 };
    const moved = carryCamera(camera, before, after);
    expect(moved).toEqual({ x: 7, y: 8.5, z: 9 });
    expect(moved.x - after.x).toBe(camera.x - before.x);
    expect(moved.y - after.y).toBeCloseTo(camera.y - before.y);
    expect(moved.z - after.z).toBe(camera.z - before.z);
  });
});

describe('targetMoved', () => {
  it('is false for identical points', () => {
    expect(targetMoved({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 })).toBe(false);
  });
  it('is false for tiny jitter', () => {
    expect(targetMoved({ x: 1, y: 1, z: 1 }, { x: 1 + 1e-9, y: 1, z: 1 })).toBe(false);
  });
  it('is true for a real shift', () => {
    expect(targetMoved({ x: 1, y: 1, z: 1 }, { x: 1.01, y: 1, z: 1 })).toBe(true);
  });
});

describe('followReleased', () => {
  const a = { x: 1, y: 0.1, z: 1 };
  const b = { x: 1.2, y: 0.1, z: 1 };
  it('lets go when a gesture since following moved the target', () => {
    expect(followReleased(true, a, b)).toBe(true);
  });
  it('holds on when the target drifted with no gesture since following began', () => {
    // The tail of a pan let go just before F: the controls still move the target.
    expect(followReleased(false, a, b)).toBe(false);
  });
  it('holds on through a gesture that did not move the target (turn or zoom)', () => {
    expect(followReleased(true, a, { ...a })).toBe(false);
  });
});

describe('engineWorldPoint', () => {
  it('adds the world group shift to the engine position', () => {
    const p = engineWorldPoint({ x: 12, y: 0.1, z: 7 }, { x: -20, y: 0, z: -12 });
    expect(p.x).toBe(-8);
    expect(p.y).toBeCloseTo(0.1);
    expect(p.z).toBe(-5);
  });
});

describe('followKeyPressed', () => {
  it('accepts f and F', () => {
    expect(followKeyPressed(key())).toBe(true);
    expect(followKeyPressed(key({ key: 'F' }))).toBe(true);
  });
  it('ignores a held-down repeat', () => {
    expect(followKeyPressed(key({ repeat: true }))).toBe(false);
  });
  it('ignores a press with a modifier', () => {
    expect(followKeyPressed(key({ altKey: true }))).toBe(false);
    expect(followKeyPressed(key({ ctrlKey: true }))).toBe(false);
    expect(followKeyPressed(key({ metaKey: true }))).toBe(false);
  });
  it('ignores keys typed into a field', () => {
    expect(followKeyPressed(key({ target: { tagName: 'INPUT' } }))).toBe(false);
    expect(followKeyPressed(key({ target: { isContentEditable: true } }))).toBe(false);
  });
  it('ignores other keys', () => {
    expect(followKeyPressed(key({ key: 'g' }))).toBe(false);
  });
});

describe('releaseRadius', () => {
  it('never drops below how far out the target is', () => {
    expect(releaseRadius(14, 7, 11.7)).toBe(11.7);
  });
  it('shrinks toward the limit as the target comes in, and settles on it', () => {
    expect(releaseRadius(11.7, 7, 9)).toBe(9);
    expect(releaseRadius(9, 7, 3)).toBe(7);
  });
  it('never drops below the limit', () => {
    expect(releaseRadius(7, 7, 0)).toBe(7);
  });
  it('does not grow past the current radius', () => {
    expect(releaseRadius(8, 7, 12)).toBe(8);
  });
});

describe('gesture state', () => {
  const a = { x: 1, y: 0.1, z: 1 };
  const b = { x: 1.2, y: 0.1, z: 1 };
  it('rides out the tail of a drag let go before following started', () => {
    const state = followStarted(gestureEnded(gestureStarted()));
    expect(followReleased(state.sinceFollow, a, b)).toBe(false);
  });
  it('lets go for a drag still held when following started', () => {
    const state = followStarted(gestureStarted());
    expect(followReleased(state.sinceFollow, a, b)).toBe(true);
  });
  it('lets go for a drag begun after following started, even once it ends', () => {
    const state = gestureEnded(gestureStarted());
    expect(followReleased(followStarted(NO_GESTURE).sinceFollow, a, b)).toBe(false);
    expect(followReleased(state.sinceFollow, a, b)).toBe(true);
  });
});

describe('clampToBoard', () => {
  it('leaves a target on the board alone', () => {
    expect(clampToBoard({ x: 3, y: 0.1, z: -2 }, 8, 5)).toEqual({ x: 3, y: 0.1, z: -2 });
  });
  it('holds the target at the edge when the wide release circle would carry it off the short side', () => {
    // Board 16 x 10: the release radius after following a corner can be ~9,
    // and a pan sliding round that circle reaches straight north at z = -9.
    expect(clampToBoard({ x: 0, y: 0.1, z: -9 }, 8, 5)).toEqual({ x: 0, y: 0.1, z: -5 });
    expect(clampToBoard({ x: 8.5, y: 0.1, z: 6 }, 8, 5)).toEqual({ x: 8, y: 0.1, z: 5 });
  });
});
