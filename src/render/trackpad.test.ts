import { describe, expect, it } from 'vitest';
import { applyCameraKeyStep } from './cameraKeys';
import {
  addSteps,
  classifyWheel,
  createWheelMemory,
  emptyStep,
  gestureStep,
  isEmptyStep,
  MAX_PINCH_FACTOR,
  midpoint,
  pinchStep,
  slidPastRelease,
  rememberWheel,
  startGesture,
  touchpadStep,
  TURN_PER_VIEW_HEIGHT,
  twoFingerStep,
  WHEEL_STREAM_GAP_MS,
  type WheelLike,
} from './trackpad';

function wheel(over: Partial<WheelLike> = {}): WheelLike {
  return { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, altKey: false, ...over };
}

describe('classifyWheel', () => {
  const fresh = createWheelMemory();

  it('takes a wheel with Control held for a pinch', () => {
    expect(classifyWheel(wheel({ deltaY: 3.2, ctrlKey: true }), fresh, 0)).toBe('pinch');
  });

  it('takes a mouse notch (wheelDeltaY ±120) for a mouse', () => {
    expect(classifyWheel(wheel({ deltaY: 100, wheelDeltaY: -120 }), fresh, 0)).toBe('mouse');
  });

  it('takes a mouse notch for a mouse even at a page zoom that makes deltaY fractional', () => {
    expect(classifyWheel(wheel({ deltaY: 90.909, wheelDeltaY: -120 }), fresh, 0)).toBe('mouse');
    expect(classifyWheel(wheel({ deltaY: -83.333, wheelDeltaY: 240 }), fresh, 0)).toBe('mouse');
  });

  it('takes a line-mode wheel (Firefox mouse) for a mouse', () => {
    expect(classifyWheel(wheel({ deltaY: 3, deltaMode: 1 }), fresh, 0)).toBe('mouse');
  });

  it('takes a sideways component, a fractional delta or wheelDeltaY = −3·deltaY for a touchpad', () => {
    expect(classifyWheel(wheel({ deltaX: 2 }), fresh, 0)).toBe('touchpad');
    expect(classifyWheel(wheel({ deltaY: 1.5 }), fresh, 0)).toBe('touchpad');
    expect(classifyWheel(wheel({ deltaY: 4, wheelDeltaY: -12 }), fresh, 0)).toBe('touchpad');
  });

  it('keeps a touchpad scroll a touchpad through a plain vertical event, until a pause', () => {
    const memory = rememberWheel('touchpad', 1000);
    const plain = wheel({ deltaY: 100, wheelDeltaY: -120 });
    expect(classifyWheel(plain, memory, 1000 + WHEEL_STREAM_GAP_MS)).toBe('touchpad');
    expect(classifyWheel(plain, memory, 1000 + WHEEL_STREAM_GAP_MS + 1)).toBe('mouse');
  });

  it('still lets a pinch through in the middle of a touchpad scroll', () => {
    const memory = rememberWheel('touchpad', 1000);
    expect(classifyWheel(wheel({ deltaY: 2, ctrlKey: true }), memory, 1010)).toBe('pinch');
  });
});

describe('touchpadStep', () => {
  const span = 2 * Math.tan(((45 * Math.PI) / 180) / 2);

  it('slides with the fingers: scroll down moves the view back, scroll right moves it right', () => {
    const step = touchpadStep(wheel({ deltaX: 50, deltaY: 100 }), 500, 45);
    expect(step.zoom).toBe(1);
    expect(step.turn).toBe(0);
    expect(step.forward).toBeCloseTo((-100 / 500) * span);
    expect(step.right).toBeCloseTo((50 / 500) * span);
  });

  it('turns instead with Shift or Option, from whichever axis moved more', () => {
    const shift = touchpadStep(wheel({ deltaX: 0, deltaY: 250, shiftKey: true }), 500, 45);
    expect(shift.forward).toBe(0);
    expect(shift.right).toBe(0);
    expect(shift.turn).toBeCloseTo(0.5 * TURN_PER_VIEW_HEIGHT);
    const option = touchpadStep(wheel({ deltaX: -100, deltaY: 10, altKey: true }), 500, 45);
    expect(option.turn).toBeCloseTo(-0.2 * TURN_PER_VIEW_HEIGHT);
  });

  it('never divides by a zero-height view', () => {
    const step = touchpadStep(wheel({ deltaY: 10 }), 0, 45);
    expect(Number.isFinite(step.forward)).toBe(true);
  });

  it('moves the target on the table when run through the key step', () => {
    const offset = { x: 0, y: 6, z: 8 };
    const step = touchpadStep(wheel({ deltaY: -100 }), 500, 45);
    const next = applyCameraKeyStep(step, { x: 0, z: 0 }, offset, { minDistance: 1, maxDistance: 50, targetRadius: 100 });
    // Scrolling up moves the view forward, away from the camera on the south side.
    expect(next.target.z).toBeLessThan(0);
    expect(next.target.x).toBeCloseTo(0);
    expect(next.offset).toEqual(offset);
  });
});

describe('gestureStep (Safari pinch and twist)', () => {
  it('zooms in as the fingers spread and turns with a twist, frame to frame', () => {
    let memory = startGesture();
    const first = gestureStep(memory, 1.5, 10);
    expect(first.step.zoom).toBeCloseTo(1.5);
    expect(first.step.turn).toBeCloseTo((10 * Math.PI) / 180);
    memory = first.memory;
    const second = gestureStep(memory, 3, 10);
    expect(second.step.zoom).toBeCloseTo(2);
    expect(second.step.turn).toBe(0);
  });

  it('ignores a missing or non-positive scale', () => {
    const memory = startGesture();
    expect(gestureStep(memory, 0, 0).step.zoom).toBe(1);
    expect(gestureStep(memory, Number.NaN, Number.NaN).memory).toEqual(memory);
  });
});

