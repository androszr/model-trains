import { describe, expect, it } from 'vitest';
import { throttleActionForKey, type KeyLike } from '../drive/keys';
import { MAX_STEP_SECONDS } from '../track/motion';
import {
  anyCameraKeyHeld,
  applyCameraKeyStep,
  cameraActionForKey,
  cameraKeyOf,
  cameraKeyStep,
  clampTarget,
  createHeldCameraKeys,
  KEY_TURN_PER_SECOND,
  panDelta,
  pressCameraKey,
  releaseAllCameraKeys,
  releaseCameraKey,
  releaseCameraKeyForEvent,
  releasesAllHeldKeys,
  turnOffset,
  zoomOffset,
} from './cameraKeys';

function press(key: string, extra: Partial<KeyLike> = {}): KeyLike {
  return {
    key,
    code: key === ' ' ? 'Space' : `Key${key.toUpperCase()}`,
    repeat: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    target: null,
    ...extra,
  };
}

describe('cameraKeyOf', () => {
  it('maps plus, equals and the keypad plus to zoom-in', () => {
    for (const key of ['+', '=']) expect(cameraKeyOf(press(key))).toBe('zoom-in');
    expect(cameraKeyOf(press('x', { code: 'NumpadAdd' }))).toBe('zoom-in');
  });
  it('maps minus, underscore and the keypad minus to zoom-out', () => {
    for (const key of ['-', '_']) expect(cameraKeyOf(press(key))).toBe('zoom-out');
    expect(cameraKeyOf(press('x', { code: 'NumpadSubtract' }))).toBe('zoom-out');
  });
  it('maps Q and E to the two turns', () => {
    for (const key of ['q', 'Q']) expect(cameraKeyOf(press(key))).toBe('turn-left');
    for (const key of ['e', 'E']) expect(cameraKeyOf(press(key))).toBe('turn-right');
  });
  it('maps I K J L to the four slides', () => {
    for (const key of ['i', 'I']) expect(cameraKeyOf(press(key))).toBe('pan-forward');
    for (const key of ['k', 'K']) expect(cameraKeyOf(press(key))).toBe('pan-back');
    for (const key of ['j', 'J']) expect(cameraKeyOf(press(key))).toBe('pan-left');
    for (const key of ['l', 'L']) expect(cameraKeyOf(press(key))).toBe('pan-right');
  });
  it('maps 9 and the keypad 9 to look-desk', () => {
    expect(cameraKeyOf(press('9'))).toBe('look-desk');
    expect(cameraKeyOf(press('x', { code: 'Numpad9' }))).toBe('look-desk');
  });

  it('maps 0 and the keypad 0 to reset', () => {
    expect(cameraKeyOf(press('0'))).toBe('reset');
    expect(cameraKeyOf(press('x', { code: 'Numpad0' }))).toBe('reset');
  });
  it('leaves the arrows, F, H, M and Escape alone', () => {
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'f', 'F', 'h', 'H', 'm', 'M', 'Escape'])
      expect(cameraKeyOf(press(key, { code: key }))).toBeNull();
  });
  it('still names the key on release whatever the modifiers', () => {
    expect(cameraKeyOf(press('=', { metaKey: true }))).toBe('zoom-in');
  });
});

