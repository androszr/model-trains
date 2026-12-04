import { describe, expect, it } from 'vitest';
import { isTypingTarget, type KeyLike, THROTTLE_SHORTCUTS, throttleActionForKey } from './keys';
import type { ThrottleAction } from './throttle';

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

describe('THROTTLE_SHORTCUTS', () => {
  const actions = Object.keys(THROTTLE_SHORTCUTS) as ThrottleAction[];

  it('every key in the table drives its action, lowercase letters too', () => {
    for (const action of actions) {
      for (const key of THROTTLE_SHORTCUTS[action].keys) {
        const given = key === 'Space' ? ' ' : key;
        expect(throttleActionForKey(press(given))).toBe(action);
        if (/^[A-Z]$/.test(given)) expect(throttleActionForKey(press(given.toLowerCase()))).toBe(action);
      }
    }
  });

  it('no key drives two actions, whatever its case — the handler takes the first match', () => {
    const all = actions.flatMap((a) => THROTTLE_SHORTCUTS[a].keys.map((k) => k.toUpperCase()));
    expect(new Set(all).size).toBe(all.length);
  });

  it('the aria-keyshortcuts strings are the four expected values and match the keys', () => {
    expect(Object.fromEntries(actions.map((a) => [a, THROTTLE_SHORTCUTS[a].ariaKeyshortcuts]))).toEqual({
      'notch-up': 'W ArrowUp',
      'notch-down': 'S ArrowDown',
      stop: 'Space',
      reverse: 'R',
    });
    for (const action of actions) {
      expect(THROTTLE_SHORTCUTS[action].ariaKeyshortcuts).toBe(THROTTLE_SHORTCUTS[action].keys.join(' '));
    }
  });
});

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

  it('leaves a focused range slider its arrow keys but not the other throttle keys', () => {
    const range = { tagName: 'INPUT', type: 'range' };
    expect(throttleActionForKey({ key: 'ArrowUp', code: 'ArrowUp', repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: range })).toBeNull();
    expect(throttleActionForKey({ key: 'w', code: 'KeyW', repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: range })).not.toBeNull();
  });

  it('is false for a range slider, true for a text input', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
  });
});