describe('steps', () => {
  it('adds slides and turns and multiplies zooms', () => {
    const sum = addSteps({ zoom: 2, turn: 0.1, forward: 0.2, right: -0.1 }, { zoom: 1.5, turn: 0.2, forward: 0.1, right: 0.3 });
    expect(sum.zoom).toBeCloseTo(3);
    expect(sum.turn).toBeCloseTo(0.3);
    expect(sum.forward).toBeCloseTo(0.3);
    expect(sum.right).toBeCloseTo(0.2);
  });

  it('knows an empty step', () => {
    expect(isEmptyStep(emptyStep())).toBe(true);
    expect(isEmptyStep({ ...emptyStep(), turn: 0.01 })).toBe(false);
  });
});

describe('twoFingerStep (touch screen, as on a phone)', () => {
  const span = 2 * Math.tan(((45 * Math.PI) / 180) / 2);

  it('zooms in as the fingers spread, by the ratio of their spacing', () => {
    const step = twoFingerStep([{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 50, y: 100 }, { x: 250, y: 100 }], 500, 45);
    expect(step.zoom).toBeCloseTo(2);
    expect(step.turn).toBeCloseTo(0);
    expect(step.forward).toBeCloseTo(0);
    expect(step.right).toBeCloseTo(0);
  });

  it('turns with a clockwise twist (positive, like the keys and Safari)', () => {
    // From level to pointing down-right on screen (y grows downward) is clockwise.
    const step = twoFingerStep([{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 100, y: 100 }, { x: 150, y: 100 + 50 * Math.sqrt(3) }], 500, 45);
    expect(step.turn).toBeCloseTo(Math.PI / 3);
    expect(step.zoom).toBeCloseTo(1);
  });

  it('takes the short way round across the ±180° seam', () => {
    const step = twoFingerStep([{ x: 200, y: 100.1 }, { x: 100, y: 100 }], [{ x: 200, y: 99.9 }, { x: 100, y: 100 }], 500, 45);
    expect(Math.abs(step.turn)).toBeLessThan(0.01);
  });

  it('slides the table with the midpoint: up pushes the view back, right pulls it left', () => {
    const step = twoFingerStep([{ x: 100, y: 300 }, { x: 200, y: 300 }], [{ x: 150, y: 200 }, { x: 250, y: 200 }], 500, 45);
    expect(step.forward).toBeCloseTo((-100 / 500) * span);
    expect(step.right).toBeCloseTo((-50 / 500) * span);
    expect(step.zoom).toBeCloseTo(1);
  });

  it('never divides by fingers on the same spot', () => {
    const step = twoFingerStep([{ x: 1, y: 1 }, { x: 1, y: 1 }], [{ x: 2, y: 2 }, { x: 2, y: 2 }], 500, 45);
    expect(step.zoom).toBe(1);
    expect(step.turn).toBe(0);
  });
});

describe('pinchStep (Chrome and Firefox pinch, sent as a Control-wheel)', () => {
  it('undoes Chromium\'s deltaY = −100·ln(scale), so the zoom is the fingers\' own ratio', () => {
    expect(pinchStep({ deltaY: -100 * Math.log(1.5), deltaMode: 0 }).zoom).toBeCloseTo(1.5);
    expect(pinchStep({ deltaY: -100 * Math.log(0.8), deltaMode: 0 }).zoom).toBeCloseTo(0.8);
  });

  it('adds up across a pinch to the whole spread, like Safari\'s scale', () => {
    let zoom = 1;
    for (const scale of [1.1, 1.2, 1.25]) zoom *= pinchStep({ deltaY: -100 * Math.log(scale), deltaMode: 0 }).zoom;
    expect(zoom).toBeCloseTo(1.1 * 1.2 * 1.25);
  });

  it('caps one event and scales line-mode deltas', () => {
    expect(pinchStep({ deltaY: -10000, deltaMode: 0 }).zoom).toBe(MAX_PINCH_FACTOR);
    expect(pinchStep({ deltaY: 10000, deltaMode: 0 }).zoom).toBe(1 / MAX_PINCH_FACTOR);
    expect(pinchStep({ deltaY: -1, deltaMode: 1 }).zoom).toBeCloseTo(Math.exp(0.16));
  });
});

describe('slidPastRelease (Follow train and a two-finger gesture)', () => {
  it('never lets go during a symmetric pinch that moves one finger per event', () => {
    let a = { x: 100, y: 300 };
    let b = { x: 300, y: 300 };
    const start = midpoint([a, b]);
    for (let k = 0; k < 40; k++) {
      a = { x: a.x - 3, y: a.y };
      expect(slidPastRelease(start, midpoint([a, b]))).toBe(false);
      b = { x: b.x + 3, y: b.y };
      expect(slidPastRelease(start, midpoint([a, b]))).toBe(false);
    }
  });

  it('lets go once the midpoint really travels', () => {
    const start = midpoint([{ x: 100, y: 300 }, { x: 300, y: 300 }]);
    expect(slidPastRelease(start, midpoint([{ x: 100, y: 270 }, { x: 300, y: 270 }]))).toBe(true);
  });
});
