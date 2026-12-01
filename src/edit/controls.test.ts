/**
 * The editor's DOM adapter, against hand-built stand-ins for the few DOM
 * pieces it touches (the suite runs in plain Node with no DOM).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachEditControls } from './controls';
import type { Layer, Tool } from './edit';

type Listener = (event: unknown) => void;

class FakeElement {
  readonly listeners = new Map<string, Listener>();
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  textContent = '';
  hidden = false;
  parent: FakeElement | null = null;
  blurred = 0;
  constructor(readonly tagName: string, tool?: string, layer?: string) {
    if (tool) this.dataset.tool = tool;
    if (layer) this.dataset.layer = layer;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  querySelector(): FakeElement | null {
    return null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    return this.children.filter((child) => (selector === '[data-layer]' ? 'layer' in child.dataset : 'tool' in child.dataset));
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
    const matches = selector === 'button' ? this.tagName === 'BUTTON' : selector === '[data-layer]' ? 'layer' in this.dataset : 'tool' in this.dataset;
    if (matches) return this;
    return this.parent ? this.parent.closest(selector) : null;
  }
  blur(): void {
    this.blurred += 1;
  }
}

const windowListeners = new Map<string, Listener>();

beforeEach(() => {
  windowListeners.clear();
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('window', {
    addEventListener: (type: string, l: Listener) => windowListeners.set(type, l),
    removeEventListener: (type: string) => windowListeners.delete(type),
  });
  vi.stubGlobal('document', { activeElement: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const panel = new FakeElement('SECTION');
  const toggle = new FakeElement('BUTTON');
  const tools = new FakeElement('DIV');
  const problems = new FakeElement('OUTPUT');
  const buttons = (['straight', 'curve', 'remove'] as const).map((tool) => {
    const button = new FakeElement('BUTTON', tool);
    button.parent = tools;
    tools.children.push(button);
    return button;
  });
  const layerButtons = (['track', 'road'] as const).map((layer) => {
    const button = new FakeElement('BUTTON', undefined, layer);
    button.parent = tools;
    tools.children.push(button);
    return button;
  });
  const toggles: number[] = [];
  const picked: Tool[] = [];
  const layers: Layer[] = [];
  const ui = attachEditControls(
    { panel, toggle, tools, problems } as unknown as Parameters<typeof attachEditControls>[0],
    { onToggle: () => toggles.push(1), onTool: (t) => picked.push(t), onLayer: (l) => layers.push(l) },
  );
  return { panel, toggle, tools, problems, buttons, layerButtons, toggles, picked, layers, ui };
}

const key = (k: string, extra: Record<string, unknown> = {}) => ({
  key: k,
  code: '',
  repeat: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  target: null,
  preventDefault: () => undefined,
  ...extra,
});

describe('attachEditControls', () => {
  it('a click on the toggle asks to switch editing', () => {
    const { toggle, toggles } = setup();
    toggle.listeners.get('click')?.({});
    expect(toggles).toHaveLength(1);
  });

  it('a click inside a tool button picks that tool', () => {
    const { tools, buttons, picked } = setup();
    tools.listeners.get('click')?.({ target: buttons[1] });
    expect(picked).toEqual(['curve']);
  });

  it('a click on an unknown tool picks nothing', () => {
    const { tools, buttons, picked } = setup();
    if (buttons[0]) buttons[0].dataset.tool = 'bulldoze';
    tools.listeners.get('click')?.({ target: buttons[0] });
    expect(picked).toEqual([]);
  });

  it('window keys: B toggles and 1 picks Straight', () => {
    const { toggles, picked } = setup();
    windowListeners.get('keydown')?.(key('B'));
    windowListeners.get('keydown')?.(key('1'));
    windowListeners.get('keydown')?.(key('x'));
    expect(toggles).toHaveLength(1);
    expect(picked).toEqual(['straight']);
  });

  it('a click on a layer button picks that layer, and an unknown layer picks nothing', () => {
    const { tools, layerButtons, layers, picked } = setup();
    tools.listeners.get('click')?.({ target: layerButtons[1] });
    expect(layers).toEqual(['road']);
    if (layerButtons[0]) layerButtons[0].dataset.layer = 'sky';
    tools.listeners.get('click')?.({ target: layerButtons[0] });
    expect(layers).toEqual(['road']);
    expect(picked).toEqual([]);
  });

  it('window key T flips the layer from the last rendered view, and only while editing', () => {
    const { layers, ui } = setup();
    windowListeners.get('keydown')?.(key('T'));
    ui.render({ editing: false, tool: 'straight', layer: 'track', problems: '', note: null });
    windowListeners.get('keydown')?.(key('T'));
    expect(layers).toEqual([]);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null });
    windowListeners.get('keydown')?.(key('t'));
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null });
    windowListeners.get('keydown')?.(key('t'));
    expect(layers).toEqual(['road', 'track']);
  });

  it('render marks the chosen layer button pressed', () => {
    const { layerButtons, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'road', problems: '', note: null });
    expect(layerButtons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true']);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null });
    expect(layerButtons.map((b) => b.attributes['aria-pressed'])).toEqual(['true', 'false']);
  });

  it('a mouse press on a tool button keeps focus off it', () => {
    const { tools, buttons } = setup();
    let prevented = 0;
    tools.listeners.get('mousedown')?.({ target: buttons[0], preventDefault: () => (prevented += 1) });
    expect(prevented).toBe(1);
  });

  it('render writes the toggle, hides the panel when not editing, and marks the chosen tool', () => {
    const { panel, toggle, buttons, ui } = setup();
    ui.render({ editing: false, tool: 'curve', layer: 'track', problems: '', note: null });
    expect(toggle.textContent).toBe('Edit layout');
    expect(toggle.attributes['aria-pressed']).toBe('false');
    expect(panel.hidden).toBe(true);
    ui.render({ editing: true, tool: 'curve', layer: 'track', problems: '', note: null });
    expect(toggle.textContent).toBe('Done editing');
    expect(toggle.attributes['aria-pressed']).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(buttons.map((b) => b.attributes['aria-pressed'])).toEqual(['false', 'true', 'false']);
  });

  it('render puts the note before the problems and hides the output when there is no text', () => {
    const { problems, ui } = setup();
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: null });
    expect(problems.hidden).toBe(true);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '1 problem:\n- Bad.', note: 'Careful.' });
    expect(problems.textContent).toBe('Careful.\n1 problem:\n- Bad.');
    expect(problems.hidden).toBe(false);
    ui.render({ editing: true, tool: 'straight', layer: 'track', problems: '', note: 'Only a note.' });
    expect(problems.textContent).toBe('Only a note.');
  });

  it('dispose removes every listener', () => {
    const { toggle, tools, ui } = setup();
    ui.dispose();
    expect(toggle.listeners.size).toBe(0);
    expect(tools.listeners.size).toBe(0);
    expect(windowListeners.size).toBe(0);
  });

  it('with no elements at all the keys still dispatch and nothing throws', () => {
    const toggles: number[] = [];
    const ui = attachEditControls(undefined, { onToggle: () => toggles.push(1), onTool: () => undefined, onLayer: () => undefined });
    windowListeners.get('keydown')?.(key('b'));
    expect(toggles).toHaveLength(1);
    expect(() => ui.render({ editing: true, tool: 'tree', layer: 'track', problems: 'x', note: 'y' })).not.toThrow();
    ui.dispose();
  });
});
