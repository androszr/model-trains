/**
 * The DOM adapter for a press-and-drag that begins on something grabbable. Its
 * `pointerdown` is registered in the capture phase, so at the target it runs
 * before the orbit controls' own listener; `grab` decides whether this press is
 * the drag's, and a grabbed pointer is captured so its moves and release keep
 * arriving off the canvas. A second pointer ends the drag. It never calls
 * `preventDefault` or `stopPropagation`, so the tap and two-finger listeners
 * see every event. No rule lives here.
 */
type DragEventType = 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel';

/** How a drag ended: let go, or broken off. */
export type DragEnd = 'release' | 'cancel';

export interface DragTarget {
  addEventListener(type: DragEventType, listener: (event: PointerEvent) => void, options?: { capture?: boolean }): void;
  removeEventListener(type: DragEventType, listener: (event: PointerEvent) => void, options?: { capture?: boolean }): void;
  setPointerCapture?(id: number): void;
  releasePointerCapture?(id: number): void;
}

export interface DragHandlers {
  /** Whether this press starts a drag. Only asked for the first pointer down. */
  grab(event: PointerEvent): boolean;
  move(event: PointerEvent): void;
  /**
   * Called once when the drag ends, however it ends: `'release'` when the held pointer let go,
   * `'cancel'` when a second pointer landed, the browser cancelled the press or the listener was removed.
   */
  end(how: DragEnd): void;
}

/** Returns the remover. */
export function attachDrag(target: DragTarget, handlers: DragHandlers): () => void {
  const active = new Set<number>();
  let held: number | null = null;
  const finish = (how: DragEnd): void => {
    if (held === null) return;
    const id = held;
    held = null;
    try {
      target.releasePointerCapture?.(id);
    } catch {
      // The browser already let go of the capture; nothing is left to release.
    }
    handlers.end(how);
  };
  const onDown = (event: PointerEvent): void => {
    active.add(event.pointerId);
    if (held !== null) {
      finish('cancel');
      return;
    }
    if (active.size === 1 && handlers.grab(event)) {
      held = event.pointerId;
      target.setPointerCapture?.(event.pointerId);
    }
  };
  const onMove = (event: PointerEvent): void => {
    if (held === event.pointerId) handlers.move(event);
  };
  const onUp = (event: PointerEvent): void => {
    active.delete(event.pointerId);
    if (held === event.pointerId) finish('release');
  };
  const onCancel = (event: PointerEvent): void => {
    active.delete(event.pointerId);
    if (held === event.pointerId) finish('cancel');
  };
  const capture = { capture: true };
  target.addEventListener('pointerdown', onDown, capture);
  target.addEventListener('pointermove', onMove, capture);
  target.addEventListener('pointerup', onUp, capture);
  target.addEventListener('pointercancel', onCancel, capture);
  return () => {
    target.removeEventListener('pointerdown', onDown, capture);
    target.removeEventListener('pointermove', onMove, capture);
    target.removeEventListener('pointerup', onUp, capture);
    target.removeEventListener('pointercancel', onCancel, capture);
    finish('cancel');
  };
}
