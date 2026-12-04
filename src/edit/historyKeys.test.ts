import { describe, expect, it } from 'vitest';
import { throttleActionForKey } from '../drive/keys';
import { editActionForKey } from './keys';
import { type HistoryKeyLike, historyActionForKey } from './historyKeys';

function press(key: string, extra: Partial<HistoryKeyLike> = {}): HistoryKeyLike {
  return {
    key,
    code: key === ' ' ? 'Space' : `Key${key.toUpperCase()}`,
    repeat: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    target: null,
    ...extra,
  };
}

describe('historyActionForKey', () => {
  it('Ctrl+Z and Cmd+Z undo', () => {
    expect(historyActionForKey(press('z', { ctrlKey: true }))).toBe('undo');
    expect(historyActionForKey(press('z', { metaKey: true }))).toBe('undo');
  });

  it('Shift with Z redoes, in either case', () => {
    expect(historyActionForKey(press('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(historyActionForKey(press('z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
  });

  it('Ctrl+Y redoes but Cmd+Y is left to the browser', () => {
    expect(historyActionForKey(press('y', { ctrlKey: true }))).toBe('redo');
    expect(historyActionForKey(press('y', { metaKey: true }))).toBeNull();
  });

  it('reads the physical key when the layout types another letter', () => {
    expect(historyActionForKey(press('я', { ctrlKey: true, code: 'KeyZ' }))).toBe('undo');
  });

  it('Caps Lock Z still undoes', () => {
    expect(historyActionForKey(press('Z', { ctrlKey: true }))).toBe('undo');
  });

  it('a plain z, an Alt chord, a repeat and a typing target are ignored', () => {
    expect(historyActionForKey(press('z'))).toBeNull();
    expect(historyActionForKey(press('z', { altKey: true, ctrlKey: true }))).toBeNull();
    expect(historyActionForKey(press('z', { ctrlKey: true, repeat: true }))).toBeNull();
    expect(historyActionForKey(press('z', { ctrlKey: true, target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('other chord letters are ignored', () => {
    expect(historyActionForKey(press('x', { ctrlKey: true }))).toBeNull();
  });

  it('every editor and throttle plain key maps to null', () => {
    for (const k of ['b', 'B', '1', '2', '3', '4', '5', '6', 'w', 'W', 's', 'S', 'r', 'R', ' ', 'ArrowUp', 'ArrowDown']) {
      expect(historyActionForKey(press(k))).toBeNull();
    }
  });

  it('no chord is claimed by the editor or throttle rules', () => {
    for (const k of ['z', 'Z', 'y']) {
      for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
        expect(editActionForKey(press(k, mod))).toBeNull();
        expect(throttleActionForKey(press(k, mod))).toBeNull();
      }
    }
  });
});
