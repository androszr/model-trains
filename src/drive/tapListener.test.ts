/** The tap adapter against a hand-built event target; the suite runs in plain Node with no DOM. */
import { describe, expect, it, vi } from 'vitest';
import { attachTap, type TapTarget } from './tapListener';

type Handler = (event: PointerEvent) => void;

function fakeTarget() {
  const added: string[] = [];
  const removed: string[] = [];
  const handlers = new Map<string, Handler>();
  const target: TapTarget = {
    addEventListener: (type, listener) => {
      added.push(type);
      handlers.set(type, listener);
    },
    removeEventListener: (type) => {
      removed.push(type);
      handlers.delete(type);
    },
  };
  const preventDefault = vi.fn();
  const stopPropagation = vi.fn();
  const fire = (type: string, x: number, y: number) =>
    handlers.get(type)?.({ type, clientX: x, clientY: y, preventDefault, stopPropagation } as unknown as PointerEvent);
  return { target, added, removed, handlers, fire, preventDefault, stopPropagation };
}

describe('attachTap', () => {
  it('adds three listeners and removes the same three', () => {
    const { target, added, removed } = fakeTarget();
    const detach = attachTap(target, () => {}, () => 0);
    expect([...added].sort()).toEqual(['pointercancel', 'pointerdown', 'pointerup']);
    detach();
    expect([...removed].sort()).toEqual([...added].sort());
  });

  it('calls back with the point of a still, quick press and release', () => {
    const { target, fire } = fakeTarget();
    let time = 0;
    const onTap = vi.fn();
    attachTap(target, onTap, () => time);
    fire('pointerdown', 30, 40);
    time = 120;
    fire('pointerup', 31, 41);
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledWith(31, 41);
  });

  it('ignores a press that moved', () => {
    const { target, fire } = fakeTarget();
    let time = 0;
    const onTap = vi.fn();
    attachTap(target, onTap, () => time);
    fire('pointerdown', 0, 0);
    time = 50;
    fire('pointerup', 30, 0);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('ignores a slow press', () => {
    const { target, fire } = fakeTarget();
    let time = 0;
    const onTap = vi.fn();
    attachTap(target, onTap, () => time);
    fire('pointerdown', 0, 0);
    time = 500;
    fire('pointerup', 0, 0);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('cancels when a second pointer goes down during the press', () => {
    const { target, fire } = fakeTarget();
    const onTap = vi.fn();
    attachTap(target, onTap, () => 0);
    fire('pointerdown', 0, 0);
    fire('pointerdown', 10, 0);
    fire('pointerup', 10, 0);
    fire('pointerup', 0, 0);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('never stops or prevents the events', () => {
    const { target, fire, preventDefault, stopPropagation } = fakeTarget();
    attachTap(target, () => {}, () => 0);
    fire('pointerdown', 0, 0);
    fire('pointerup', 0, 0);
    fire('pointerdown', 0, 0);
    fire('pointercancel', 0, 0);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });
});
