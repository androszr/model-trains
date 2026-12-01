import { describe, expect, it } from 'vitest';
import type { KeyLike } from '../drive/keys';
import { isWhistleKey, soundActionForKey } from './keys';

function press(key: string, extra: Partial<KeyLike> = {}): KeyLike {
  return { key, code: `Key${key.toUpperCase()}`, repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: null, ...extra };
}

describe('soundActionForKey', () => {
  it('maps h and H to whistle', () => {
    for (const key of ['h', 'H']) expect(soundActionForKey(press(key))).toBe('whistle');
  });

  it('maps m and M to mute', () => {
    for (const key of ['m', 'M']) expect(soundActionForKey(press(key))).toBe('mute');
  });

  it('ignores a held-down repeat', () => {
    expect(soundActionForKey(press('h', { repeat: true }))).toBeNull();
  });

  it('leaves Alt, Control and Command presses to the browser', () => {
    for (const extra of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(soundActionForKey(press('m', extra))).toBeNull();
    }
  });

  it('ignores keys typed into a field', () => {
    expect(soundActionForKey(press('h', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('does not take the throttle keys', () => {
    for (const key of ['w', 's', 'r', ' ', 'ArrowUp']) expect(soundActionForKey(press(key))).toBeNull();
  });
});

describe('isWhistleKey', () => {
  it('matches h and H, and the H key by code even with Command down', () => {
    expect(isWhistleKey(press('h'))).toBe(true);
    expect(isWhistleKey(press('H'))).toBe(true);
    expect(isWhistleKey(press('Meta', { code: 'KeyH', metaKey: true }))).toBe(true);
  });

  it('does not match other keys', () => {
    expect(isWhistleKey(press('m'))).toBe(false);
  });

  it('keeps a repeated H from pressing again', () => {
    expect(soundActionForKey(press('h', { repeat: true }))).toBeNull();
  });
});
