/**
 * The DOM adapter, against hand-built stand-ins for the few DOM pieces it
 * touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachThrottleControls, attachWagonControls } from './controls';
import type { WagonChange } from './consist';
import { createThrottle, notchUp, type ThrottleAction } from './throttle';

type Listener = (event: unknown) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  textContent = '';
  blurred = 0;
  parent: FakeElement | null = null;
  disabled = false;
  title = '';
  readonly children: FakeElement[] = [];
  constructor(readonly tagName: string, action?: string, wagons?: string) {
    if (action) this.dataset.action = action;
    if (wagons) this.dataset.wagons = wagons;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const key = selector.slice(1, -1).replace('data-', '');
    return this.children.filter((child) => key in child.dataset);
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
  closest(selector = '[data-action]'): FakeElement | null {
    const key = selector.slice(1, -1).replace('data-', '');
    if (key in this.dataset) return this;
    return this.parent ? this.parent.closest(selector) : null;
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

function wagonSetup() {
  const panel = new FakeElement('DIV');
  const readout = new FakeElement('OUTPUT');
  const remove = new FakeElement('BUTTON', undefined, 'remove-wagon');
  const add = new FakeElement('BUTTON', undefined, 'add-wagon');
  const faster = new FakeElement('BUTTON', 'notch-up');
  for (const b of [remove, add, faster]) {
    b.parent = panel;
    panel.children.push(b);
  }
  const changes: WagonChange[] = [];
  const ui = attachWagonControls(panel as unknown as HTMLElement, readout as unknown as HTMLElement, (c) => changes.push(c));
  return { panel, readout, remove, add, faster, changes, ui };
}

describe('attachWagonControls', () => {
  it('a click on + or - sends its change', () => {
    const { panel, add, remove, changes } = wagonSetup();
    panel.listeners.get('click')?.({ target: add });
    panel.listeners.get('click')?.({ target: remove });
    expect(changes).toEqual(['add-wagon', 'remove-wagon']);
  });

  it('a click on a non-wagon button sends nothing', () => {
    const { panel, faster, changes } = wagonSetup();
    panel.listeners.get('click')?.({ target: faster });
    expect(changes).toEqual([]);
  });

  it('paints the count and enables both buttons', () => {
    const { panel, readout, add, remove, ui } = wagonSetup();
    ui.render(3, true);
    expect(readout.textContent).toBe('3 wagons');
    expect(panel.dataset.count).toBe('3');
    expect(add.disabled).toBe(false);
    expect(remove.disabled).toBe(false);
  });

  it('greys both buttons out while the train moves', () => {
    const { add, remove, ui } = wagonSetup();
    ui.render(3, false);
    expect(add.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
  });

  it('greys + out at eight and - out at none', () => {
    const { add, remove, ui } = wagonSetup();
    ui.render(8, true);
    expect([add.disabled, remove.disabled]).toEqual([true, false]);
    ui.render(0, true);
    expect([add.disabled, remove.disabled]).toEqual([false, true]);
  });

  it('a mouse press on a wagon button keeps focus off it', () => {
    const { panel, add, remove } = wagonSetup();
    activeElement = remove;
    const preventDefault = vi.fn();
    panel.listeners.get('mousedown')?.({ target: add, preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(remove.blurred).toBe(1);
  });

  it('buttons come back to life when the train stops again', () => {
    const { add, remove, ui } = wagonSetup();
    ui.render(3, false);
    ui.render(3, true);
    expect([add.disabled, remove.disabled]).toEqual([false, false]);
  });

  it('repaints the readout when the count changes', () => {
    const { readout, ui } = wagonSetup();
    ui.render(1, true);
    expect(readout.textContent).toBe('1 wagon');
    ui.render(0, true);
    expect(readout.textContent).toBe('No wagons');
  });

  it('ignores a click on a button whose wagon change is unknown', () => {
    const { panel, changes } = wagonSetup();
    const odd = new FakeElement('BUTTON', undefined, 'sideways');
    odd.parent = panel;
    panel.listeners.get('click')?.({ target: odd });
    expect(changes).toEqual([]);
  });

  it('a mouse press on a wagon button also drops focus left on a throttle button', () => {
    const outer = new FakeElement('DIV');
    const faster = new FakeElement('BUTTON', 'notch-up');
    faster.parent = outer;
    const panel = new FakeElement('DIV');
    panel.parent = outer;
    const add = new FakeElement('BUTTON', undefined, 'add-wagon');
    add.parent = panel;
    panel.children.push(add);
    attachWagonControls(panel as unknown as HTMLElement, null, () => undefined, outer as unknown as HTMLElement);
    activeElement = faster;
    panel.listeners.get('mousedown')?.({ target: add, preventDefault: () => undefined });
    expect(faster.blurred).toBe(1);
  });

  it('the row itself and its readout are not buttons, even after a render', () => {
    const { panel, readout, ui, changes } = wagonSetup();
    ui.render(3, true);
    readout.parent = panel;
    const preventDefault = vi.fn();
    panel.listeners.get('mousedown')?.({ target: readout, preventDefault });
    panel.listeners.get('mousedown')?.({ target: panel, preventDefault });
    panel.listeners.get('click')?.({ target: panel });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(changes).toEqual([]);
  });

  it('titles say why a button is greyed out, and are empty when it works', () => {
    const { add, remove, ui } = wagonSetup();
    ui.render(3, false);
    expect(add.title).toBe('Stop the train to change its length');
    ui.render(8, true);
    expect([add.title, remove.title]).toEqual(['At most eight wagons', '']);
    ui.render(0, true);
    expect([add.title, remove.title]).toEqual(['', 'No wagons left to take off']);
  });

  it('dispose removes click and mousedown', () => {
    const { panel, ui } = wagonSetup();
    ui.dispose();
    expect(panel.listeners.size).toBe(0);
  });

  it('a null panel neither throws nor registers listeners', () => {
    const ui = attachWagonControls(null, null, () => undefined);
    expect(() => {
      ui.render(3, true);
      ui.dispose();
    }).not.toThrow();
    expect(windowListeners.size).toBe(0);
  });
});
