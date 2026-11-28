import { describe, expect, it } from 'vitest';
import { isTypingTarget, type KeyLike, throttleActionForKey } from './keys';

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

describe('throttleActionForKey', () => {
  it('maps the up arrow, w and W to a notch up', () => {
    for (const key of ['ArrowUp', 'w', 'W']) expect(throttleActionForKey(press(key))).toBe('notch-up');
  });

  it('maps the down arrow, s and S to a notch down', () => {
    for (const key of ['ArrowDown', 's', 'S']) expect(throttleActionForKey(press(key))).toBe('notch-down');
  });

  it('maps the space bar to stop, by key or by code', () => {
    expect(throttleActionForKey(press(' '))).toBe('stop');
    expect(throttleActionForKey(press('Spacebar', { code: 'Space' }))).toBe('stop');
  });

  it('maps r and R to reverse', () => {
    for (const key of ['r', 'R']) expect(throttleActionForKey(press(key))).toBe('reverse');
  });

  it('maps any other key to nothing', () => {
    for (const key of ['x', 'Enter', 'ArrowLeft', 'Escape', 'q', 'e', '+', '-', '=', 'i', 'j', 'k', 'l', '0', 'h', 'm']) expect(throttleActionForKey(press(key))).toBeNull();
  });

  it('ignores a held-down repeat', () => {
    expect(throttleActionForKey(press('ArrowUp', { repeat: true }))).toBeNull();
  });

  it('leaves Alt, Control and Command combinations to the browser, so Command-R reloads', () => {
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey'] as const) {
      expect(throttleActionForKey(press('r', { [modifier]: true }))).toBeNull();
      expect(throttleActionForKey(press('ArrowUp', { [modifier]: true }))).toBeNull();
    }
  });

  it('ignores keys typed into an input, a textarea, a select or an editable element', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) {
      expect(throttleActionForKey(press('ArrowUp', { target: { tagName } }))).toBeNull();
    }
    expect(throttleActionForKey(press('ArrowUp', { target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull();
  });

  it('leaves Space and Enter on a focused button to the button, but still maps the arrows there', () => {
    const button = { tagName: 'BUTTON' };
    expect(throttleActionForKey(press(' ', { target: button }))).toBeNull();
    expect(throttleActionForKey(press('Enter', { target: button }))).toBeNull();
    expect(throttleActionForKey(press('ArrowUp', { target: button }))).toBe('notch-up');
  });

  it('drives from the page body', () => {
    expect(throttleActionForKey(press('ArrowDown', { target: { tagName: 'BODY', isContentEditable: false } }))).toBe(
      'notch-down',
    );
  });
});

describe('isTypingTarget', () => {
  it('is false for no target and for plain elements', () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget({})).toBe(false);
    expect(isTypingTarget({ tagName: 'CANVAS' })).toBe(false);
  });

  it('is true for fields and editable elements', () => {
    expect(isTypingTarget({ tagName: 'textarea' })).toBe(true);
    expect(isTypingTarget({ isContentEditable: true })).toBe(true);
  });
});
