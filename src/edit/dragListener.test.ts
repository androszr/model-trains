/** The drag adapter against a hand-built event target; the suite runs in plain Node with no DOM. */
import { describe, expect, it, vi } from 'vitest';
import { attachDrag, type DragTarget } from './dragListener';

type Handler = (event: PointerEvent) => void;

function fakeTarget() {
  const handlers = new Map<string, Handler>();
  const added: { type: string; capture: boolean | undefined }[] = [];
  const removed: { type: string; capture: boolean | undefined }[] = [];
  const setPointerCapture = vi.fn();
  const releasePointerCapture = vi.fn();
  const target: DragTarget = {
    addEventListener: (type, listener, options) => {
      added.push({ type, capture: options?.capture });
      handlers.set(type, listener);
    },
    removeEventListener: (type, _listener, options) => {
      removed.push({ type, capture: options?.capture });
      handlers.delete(type);
    },
    setPointerCapture,
    releasePointerCapture,
  };
  const preventDefault = vi.fn();
  const stopPropagation = vi.fn();
  const fire = (type: string, pointerId: number) => handlers.get(type)?.({ type, pointerId, clientX: 0, clientY: 0, preventDefault, stopPropagation } as unknown as PointerEvent);
  return { target, added, removed, fire, setPointerCapture, releasePointerCapture, preventDefault, stopPropagation };
}

function setup(grab = true) {
  const f = fakeTarget();
  const handlers = { grab: vi.fn(() => grab), move: vi.fn(), end: vi.fn() };
  const detach = attachDrag(f.target, handlers);
  return { ...f, handlers, detach };
}

describe('attachDrag', () => {
  it('registers every listener in the capture phase', () => {
    const { added } = setup();
    expect(added.map((a) => a.type).sort()).toEqual(['pointercancel', 'pointerdown', 'pointermove', 'pointerup']);
    expect(added.every((a) => a.capture === true)).toBe(true);
  });

  it('a refused grab captures nothing and never moves', () => {
    const { fire, handlers, setPointerCapture } = setup(false);
    fire('pointerdown', 1);
    fire('pointermove', 1);
    fire('pointerup', 1);
    expect(setPointerCapture).not.toHaveBeenCalled();
    expect(handlers.move).not.toHaveBeenCalled();
    expect(handlers.end).not.toHaveBeenCalled();
  });

  it('a grabbed pointer is captured, its moves are passed on and the release ends it once', () => {
    const { fire, handlers, setPointerCapture, releasePointerCapture } = setup();
    fire('pointerdown', 7);
    expect(setPointerCapture).toHaveBeenCalledWith(7);
    fire('pointermove', 7);
    fire('pointermove', 8);
    expect(handlers.move).toHaveBeenCalledTimes(1);
    fire('pointerup', 7);
    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(handlers.end).toHaveBeenCalledTimes(1);
    expect(handlers.end).toHaveBeenCalledWith('release');
    fire('pointermove', 7);
    expect(handlers.move).toHaveBeenCalledTimes(1);
  });

  it('a cancel ends it once', () => {
    const { fire, handlers } = setup();
    fire('pointerdown', 1);
    fire('pointercancel', 1);
    fire('pointerup', 1);
    expect(handlers.end).toHaveBeenCalledTimes(1);
    expect(handlers.end).toHaveBeenCalledWith('cancel');
  });

  it('a second pointer down ends the drag and does not grab again', () => {
    const { fire, handlers } = setup();
    fire('pointerdown', 1);
    fire('pointerdown', 2);
    expect(handlers.end).toHaveBeenCalledTimes(1);
    expect(handlers.end).toHaveBeenCalledWith('cancel');
    expect(handlers.grab).toHaveBeenCalledTimes(1);
    fire('pointermove', 1);
    expect(handlers.move).not.toHaveBeenCalled();
  });

  it('a press while another pointer is down is never grabbed', () => {
    const { fire, handlers } = setup(false);
    fire('pointerdown', 1);
    fire('pointerdown', 2);
    expect(handlers.grab).toHaveBeenCalledTimes(1);
  });

  it('a throwing releasePointerCapture does not escape', () => {
    const { fire, handlers, releasePointerCapture } = setup();
    releasePointerCapture.mockImplementation(() => {
      throw new Error('already released');
    });
    fire('pointerdown', 1);
    expect(() => fire('pointerup', 1)).not.toThrow();
    expect(handlers.end).toHaveBeenCalledTimes(1);
  });

  it('never stops or prevents an event', () => {
    const { fire, preventDefault, stopPropagation } = setup();
    fire('pointerdown', 1);
    fire('pointermove', 1);
    fire('pointerup', 1);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it('the remover takes every listener off with the same capture flag, and ends a drag in progress', () => {
    const { fire, detach, added, removed, handlers } = setup();
    fire('pointerdown', 1);
    detach();
    expect(removed).toEqual(added);
    expect(handlers.end).toHaveBeenCalledTimes(1);
    expect(handlers.end).toHaveBeenCalledWith('cancel');
  });
});
