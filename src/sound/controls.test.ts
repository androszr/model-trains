/** The DOM adapter, against hand-built stand-ins (the suite runs in plain Node). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachSoundControls, type SoundControls } from './controls';
import type { WhistleHoldEvent } from './hold';

type Listener = (event: unknown) => void;

class Emitter {
  readonly listeners = new Map<string, Listener[]>();
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== listener));
  }
  fire(type: string, event: unknown = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }
  count(): number {
    return [...this.listeners.values()].reduce((n, list) => n + list.length, 0);
  }
}

class FakeElement extends Emitter {
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  textWrites = 0;
  whistleChild: FakeElement | null = null;
  blurred = 0;
  parent: FakeElement | null = null;
  label: FakeElement | null = null;
  private text = '';
  constructor(sound?: string) {
    super();
    if (sound) this.dataset.sound = sound;
  }
  get textContent(): string {
    return this.text;
  }
  set textContent(value: string) {
    this.textWrites += 1;
    this.text = value;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  querySelector(selector: string): FakeElement | null {
    if (selector === '[data-sound="whistle"]') return this.whistleChild;
    return selector === '.label' ? this.label : null;
  }
  contains(other: unknown): boolean {
    for (let node = other as FakeElement | null; node; node = node.parent) if (node === this) return true;
    return false;
  }
  closest(): FakeElement | null {
    if (this.dataset.sound) return this;
    return this.parent ? this.parent.closest() : null;
  }
  blur(): void {
    this.blurred += 1;
  }
}

const win = new Emitter();
const doc = Object.assign(new Emitter(), { hidden: false, activeElement: null as unknown });

beforeEach(() => {
  win.listeners.clear();
  doc.listeners.clear();
  doc.hidden = false;
  doc.activeElement = null;
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(): {
  panel: FakeElement;
  whistle: FakeElement;
  mute: FakeElement;
  actions: string[];
  holds: WhistleHoldEvent[];
  unlocks: number[];
  visibility: string[];
  controls: SoundControls;
  state: { running: boolean; stayCold: boolean };
} {
  const state = { running: false, stayCold: false };
  const panel = new FakeElement();
  const whistle = new FakeElement('whistle');
  whistle.parent = panel;
  panel.whistleChild = whistle;
  const mute = new FakeElement();
  const actions: string[] = [];
  const holds: WhistleHoldEvent[] = [];
  const unlocks: number[] = [];
  const visibility: string[] = [];
  const controls = attachSoundControls(panel as unknown as HTMLElement, mute as unknown as HTMLElement, {
    onAction: (a) => actions.push(a),
    onWhistle: (e) => {
      holds.push(e);
      actions.push(e.type === 'press' ? 'whistle' : e.type);
    },
    onUnlock: () => {
      unlocks.push(1);
      state.running = !state.stayCold;
    },
    isRunning: () => state.running,
    onHidden: () => visibility.push('hidden'),
    onVisible: () => visibility.push('visible'),
  });
  return { panel, whistle, mute, actions, holds, unlocks, visibility, controls, state };
}

function key(k: string): unknown {
  return { key: k, code: `Key${k.toUpperCase()}`, repeat: false, altKey: false, ctrlKey: false, metaKey: false, target: null };
}

describe('attachSoundControls', () => {
  it('presses the whistle on pointerdown', () => {
    const { whistle, holds } = setup();
    whistle.fire('pointerdown');
    expect(holds).toEqual([{ type: 'press', source: 'pointer' }]);
  });

  it('unlocks before the press when the first gesture is a press on the button', () => {
    const order: string[] = [];
    const panel = new FakeElement();
    const whistle = new FakeElement('whistle');
    whistle.parent = panel;
    panel.whistleChild = whistle;
    attachSoundControls(panel as unknown as HTMLElement, null, {
      onAction: () => undefined,
      onWhistle: (e) => order.push(e.type),
      onUnlock: () => order.push('unlock'),
      isRunning: () => true,
      onHidden: () => undefined,
      onVisible: () => undefined,
    });
    whistle.fire('pointerdown');
    expect(order).toEqual(['unlock', 'press']);
  });

  it('stops a mouse press from focusing the button and drops focus from a panel button', () => {
    const { panel, whistle } = setup();
    const other = new FakeElement('mute');
    other.parent = panel;
    doc.activeElement = other;
    const preventDefault = vi.fn();
    whistle.fire('mousedown', { preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(other.blurred).toBe(1);
  });

  it('releases on pointerup, pointercancel and pointerleave', () => {
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      const { whistle, holds, controls } = setup();
      whistle.fire(type);
      expect(holds).toEqual([{ type: 'release', source: 'pointer' }]);
      controls.dispose();
    }
  });

  it('stops the context menu on the whistle button', () => {
    const { whistle } = setup();
    const preventDefault = vi.fn();
    whistle.fire('contextmenu', { preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  it('ignores the click that follows a mouse press', () => {
    const { panel, whistle, holds } = setup();
    panel.fire('click', { target: whistle, detail: 1 });
    expect(holds).toEqual([]);
  });

  it('presses then releases for a keyboard-made click', () => {
    const { panel, whistle, holds, actions } = setup();
    panel.fire('click', { target: whistle, detail: 0 });
    expect(holds).toEqual([
      { type: 'press', source: 'key' },
      { type: 'release', source: 'key' },
    ]);
    expect(actions).not.toContain('mute');
    expect(whistle.blurred).toBe(0);
  });

  it('presses on keydown H, ignores its repeat and releases on keyup', () => {
    const { holds } = setup();
    win.fire('keydown', key('h'));
    win.fire('keydown', { ...(key('h') as object), repeat: true });
    win.fire('keyup', { ...(key('H') as object), metaKey: true });
    expect(holds).toEqual([
      { type: 'press', source: 'key' },
      { type: 'release', source: 'key' },
    ]);
  });

  it('sends release-all on window blur', () => {
    const { holds } = setup();
    win.fire('blur');
    expect(holds).toEqual([{ type: 'release-all' }]);
  });

  it('sends release-all before onHidden when the tab is hidden, and not when shown', () => {
    const { holds, visibility } = setup();
    doc.hidden = true;
    doc.fire('visibilitychange');
    expect(holds).toEqual([{ type: 'release-all' }]);
    expect(visibility).toEqual(['hidden']);
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(holds).toHaveLength(1);
    expect(visibility).toEqual(['hidden', 'visible']);
  });

  it('fires mute for a click on the mute button and blurs it', () => {
    const { mute, actions } = setup();
    mute.fire('click', { currentTarget: mute, detail: 1 });
    expect(actions).toEqual(['mute']);
    expect(mute.blurred).toBe(1);
  });

  it('maps H to a whistle press and M to mute', () => {
    const { actions } = setup();
    win.fire('keydown', key('h'));
    win.fire('keydown', key('m'));
    expect(actions).toEqual(['whistle', 'mute']);
  });

  it('unlocks once on the first pointerdown, not the second', () => {
    const { unlocks } = setup();
    win.fire('pointerdown');
    win.fire('pointerdown');
    expect(unlocks).toHaveLength(1);
  });

  it('keeps trying on later gestures while the context is not running, then disarms', () => {
    const { unlocks, state } = setup();
    // A touch pointerdown is no activation: the context stays suspended.
    state.stayCold = true;
    win.fire('pointerdown');
    win.fire('pointerup');
    expect(unlocks).toHaveLength(2);
    expect(win.listeners.get('pointerup')).toHaveLength(1);
    state.stayCold = false;
    win.fire('click');
    expect(unlocks).toHaveLength(3);
    win.fire('click');
    expect(unlocks).toHaveLength(3);
    expect(win.listeners.get('click')).toHaveLength(0);
    expect(win.listeners.get('touchend')).toHaveLength(0);
  });

  it('unlocks once on a keydown, and a later pointerdown does nothing more', () => {
    const { unlocks } = setup();
    win.fire('keydown', key('x'));
    win.fire('pointerdown');
    expect(unlocks).toHaveLength(1);
  });

  it('unlocks before the first key press acts', () => {
    const order: string[] = [];
    const panel = new FakeElement();
    attachSoundControls(panel as unknown as HTMLElement, null, {
      onAction: () => order.push('action'),
      onWhistle: () => order.push('action'),
      onUnlock: () => order.push('unlock'),
      isRunning: () => true,
      onHidden: () => undefined,
      onVisible: () => undefined,
    });
    win.fire('keydown', key('h'));
    expect(order).toEqual(['unlock', 'action']);
  });

  it('renders the mute state, writing only on change, in one word and a name for readers', () => {
    const { mute, controls } = setup();
    controls.render(true);
    expect(mute.attributes['aria-pressed']).toBeUndefined();
    expect(mute.textContent).toBe('Sound');
    expect(mute.attributes['aria-label']).toBe('Sound off');
    controls.render(true);
    expect(mute.textWrites).toBe(1);
    controls.render(false);
    expect(mute.attributes['aria-label']).toBe('Sound on');
  });

  it('writes the mute word into the label child and marks data-muted, so the icon stays', () => {
    const { mute, controls } = setup();
    mute.label = new FakeElement();
    controls.render(true);
    expect(mute.label.textContent).toBe('Sound');
    expect(mute.textWrites).toBe(0);
    expect(mute.attributes['data-muted']).toBe('true');
    controls.render(true);
    expect(mute.label.textWrites).toBe(1);
    controls.render(false);
    expect(mute.attributes['aria-label']).toBe('Sound on');
    expect(mute.attributes['data-muted']).toBe('false');
  });

  it('forwards tab visibility', () => {
    const { visibility } = setup();
    doc.hidden = true;
    doc.fire('visibilitychange');
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(visibility).toEqual(['hidden', 'visible']);
  });

  it('removes every listener on dispose', () => {
    const { panel, whistle, mute, controls } = setup();
    controls.dispose();
    expect(win.count() + doc.count() + panel.count() + mute.count() + whistle.count()).toBe(0);
  });
});
