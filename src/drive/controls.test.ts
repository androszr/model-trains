/**
 * The DOM adapter, against hand-built stand-ins for the few DOM pieces it
 * touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachThrottleControls } from './controls';
import { createThrottle, notchUp, type ThrottleAction } from './throttle';

type Listener = (event: unknown) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  textContent = '';
  blurred = 0;
  parent: FakeElement | null = null;
  constructor(readonly tagName: string, action?: string) {
    if (action) this.dataset.action = action;
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  contains(other: unknown): boolean {
    for (let node = other as FakeElement | null; node; node = node.parent) if (node === this) return true;
    return false;
  }
  closest(): FakeElement | null {
    if (this.dataset.action) return this;
    return this.parent ? this.parent.closest() : null;
  }
  blur(): void {
    this.blurred += 1;
  }
}

const windowListeners = new Map<string, Listener>();
let activeElement: FakeElement | null = null;

beforeEach(() => {
  windowListeners.clear();
  activeElement = null;
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('window', {
    addEventListener: (type: string, l: Listener) => windowListeners.set(type, l),
    removeEventListener: (type: string) => windowListeners.delete(type),
  });
  vi.stubGlobal('document', {
    get activeElement() {
      return activeElement;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const panel = new FakeElement('DIV');
  const readout = new FakeElement('OUTPUT');
  const faster = new FakeElement('BUTTON', 'notch-up');
  const stop = new FakeElement('BUTTON', 'stop');
  faster.parent = panel;
  stop.parent = panel;
  const actions: ThrottleAction[] = [];
  const ui = attachThrottleControls(panel as unknown as HTMLElement, readout as unknown as HTMLElement, (a) => actions.push(a));
  return { panel, readout, faster, stop, actions, ui };
}

describe('attachThrottleControls', () => {
  it('a click on a panel button sends its action', () => {
    const { panel, faster, actions } = setup();
    panel.listeners.get('click')?.({ target: faster });
    expect(actions).toEqual(['notch-up']);
  });

  it('a mouse press keeps focus off the clicked button', () => {
    const { panel, stop } = setup();
    const preventDefault = vi.fn();
    panel.listeners.get('mousedown')?.({ target: stop, preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it('a mouse press drops focus a Tab left on another panel button, so Space then stops', () => {
    const { panel, faster, stop } = setup();
    activeElement = faster;
    panel.listeners.get('mousedown')?.({ target: stop, preventDefault: () => undefined });
    expect(faster.blurred).toBe(1);
  });

  it('a mouse press leaves focus outside the panel alone', () => {
    const { panel, stop } = setup();
    const elsewhere = new FakeElement('INPUT');
    activeElement = elsewhere;
    panel.listeners.get('mousedown')?.({ target: stop, preventDefault: () => undefined });
    expect(elsewhere.blurred).toBe(0);
  });

  it('a mapped key on the window sends its action and is kept from scrolling', () => {
    const { actions } = setup();
    const preventDefault = vi.fn();
    windowListeners.get('keydown')?.({
      key: 'ArrowUp',
      code: 'ArrowUp',
      repeat: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      target: null,
      preventDefault,
    });
    expect(actions).toEqual(['notch-up']);
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it('paints the readout and the phase, and dispose removes every listener', () => {
    const { panel, readout, ui } = setup();
    ui.render(notchUp(createThrottle()));
    expect(readout.textContent).toBe('Forward · notch 1 of 5');
    expect(panel.dataset.phase).toBe('running');
    ui.dispose();
    expect(panel.listeners.size).toBe(0);
    expect(windowListeners.size).toBe(0);
  });
});
