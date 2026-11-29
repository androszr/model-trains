/**
 * The DOM adapter for taps on the canvas: a press-and-release in one place,
 * judged by `classifyTap`. It listens beside the orbit controls and never
 * calls `preventDefault` or `stopPropagation`, so their drag, wheel and pinch
 * keep working. Mouse, touch and pen take the same path.
 */
import { classifyTap, NO_POINTERS, pointerDown, pointerUp, type PointerCount, type PointerSample } from './tap';

export interface TapTarget {
  addEventListener(type: 'pointerdown' | 'pointerup' | 'pointercancel', listener: (event: PointerEvent) => void): void;
  removeEventListener(type: 'pointerdown' | 'pointerup' | 'pointercancel', listener: (event: PointerEvent) => void): void;
}

/** Calls `onTap(clientX, clientY)` for every press-and-release that counts as a tap. Returns the remover. */
export function attachTap(target: TapTarget, onTap: (clientX: number, clientY: number) => void, now: () => number = () => performance.now()): () => void {
  let count: PointerCount = NO_POINTERS;
  let down: PointerSample | null = null;
  const onDown = (event: PointerEvent): void => {
    count = pointerDown(count);
    if (count.active === 1) down = { x: event.clientX, y: event.clientY, time: now() };
  };
  const onUp = (event: PointerEvent): void => {
    const pressed = down;
    const most = count.peak;
    count = pointerUp(count);
    if (count.active > 0 || !pressed) return;
    down = null;
    if (event.type === 'pointercancel') return;
    const kind = classifyTap(pressed, { x: event.clientX, y: event.clientY, time: now() }, most);
    if (kind === 'tap') onTap(event.clientX, event.clientY);
  };
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
  };
}
