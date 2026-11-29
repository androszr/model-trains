import { describe, expect, it, vi } from 'vitest';
import { classifyTap, NO_POINTERS, pointerDown, pointerUp, TAP_MAX_MOVE_PX, TAP_MAX_MS } from './tap';
import { attachTap, type TapTarget } from './tapListener';

const at = (x: number, y: number, time: number) => ({ x, y, time });

describe('classifyTap', () => {
  it('calls a still, quick, single press a tap', () => {
    expect(classifyTap(at(10, 10, 0), at(10, 10, 80), 1)).toBe('tap');
  });

  it('allows the limits themselves', () => {
    expect(classifyTap(at(0, 0, 0), at(TAP_MAX_MOVE_PX, 0, TAP_MAX_MS), 1)).toBe('tap');
  });

  it('calls a press that moved more than 8 px a drag', () => {
    expect(classifyTap(at(0, 0, 0), at(9, 0, 50), 1)).toBe('drag');
    expect(classifyTap(at(0, 0, 0), at(6, 6, 50), 1)).toBe('drag');
  });

  it('calls a press longer than 300 ms a drag', () => {
    expect(classifyTap(at(0, 0, 0), at(0, 0, 301), 1)).toBe('drag');
  });

  it('cancels when a second pointer was down', () => {
    expect(classifyTap(at(0, 0, 0), at(0, 0, 50), 2)).toBe('cancelled');
  });

  it('never reads the pointer type', () => {
    for (const type of ['mouse', 'touch', 'pen']) {
      const down = { ...at(0, 0, 0), pointerType: type };
      const up = { ...at(1, 1, 40), pointerType: type };
      expect(classifyTap(down, up, 1)).toBe('tap');
    }
  });

  it('takes a config override', () => {
    expect(classifyTap(at(0, 0, 0), at(20, 0, 500), 1, { maxMovePx: 30, maxMs: 600 })).toBe('tap');
    expect(classifyTap(at(0, 0, 0), at(20, 0, 500), 1, { maxMovePx: 10, maxMs: 600 })).toBe('drag');
  });
});

describe('pointer counting', () => {
  it('remembers the most pointers down during a press', () => {
    let count = pointerDown(NO_POINTERS);
    count = pointerDown(count);
    expect(count.peak).toBe(2);
    count = pointerUp(count);
    expect(count).toEqual({ active: 1, peak: 2 });
    count = pointerUp(count);
    expect(count).toEqual(NO_POINTERS);
  });

  it('never goes below none', () => {
    expect(pointerUp(NO_POINTERS)).toEqual(NO_POINTERS);
  });
});

type Handler = (event: PointerEvent) => void;

function fakeCanvas() {
  const handlers = new Map<string, Handler>();
  const target: TapTarget = {
    addEventListener: (type, listener) => void handlers.set(type, listener),
    removeEventListener: (type) => void handlers.delete(type),
  };
  const fire = (type: string, x: number, y: number) => handlers.get(type)?.({ type, clientX: x, clientY: y } as PointerEvent);
  return { target, handlers, fire };
}

describe('attachTap', () => {
  it('reports a quick press and release where it happened', () => {
    const { target, fire } = fakeCanvas();
    let time = 0;
    const onTap = vi.fn();
    attachTap(target, onTap, () => time);
    fire('pointerdown', 40, 50);
    time = 100;
    fire('pointerup', 41, 50);
    expect(onTap).toHaveBeenCalledWith(41, 50);
  });

  it('ignores a drag, a long press and a cancel', () => {
    const { target, fire } = fakeCanvas();
    let time = 0;
    const onTap = vi.fn();
    attachTap(target, onTap, () => time);
    fire('pointerdown', 0, 0);
    time = 50;
    fire('pointerup', 40, 0);
    fire('pointerdown', 0, 0);
    time = 1000;
    fire('pointerup', 0, 0);
    fire('pointerdown', 0, 0);
    time = 1050;
    fire('pointercancel', 0, 0);
    expect(onTap).not.toHaveBeenCalled();
  });

  it('ignores a pinch even when the fingers lift together', () => {
    const { target, fire } = fakeCanvas();
    const onTap = vi.fn();
    attachTap(target, onTap, () => 0);
    fire('pointerdown', 0, 0);
    fire('pointerdown', 20, 0);
    fire('pointerup', 0, 0);
    fire('pointerup', 20, 0);
    expect(onTap).not.toHaveBeenCalled();
    fire('pointerdown', 5, 5);
    fire('pointerup', 5, 5);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('removes its three listeners', () => {
    const { target, handlers } = fakeCanvas();
    const detach = attachTap(target, () => {}, () => 0);
    expect(handlers.size).toBe(3);
    detach();
    expect(handlers.size).toBe(0);
  });
});
