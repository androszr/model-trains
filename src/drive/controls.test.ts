/**
 * The DOM adapter, against hand-built stand-ins for the few DOM pieces it
 * touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachThrottleControls, attachTrainControls } from './controls';
import { createThrottle, notchUp, type ThrottleAction } from './throttle';
import type { TrainKind } from './train';

type Listener = (event: unknown) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  textContent = '';
  blurred = 0;
  parent: FakeElement | null = null;
  id = '';
  readonly attributes: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  constructor(readonly tagName: string, action?: string, train?: string) {
    if (action) this.dataset.action = action;
    if (train) this.dataset.train = train;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  querySelectorAll(selector: string): FakeElement[] {
    const key = selector.includes('data-train') ? 'train' : 'action';
    return this.children.filter((c) => c.dataset[key] !== undefined);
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
  closest(selector: string): FakeElement | null {
    if (selector === '#throttle') return this.id === 'throttle' ? this : this.parent ? this.parent.closest(selector) : null;
    const key = selector.includes('data-train') ? 'train' : 'action';
    const tagOk = !selector.startsWith('button') || this.tagName === 'BUTTON';
    if (tagOk && this.dataset[key] !== undefined) return this;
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

function trainSetup() {
  const panel = new FakeElement('DIV');
  const freight = new FakeElement('BUTTON', undefined, 'freight');
  const passenger = new FakeElement('BUTTON', undefined, 'passenger');
  for (const b of [freight, passenger]) {
    b.parent = panel;
    panel.children.push(b);
  }
  const chosen: TrainKind[] = [];
  const ui = attachTrainControls(panel as unknown as HTMLElement, (k) => chosen.push(k));
  return { panel, freight, passenger, chosen, ui };
}

describe('attachTrainControls', () => {
  it('a click on the passenger button chooses passenger', () => {
    const { panel, passenger, chosen } = trainSetup();
    panel.listeners.get('click')?.({ target: passenger });
    expect(chosen).toEqual(['passenger']);
  });

  it('a click on the freight button chooses freight', () => {
    const { panel, freight, chosen } = trainSetup();
    panel.listeners.get('click')?.({ target: freight });
    expect(chosen).toEqual(['freight']);
  });

  it('a click on something that is not a train button chooses nothing', () => {
    const { panel, chosen } = trainSetup();
    panel.listeners.get('click')?.({ target: new FakeElement('DIV') });
    expect(chosen).toEqual([]);
  });

  it('render marks the chosen button pressed and the panel with the kind', () => {
    const { panel, freight, passenger, ui } = trainSetup();
    ui.render('passenger');
    expect(passenger.attributes['aria-pressed']).toBe('true');
    expect(freight.attributes['aria-pressed']).toBe('false');
    expect(panel.dataset.train).toBe('passenger');
  });

  it('a mouse press on a train button drops focus left on a panel button', () => {
    const { panel, freight, passenger } = trainSetup();
    const preventDefault = vi.fn();
    activeElement = freight;
    panel.listeners.get('mousedown')?.({ target: passenger, preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(freight.blurred).toBe(1);
  });

  it('a mouse press on a train button drops focus held in the throttle row', () => {
    const { panel, passenger } = trainSetup();
    const throttle = new FakeElement('DIV');
    throttle.id = 'throttle';
    panel.parent = throttle;
    const faster = new FakeElement('BUTTON', 'notch-up');
    faster.parent = throttle;
    throttle.children.push(faster, panel);
    activeElement = faster;
    panel.listeners.get('mousedown')?.({ target: passenger, preventDefault: () => undefined });
    expect(faster.blurred).toBe(1);
  });

  it('a click in the gap between buttons chooses nothing, even after render', () => {
    const { panel, chosen, ui } = trainSetup();
    ui.render('passenger');
    panel.listeners.get('click')?.({ target: panel });
    expect(chosen).toEqual([]);
  });

  it('dispose removes the click and mousedown listeners', () => {
    const { panel, ui } = trainSetup();
    ui.dispose();
    expect(panel.listeners.size).toBe(0);
  });

  it('a missing panel neither throws nor registers a listener', () => {
    const ui = attachTrainControls(null, () => undefined);
    expect(() => {
      ui.render('passenger');
      ui.dispose();
    }).not.toThrow();
    expect(windowListeners.size).toBe(0);
  });
});
