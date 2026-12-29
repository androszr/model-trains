import { describe, expect, it } from 'vitest';
import type { KeyLike } from '../drive/keys';
import { TOOLS } from './edit';
import { editActionForKey } from './keys';

function press(key: string, extra: Partial<KeyLike> = {}): KeyLike {
  return { key, code: `Key${key.toUpperCase()}`, repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: null, ...extra };
}

describe('editActionForKey', () => {
  it('D picks Bulldoze, either case, but not with a modifier or in a field', () => {
    expect(editActionForKey(press('d'))).toEqual({ type: 'tool', tool: 'bulldoze' });
    expect(editActionForKey(press('D'))).toEqual({ type: 'tool', tool: 'bulldoze' });
    expect(editActionForKey(press('d', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('d', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('G picks Slope, either case, but not with a modifier, as a repeat or in a field', () => {
    expect(editActionForKey(press('g'))).toEqual({ type: 'tool', tool: 'slope' });
    expect(editActionForKey(press('G'))).toEqual({ type: 'tool', tool: 'slope' });
    expect(editActionForKey(press('g', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('g', { repeat: true }))).toBeNull();
    expect(editActionForKey(press('g', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('C picks the Scenery brush, either case, but not with a modifier, as a repeat or in a field', () => {
    expect(editActionForKey(press('c'))).toEqual({ type: 'tool', tool: 'scenery' });
    expect(editActionForKey(press('C'))).toEqual({ type: 'tool', tool: 'scenery' });
    expect(editActionForKey(press('c', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('c', { metaKey: true }))).toBeNull();
    expect(editActionForKey(press('c', { repeat: true }))).toBeNull();
    expect(editActionForKey(press('c', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('Escape cancels, but not with a modifier, as a repeat or in a field', () => {
    expect(editActionForKey(press('Escape'))).toEqual({ type: 'cancel' });
    expect(editActionForKey(press('Escape', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('Escape', { repeat: true }))).toBeNull();
    expect(editActionForKey(press('Escape', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('B toggles editing, either case', () => {
    expect(editActionForKey(press('b'))).toEqual({ type: 'toggle' });
    expect(editActionForKey(press('B'))).toEqual({ type: 'toggle' });
  });

  it('T flips the layer, either case', () => {
    expect(editActionForKey(press('t'))).toEqual({ type: 'layer' });
    expect(editActionForKey(press('T'))).toEqual({ type: 'layer' });
    expect(editActionForKey(press('t', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('T', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('1 to 6 pick the tools in order', () => {
    TOOLS.forEach((tool, i) => expect(editActionForKey(press(String(i + 1)))).toEqual({ type: 'tool', tool }));
  });

  it('P picks Paint and X picks Erase, either case, but not with a modifier or in a field', () => {
    expect(editActionForKey(press('p'))).toEqual({ type: 'tool', tool: 'paint' });
    expect(editActionForKey(press('P'))).toEqual({ type: 'tool', tool: 'paint' });
    expect(editActionForKey(press('x'))).toEqual({ type: 'tool', tool: 'erase' });
    expect(editActionForKey(press('X'))).toEqual({ type: 'tool', tool: 'erase' });
    expect(editActionForKey(press('p', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('x', { metaKey: true }))).toBeNull();
    expect(editActionForKey(press('x', { altKey: true }))).toBeNull();
    expect(editActionForKey(press('p', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('N picks the Station tool, either case, but not with a modifier, a repeat or in a field', () => {
    expect(editActionForKey(press('n'))).toEqual({ type: 'tool', tool: 'station' });
    expect(editActionForKey(press('N'))).toEqual({ type: 'tool', tool: 'station' });
    expect(editActionForKey(press('n', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('n', { repeat: true }))).toBeNull();
    expect(editActionForKey(press('n', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('ignores 0, 7, 9 and the throttle keys', () => {
    for (const key of ['0', '7', '9', 'w', 's', 'r', ' ']) expect(editActionForKey(press(key))).toBeNull();
  });

  it('ignores a held-down repeat', () => {
    expect(editActionForKey(press('b', { repeat: true }))).toBeNull();
  });

  it('leaves Control, Alt and Command presses to the browser', () => {
    expect(editActionForKey(press('b', { ctrlKey: true }))).toBeNull();
    expect(editActionForKey(press('b', { altKey: true }))).toBeNull();
    expect(editActionForKey(press('1', { metaKey: true }))).toBeNull();
  });

  it('ignores keys typed into a field', () => {
    expect(editActionForKey(press('B', { target: { tagName: 'INPUT' } }))).toBeNull();
  });

  it('[ and ] nudge the hill height, but not with Control held', () => {
    expect(editActionForKey(press('['))).toEqual({ type: 'hill-height', delta: -1 });
    expect(editActionForKey(press(']'))).toEqual({ type: 'hill-height', delta: 1 });
    expect(editActionForKey(press(']', { ctrlKey: true }))).toBeNull();
  });

  it('still reads its keys while the hill slider has focus', () => {
    expect(editActionForKey(press(']', { target: { tagName: 'INPUT', type: 'range' } }))).toEqual({ type: 'hill-height', delta: 1 });
    expect(editActionForKey(press('b', { target: { tagName: 'INPUT', type: 'range' } }))).toEqual({ type: 'toggle' });
  });
});
