import { describe, expect, it } from 'vitest';
import { attachDriveMore } from './driveMore';

function fake() {
  const attributes = new Map<string, string>();
  const listeners = new Set<(event: MouseEvent) => void>();
  const element = {
    attributes,
    listeners,
    blurred: 0,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    addEventListener: (_type: string, listener: (event: MouseEvent) => void) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: MouseEvent) => void) => void listeners.delete(listener),
    blur: () => void (element.blurred += 1),
    /** `detail` is 0 for a key, and the click's count for a mouse or a finger. */
    press: (detail: number) => listeners.forEach((listener) => listener({ detail } as MouseEvent)),
  };
  return element;
}

function made() {
  const row = fake();
  const button = fake();
  let opened = 0;
  const more = attachDriveMore(row as unknown as HTMLElement, button as unknown as HTMLButtonElement, () => (opened += 1));
  return { row, button, more, opened: () => opened };
}

describe('More on the driving row', () => {
  it('opens and closes, and says so to readers', () => {
    const { row, button, opened } = made();
    expect(row.attributes.get('data-more')).toBeUndefined();
    expect([button.attributes.get('aria-pressed'), button.attributes.get('aria-label')]).toEqual(['false', 'More buttons']);
    button.press(1);
    expect(row.attributes.get('data-more')).toBe('true');
    expect(button.attributes.get('aria-pressed')).toBe('true');
    expect(opened()).toBe(1);
    button.press(1);
    expect(row.attributes.get('data-more')).toBeUndefined();
    expect(button.attributes.get('aria-pressed')).toBe('false');
    expect(opened()).toBe(1);
  });

  it('drops the focus after a finger or a mouse press and keeps it after a key', () => {
    const { button } = made();
    button.press(1);
    expect(button.blurred).toBe(1);
    button.press(0);
    expect(button.blurred).toBe(1);
  });

  it('closes and listens no more once disposed', () => {
    const { row, button, more } = made();
    button.press(1);
    more.dispose();
    expect(row.attributes.get('data-more')).toBeUndefined();
    expect(button.listeners.size).toBe(0);
  });

  it('does nothing on a page without the row or the button', () => {
    expect(() => attachDriveMore(null, null, () => {}).dispose()).not.toThrow();
  });
});
