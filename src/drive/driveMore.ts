/**
 * More, on a phone: the driving row swaps four of its pieces for four others. The DOM side only, no rule of
 * the game; the stylesheet says which pieces go and come (`#throttle[data-more]`). No piece is made twice.
 */

export interface DriveMore {
  dispose(): void;
}

export function attachDriveMore(row: HTMLElement | null, button: HTMLButtonElement | null, onOpened: () => void): DriveMore {
  if (!row || !button) return { dispose: () => {} };
  let open = false;
  const paint = (): void => {
    if (open) row.setAttribute('data-more', 'true');
    else row.removeAttribute('data-more');
    button.setAttribute('aria-pressed', String(open));
    button.setAttribute('aria-label', 'More buttons');
  };
  const press = (event: MouseEvent): void => {
    // A mouse or a finger leaves the button focused, and a focused button swallows Space, the stop key.
    if (event.detail > 0) button.blur();
    open = !open;
    paint();
    if (open) onOpened();
  };
  paint();
  button.addEventListener('click', press);
  return {
    dispose() {
      button.removeEventListener('click', press);
      open = false;
      paint();
    },
  };
}