describe('cameraActionForKey', () => {
  it('ignores a held-down repeat', () => {
    expect(cameraActionForKey(press('q', { repeat: true }))).toBeNull();
  });
  it('leaves Alt, Control and Command combinations to the browser', () => {
    for (const mod of ['altKey', 'ctrlKey', 'metaKey'] as const)
      for (const key of ['+', 'q']) expect(cameraActionForKey(press(key, { [mod]: true }))).toBeNull();
  });
  it('ignores keys typed into a field', () => {
    expect(cameraActionForKey(press('q', { target: { tagName: 'INPUT' } }))).toBeNull();
    expect(cameraActionForKey(press('q', { target: { tagName: 'TEXTAREA' } }))).toBeNull();
    expect(cameraActionForKey(press('q', { target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull();
  });
  it('maps from the page body and from a button', () => {
    expect(cameraActionForKey(press('q', { target: { tagName: 'BODY' } }))).toBe('turn-left');
    expect(cameraActionForKey(press('0', { target: { tagName: 'BUTTON' } }))).toBe('reset');
  });
  it('never shares a key with the throttle', () => {
    for (const key of ['+', '=', '-', '_', 'q', 'Q', 'e', 'E', 'i', 'j', 'k', 'l', '0'])
      expect(throttleActionForKey(press(key))).toBeNull();
    for (const key of ['ArrowUp', 'ArrowDown', 'w', 's', 'r', ' '])
      expect(cameraActionForKey(press(key))).toBeNull();
  });
});

describe('held keys and the step', () => {
  it('presses, releases and releases all', () => {
    const held = createHeldCameraKeys();
    expect(anyCameraKeyHeld(held)).toBe(false);
    pressCameraKey(held, 'zoom-in');
    pressCameraKey(held, 'turn-left');
    expect(anyCameraKeyHeld(held)).toBe(true);
    releaseCameraKey(held, 'zoom-in');
    expect(held.has('turn-left')).toBe(true);
    releaseAllCameraKeys(held);
    expect(anyCameraKeyHeld(held)).toBe(false);
  });
  it('is the identity step with nothing held', () => {
    expect(cameraKeyStep(new Set(), 0.016)).toEqual({ zoom: 1, turn: 0, forward: 0, right: 0 });
  });
  it('cancels opposing keys', () => {
    expect(cameraKeyStep(new Set(['zoom-in', 'zoom-out'] as const), 0.016).zoom).toBe(1);
  });
  it('caps a long gap at MAX_STEP_SECONDS', () => {
    const held = new Set(['turn-left'] as const);
    expect(cameraKeyStep(held, 100).turn).toBeCloseTo(KEY_TURN_PER_SECOND * MAX_STEP_SECONDS, 9);
  });
});

describe('view geometry', () => {
  it('turns without changing length or height, a quarter turn mapping (0,6,8) to (8,6,0)', () => {
    const o = turnOffset({ x: 0, y: 6, z: 8 }, Math.PI / 2);
    expect(o.x).toBeCloseTo(8, 9);
    expect(o.y).toBeCloseTo(6, 9);
    expect(o.z).toBeCloseTo(0, 9);
  });
  it('clamps zoom to the limits and keeps direction', () => {
    const near = zoomOffset({ x: 0, y: 6, z: 8 }, 100, 2, 50);
    expect(Math.hypot(near.x, near.y, near.z)).toBeCloseTo(2, 9);
    expect(near.y / near.z).toBeCloseTo(0.75, 9);
    const far = zoomOffset({ x: 0, y: 6, z: 8 }, 0.001, 2, 50);
    expect(Math.hypot(far.x, far.y, far.z)).toBeCloseTo(50, 9);
  });
  it('slides forward north and right east from a camera to the south', () => {
    const o = { x: 0, y: 6, z: 8 };
    const fwd = panDelta(o, 1, 0, 10);
    expect(fwd.z).toBeCloseTo(-10, 9);
    expect(fwd.x).toBeCloseTo(0, 9);
    expect(panDelta(o, 0, 1, 10).x).toBeCloseTo(10, 9);
  });
  it('does not slide from straight above', () => {
    expect(panDelta({ x: 0, y: 9, z: 0 }, 1, 1, 10)).toEqual({ x: 0, z: 0 });
  });
  it('clamps a target onto the circle and leaves one inside alone', () => {
    expect(clampTarget({ x: 1, z: 1 }, 5)).toEqual({ x: 1, z: 1 });
    const c = clampTarget({ x: 30, z: 40 }, 5);
    expect(c.x).toBeCloseTo(3, 9);
    expect(c.z).toBeCloseTo(4, 9);
  });
  it('does not mutate its inputs', () => {
    const target = { x: 1, z: 2 };
    const offset = { x: 0, y: 6, z: 8 };
    applyCameraKeyStep({ zoom: 1.1, turn: 0.2, forward: 0.1, right: 0.1 }, target, offset, {
      minDistance: 2,
      maxDistance: 50,
      targetRadius: 20,
    });
    expect(target).toEqual({ x: 1, z: 2 });
    expect(offset).toEqual({ x: 0, y: 6, z: 8 });
  });
});

describe('releasing held keys', () => {
  it('releases by physical key when the typed character differs (German Shift+0)', () => {
    const held = createHeldCameraKeys();
    const down = press('=', { code: 'Digit0' });
    pressCameraKey(held, 'zoom-in', down.code);
    expect(cameraKeyOf(down)).toBe('zoom-in');
    releaseCameraKeyForEvent(held, press('0', { code: 'Digit0' }));
    expect(anyCameraKeyHeld(held)).toBe(false);
  });
  it('releases when the character goes from + to = with Shift let go first', () => {
    const held = createHeldCameraKeys();
    pressCameraKey(held, 'zoom-in', 'Equal');
    releaseCameraKeyForEvent(held, press('=', { code: 'Equal' }));
    expect(anyCameraKeyHeld(held)).toBe(false);
  });
  it('falls back to the character when the code was never recorded', () => {
    const held = createHeldCameraKeys();
    pressCameraKey(held, 'zoom-in');
    releaseCameraKeyForEvent(held, press('+', { code: 'Whatever' }));
    expect(anyCameraKeyHeld(held)).toBe(false);
  });
  it('keeps an action held while another key still holds it', () => {
    const held = createHeldCameraKeys();
    pressCameraKey(held, 'zoom-in', 'Equal');
    pressCameraKey(held, 'zoom-in', 'NumpadAdd');
    releaseCameraKeyForEvent(held, press('=', { code: 'Equal' }));
    expect(held.has('zoom-in')).toBe(true);
    releaseCameraKeyForEvent(held, press('+', { code: 'NumpadAdd' }));
    expect(held.has('zoom-in')).toBe(false);
  });
  it('releaseAll forgets the codes too', () => {
    const held = createHeldCameraKeys();
    pressCameraKey(held, 'turn-left', 'KeyQ');
    releaseAllCameraKeys(held);
    expect(held.codes.size).toBe(0);
  });
  it('drops everything when Command goes down or up, or a key is pressed with it', () => {
    expect(releasesAllHeldKeys({ key: 'Meta', metaKey: true }, 'keydown')).toBe(true);
    expect(releasesAllHeldKeys({ key: 'Meta', metaKey: false }, 'keyup')).toBe(true);
    expect(releasesAllHeldKeys({ key: 'q', metaKey: true }, 'keydown')).toBe(true);
    expect(releasesAllHeldKeys({ key: 'q', metaKey: false }, 'keydown')).toBe(false);
    expect(releasesAllHeldKeys({ key: 'q', metaKey: true }, 'keyup')).toBe(false);
  });
});
